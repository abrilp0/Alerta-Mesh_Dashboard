/* ==========================================================================
   ALERTA MESH — app.js
   Dashboard de la central. Todo se dibuja a partir de /api/state; el WebSocket
   solo avisa que algo cambió. Sin dependencias externas salvo Leaflet local.
   ========================================================================== */
(function () {
  'use strict';

  var BROADCAST = 0xFFFFFFFF;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };

  var STATUS = {
    nuevo: { label: 'Sin asignar', color: 'red' },
    asignado: { label: 'Asignado', color: 'amber' },
    camino: { label: 'En camino', color: 'blue' },
    resuelto: { label: 'Resuelto', color: 'grey' }
  };
  var ORDER = ['nuevo', 'asignado', 'camino', 'resuelto'];
  var NEXT = { nuevo: ['asignado', 'Asignar unidad'], asignado: ['camino', 'Marcar en camino'], camino: ['resuelto', 'Marcar resuelto'] };
  var FILTERS = [['activos', 'Activos'], ['nuevo', 'Sin asignar'], ['asignado', 'Asignados'], ['camino', 'En camino'], ['resuelto', 'Resueltos']];
  var ROLE = { central: 'Central', repetidor: 'Repetidor', punto: 'Punto de Encuentro', institucion: 'Institución', otro: 'Sin clasificar' };
  var PLAN_KM = { punto: 2.5, repetidor: 5 };

  var data = null;           // último estado recibido
  var clockSkew = 0;         // diferencia entre el reloj de la central y el del navegador
  var ui = { selected: null, filter: 'activos', muted: false, query: '', covNode: null, plan: null, planning: false };

  /* ---------- Utilidades ---------- */
  function now() { return Math.floor(Date.now() / 1000) + clockSkew; }
  function hhmm(ts) { var d = new Date(ts * 1000); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ago(ts) {
    if (!ts) return 'nunca';
    var s = Math.max(0, now() - ts);
    if (s < 60) return 'hace ' + s + ' s';
    if (s < 3600) return 'hace ' + Math.floor(s / 60) + ' min';
    if (s < 86400) return 'hace ' + Math.floor(s / 3600) + ' h';
    return 'hace ' + Math.floor(s / 86400) + ' d';
  }
  function dayTime(ts) {
    var d = new Date(ts * 1000);
    var today = new Date().toDateString() === d.toDateString();
    return (today ? '' : pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ') + hhmm(ts);
  }
  function km(v) { return v.toFixed(1).replace('.', ',') + ' km'; }
  function hasPos(n) { return typeof n.lat === 'number' && typeof n.lon === 'number'; }
  function nodeBy(num) { return data.nodes.filter(function (n) { return n.node_num === num; })[0]; }
  function operator() { return $('#operator').value.trim() || 'Operador'; }
  function peopleText(n) { return n ? plural(n, 'persona', 'personas') : 'sin personas indicadas'; }
  function battery(n) {
    if (n.battery === null || n.battery === undefined) return 'sin datos';
    return n.battery > 100 ? 'Red eléctrica' : n.battery + '%';
  }
  function setHtml(el, html) { if (el.__html !== html) { el.innerHTML = html; el.__html = html; } }
  function setOptions(select, options, value) {
    var html = options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    var keep = value !== undefined ? value : select.value;
    setHtml(select, html);
    select.value = keep;
    if (select.selectedIndex < 0 && select.options.length) select.selectedIndex = 0;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  }

  function post(url, body) {
    body.operator = operator();
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) {
          if (!res.ok) throw new Error(typeof json.detail === 'string' ? json.detail : 'La central rechazó la solicitud');
          refresh();
          return json;
        });
      })
      .catch(function (err) {
        toast(err instanceof TypeError ? 'Sin conexión con la central' : err.message);
        throw err;
      });
  }

  /* ---------- Sirena (WebAudio, sin archivos) ---------- */
  var audioCtx = null, siren = null;
  function unlockAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }
  function stopSiren() {
    if (!siren) return;
    try { siren.osc.stop(); siren.lfo.stop(); } catch (e) { /* ya detenida */ }
    siren = null;
  }
  function startSiren(ms) {
    if (ui.muted) return;
    unlockAudio();
    if (!audioCtx) return;
    stopSiren();
    var osc = audioCtx.createOscillator(), lfo = audioCtx.createOscillator(), depth = audioCtx.createGain(), gain = audioCtx.createGain();
    osc.type = 'sawtooth'; osc.frequency.value = 760;
    lfo.type = 'triangle'; lfo.frequency.value = 1.2; depth.gain.value = 240;
    lfo.connect(depth); depth.connect(osc.frequency);
    gain.gain.value = 0.09;
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); lfo.start();
    var current = siren = { osc: osc, lfo: lfo };
    setTimeout(function () { if (siren === current) stopSiren(); }, ms || 4000);
  }

  /* ====================================================================
     OPERACIÓN
     ==================================================================== */
  function selectedIncident() {
    return data.incidents.filter(function (i) { return i.id === ui.selected; })[0] || null;
  }
  function visibleIncidents() {
    return data.incidents.filter(function (i) {
      return ui.filter === 'activos' ? i.status !== 'resuelto' : i.status === ui.filter;
    });
  }
  function selectIncident(id, fly) {
    ui.selected = id;
    $('#reply-text').value = '';
    updateCount('#reply-text', '#reply-count', 120);
    renderOperation();
    var inc = selectedIncident();
    if (fly && inc && map && hasPos(inc)) map.panTo([inc.lat, inc.lon]);
  }

  function renderStats() {
    var active = data.incidents.filter(function (i) { return i.status !== 'resuelto'; });
    var fresh = active.filter(function (i) { return i.status === 'nuevo'; });
    var going = active.filter(function (i) { return i.status === 'camino'; });
    var points = data.nodes.filter(function (n) { return n.role === 'punto'; });
    var up = points.filter(function (n) { return n.online; });
    var persons = up.reduce(function (sum, n) { return sum + (n.point.people || 0); }, 0);
    var stats = [
      ['SOS activos', active.length, fresh.length + ' sin asignar', fresh.length ? 'c-red' : ''],
      ['En camino', going.length, plural(going.length, 'aviso con unidad en ruta', 'avisos con unidad en ruta').replace(/^\d+ /, ''), ''],
      ['Personas en Puntos', persons, 'en ' + plural(up.length, 'Punto', 'Puntos'), ''],
      ['Puntos operativos', up.length + ' de ' + points.length, points.length - up.length ? (points.length - up.length) + ' sin contacto' : 'todos en contacto', ''],
      ['Resueltos (24 h)', data.resolved_today, data.average_minutes === null ? 'sin tiempos aún' : 'tiempo medio ' + data.average_minutes + ' min', '']
    ];
    setHtml($('#stats'), stats.map(function (s) {
      return '<div class="stat"><div class="stat__label">' + s[0] + '</div><span class="stat__value mono ' + s[3] + '">' + s[1] + '</span><span class="stat__note">' + s[2] + '</span></div>';
    }).join(''));

    var badge = $('#nav-new');
    badge.textContent = fresh.length;
    badge.hidden = !fresh.length;
    document.title = (fresh.length ? '(' + fresh.length + ') ' : '') + 'Alerta Mesh — Central';

    $('#banner').hidden = !fresh.length;
    if (fresh.length) {
      var last = fresh[0];
      $('#banner-title').textContent = fresh.length + ' SOS sin asignar.';
      $('#banner-detail').textContent = 'El más reciente: ' + last.type + ', ' + peopleText(last.people) + (last.place ? ', ' + last.place : '') + ' (' + ago(last.created_at) + ').';
      $('#banner-attend').textContent = 'Atender ' + last.code;
      $('#banner-attend').dataset.id = last.id;
    }
  }

  function renderQueue() {
    setHtml($('#filters'), FILTERS.map(function (f) {
      var count = data.incidents.filter(function (i) { return f[0] === 'activos' ? i.status !== 'resuelto' : i.status === f[0]; }).length;
      return '<button type="button" role="tab" data-filter="' + f[0] + '" aria-selected="' + (ui.filter === f[0]) + '">' + f[1] + ' <span class="mono">' + count + '</span></button>';
    }).join(''));

    var list = visibleIncidents();
    setHtml($('#queue'), list.length ? list.map(function (i) {
      var s = STATUS[i.status];
      return '<button type="button" class="item" data-id="' + i.id + '" aria-current="' + (i.id === ui.selected) + '">' +
        '<i class="dot dot--' + (s.color === 'grey' ? 'square' : s.color) + '"></i>' +
        '<span><span class="item__title">' + esc(i.type) + '</span>' +
        '<span class="item__sub">' + esc(i.place || i.origin_name) + '</span>' +
        '<span class="item__sub"><span class="mono">' + esc(i.code) + '</span> · ' + peopleText(i.people) + '</span></span>' +
        '<span class="item__side c-' + s.color + '"><span class="mono">' + dayTime(i.created_at) + '</span>' + s.label + '</span></button>';
    }).join('') : '<div class="empty">No hay avisos en esta lista.</div>');
  }

  function fact(label, value, full) {
    return '<div' + (full ? ' class="full"' : '') + '><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  }

  function renderDetail() {
    var inc = selectedIncident();
    $('#detail').hidden = !inc;
    $('#detail-empty').hidden = !!inc;
    if (!inc) return;
    var s = STATUS[inc.status];
    setHtml($('#d-status'), '<span class="state c-' + s.color + '"><i class="dot"></i>' + s.label + '</span>');
    $('#d-code').textContent = inc.code + ' · prioridad ' + inc.priority;
    $('#d-type').textContent = inc.type;
    $('#d-message').textContent = inc.message ? '“' + inc.message + '”' : 'Sin mensaje adicional.';

    var coords = hasPos(inc) ? '<br><span class="mono muted">' + inc.lat.toFixed(5) + ', ' + inc.lon.toFixed(5) + '</span>' : '<br><span class="muted">Sin coordenadas</span>';
    setHtml($('#d-facts'),
      fact('Personas', peopleText(inc.people)) +
      fact('Recibido', '<span class="mono">' + dayTime(inc.created_at) + '</span> · ' + ago(inc.created_at)) +
      fact('Ubicación del incidente', esc(inc.place || 'No indicada') + coords, true) +
      fact('Punto de origen', esc(inc.origin_name)) +
      fact('Reportado por', esc(inc.reporter || 'No indicado')));

    var hops = inc.hops === null ? '' : ' · ' + (inc.hops === 0 ? 'enlace directo' : plural(inc.hops, 'salto', 'saltos'));
    var routes = '<span><svg class="ic c-green"><use href="#i-lock"/></svg>' + (inc.direct ? 'Mensaje directo a esta central' : 'Recibido por el canal común') + hops + '</span>';
    if (inc.fallback) routes += '<span class="c-amber"><svg class="ic"><use href="#i-arrow"/></svg>Desviado: ' + esc(inc.fallback) + ' no confirmó</span>';
    setHtml($('#d-route'), routes);

    var current = ORDER.indexOf(inc.status);
    setHtml($('#d-progress'), ['Recibido', 'Asignado', 'En camino', 'Resuelto'].map(function (label, i) {
      return '<li class="' + (i <= current ? 'done c-' + s.color : '') + '">' + label + '</li>';
    }).join(''));
    var next = NEXT[inc.status];
    $('#d-next').hidden = !next;
    $('#d-next').textContent = next ? next[1] : '';
    $('#d-reopen').hidden = inc.status !== 'resuelto';

    if (document.activeElement !== $('#d-unit')) {
      var units = [['', 'Sin asignar']].concat(data.units.map(function (u) { return [u.code, u.code + ' · ' + u.label]; }));
      if (inc.unit && !data.units.some(function (u) { return u.code === inc.unit; })) units.push([inc.unit, inc.unit]);
      setOptions($('#d-unit'), units, inc.unit || '');
    }
    setHtml($('#d-events'), inc.events.map(function (e) {
      return '<li><span class="mono muted">' + hhmm(e.t) + '</span><span>' + esc(e.text) + '</span></li>';
    }).join(''));
    $('#d-via').textContent = '· vía ' + inc.origin_name;
  }

  function renderOperation() {
    if (!data) return;
    var ids = data.incidents.map(function (i) { return i.id; });
    if (ids.indexOf(ui.selected) < 0) {
      var first = visibleIncidents()[0];
      ui.selected = first ? first.id : null;
    }
    renderStats();
    renderQueue();
    renderDetail();
    renderMap();
  }

  /* ---------- Mapa ---------- */
  var map = null, baseLayer = null, groups = {}, fitted = false, trailsLoaded = false;

  function setupMap() {
    if (typeof L === 'undefined') return;
    map = L.map('map', { zoomControl: false, attributionControl: false }).setView([-35.6800, -71.7400], 12);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    ['coverage', 'network', 'trails', 'points', 'incidents', 'plan'].forEach(function (name) { groups[name] = L.layerGroup().addTo(map); });
    map.removeLayer(groups.trails);
    setBase('street');
    map.on('click', function (e) {
      if (!ui.planning) return;
      ui.plan = { lat: e.latlng.lat, lon: e.latlng.lng, km: PLAN_KM[$('#plan-kind').value], kind: $('#plan-kind').value };
      ui.covNode = null;
      setPlanning(false);
      renderMap();
    });
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe($('#map'));
  }

  function setBase(name) {
    if (!map) return;
    if (baseLayer) map.removeLayer(baseLayer);
    baseLayer = L.tileLayer('/api/tiles/' + name + '/{z}/{x}/{y}.png', { minZoom: 3, maxZoom: 18, className: 'tiles-' + name }).addTo(map);
    $$('[data-base]').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.base === name); });
  }

  function distanceKm(a, b) { return map.distance([a.lat, a.lon], [b.lat, b.lon]) / 1000; }
  function linkBetween(a, b) {
    return data.links.some(function (l) { return (l.a === a && l.b === b) || (l.a === b && l.b === a); });
  }
  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim(); }

  function marker(lat, lon, cls, size, text, tooltip, onClick) {
    // Los SOS se dibujan sobre su posición para no tapar el Punto de Encuentro que está al lado
    var anchorY = cls.indexOf('mk-inc') === 0 ? size + 6 : size / 2;
    var m = L.marker([lat, lon], {
      icon: L.divIcon({ className: '', html: '<div class="mk ' + cls + '">' + esc(text || '') + '</div>', iconSize: [size, size], iconAnchor: [size / 2, anchorY] }),
      keyboard: true, title: tooltip || ''
    });
    if (tooltip) m.bindTooltip(esc(tooltip), { direction: 'bottom', offset: [0, size / 2], className: 'tag-map', permanent: cls.indexOf('mk-inc') < 0 && cls.indexOf('mk-other') < 0 });
    if (onClick) m.on('click', function () { if (!ui.planning) onClick(); });
    return m;
  }

  var mapSignature = '';
  function renderMap() {
    if (!map || !data) return;
    var positioned = data.nodes.filter(hasPos);
    var signature = JSON.stringify([positioned.map(function (n) { return [n.node_num, n.lat, n.lon, n.role, n.online, n.low_battery, n.coverage_km, n.name, n.point.people]; }),
      data.links.map(function (l) { return [l.a, l.b]; }),
      data.incidents.map(function (i) { return [i.id, i.status, i.lat, i.lon]; }),
      ui.selected, ui.covNode, ui.plan, document.documentElement.getAttribute('data-theme')]);
    if (signature !== mapSignature) {
      mapSignature = signature;
      ['coverage', 'network', 'points', 'incidents', 'plan'].forEach(function (name) { groups[name].clearLayers(); });

      positioned.forEach(function (n) {
        var on = ui.covNode === n.node_num;
        var c = color(n.online ? 'green' : 'red');
        L.circle([n.lat, n.lon], {
          radius: n.coverage_km * 1000, color: c, weight: on ? 2.5 : 1, opacity: on ? 1 : .55,
          fillColor: c, fillOpacity: on ? .14 : .04, dashArray: n.online ? null : '6 6', interactive: false
        }).addTo(groups.coverage);

        var pick = function () { ui.covNode = n.node_num; ui.plan = null; renderMap(); };
        var off = n.online ? '' : ' off';
        if (n.role === 'punto') {
          var people = n.point.people === null || n.point.people === undefined ? '' : n.point.people;
          marker(n.lat, n.lon, 'mk-point' + off + (n.low_battery ? ' low' : ''), 26, String(people), n.name, pick).addTo(groups.points);
        } else {
          var cls = { central: 'mk-central', repetidor: 'mk-rep', institucion: 'mk-inst', otro: 'mk-other' }[n.role];
          var size = n.role === 'central' ? 28 : (n.role === 'otro' ? 14 : 20);
          marker(n.lat, n.lon, cls + off, size, '', n.name, pick).addTo(groups.network);
        }
      });

      data.links.forEach(function (l) {
        var a = nodeBy(l.a), b = nodeBy(l.b);
        if (!a || !b || !hasPos(a) || !hasPos(b)) return;
        var alive = a.online && b.online;
        L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: color(alive ? 'green' : 'red'), weight: 1.5, dashArray: '4 6', opacity: .7, interactive: false }).addTo(groups.network);
      });

      data.incidents.forEach(function (i) {
        if (!hasPos(i) || (i.status === 'resuelto' && i.id !== ui.selected)) return;
        var sel = i.id === ui.selected;
        var m = marker(i.lat, i.lon, 'mk-inc dot--' + STATUS[i.status].color + (sel ? ' sel' : ''), sel ? 28 : 22, '', i.code + ' · ' + i.type, function () { selectIncident(i.id, false); });
        m.setZIndexOffset(sel ? 1000 : 500).addTo(groups.incidents);
      });

      if (ui.plan) {
        L.circle([ui.plan.lat, ui.plan.lon], { radius: ui.plan.km * 1000, color: color('amber'), weight: 2, dashArray: '7 6', fillOpacity: .08, interactive: false }).addTo(groups.plan);
        marker(ui.plan.lat, ui.plan.lon, 'mk-plan', 16, '', 'Nodo planificado').addTo(groups.plan);
      }
    }

    if (!fitted && positioned.length) { fitted = true; centerMap(); }
    renderCoverage();
  }

  function centerMap() {
    if (!map || !data) return;
    var pts = data.nodes.filter(hasPos).concat(data.incidents.filter(function (i) { return i.status !== 'resuelto' && hasPos(i); }))
      .map(function (x) { return [x.lat, x.lon]; });
    if (!pts.length) { toast('Todavía no hay posiciones para mostrar'); return; }
    map.fitBounds(L.latLngBounds(pts).pad(0.2), { maxZoom: 14 });
  }

  function loadTrails() {
    groups.trails.clearLayers();
    data.nodes.forEach(function (n) {
      fetch('/api/nodes/' + n.node_num + '/path').then(function (r) { return r.json(); }).then(function (path) {
        if (path.length < 2) return;
        L.polyline(path.map(function (p) { return [p.latitude, p.longitude]; }), { color: color('blue'), weight: 2, opacity: .8 }).addTo(groups.trails);
      }).catch(function () {});
    });
  }

  function tag(text, c) { return '<span class="tag"><i class="dot dot--' + c + '"></i>' + esc(text) + '</span>'; }

  function renderCoverage() {
    var box = $('#coverage');
    var positioned = data.nodes.filter(hasPos);
    var me = ui.covNode ? nodeBy(ui.covNode) : null;
    if (me && !hasPos(me)) me = null;
    if (!me && !ui.plan) {
      setHtml(box, '<span class="muted">' + (positioned.length
        ? 'Toque un nodo para ver su radio de cobertura y con quién se solapa, o use “Planificar nodo”.'
        : 'Ningún nodo tiene posición. Asígnela en “Puntos y red” con el botón Configurar.') + '</span>');
      return;
    }
    var origin = ui.plan || me;
    var radius = ui.plan ? ui.plan.km : me.coverage_km;
    var overlaps = positioned.filter(function (n) {
      return (!me || n.node_num !== me.node_num) && distanceKm(origin, n) < radius + n.coverage_km;
    }).sort(function (a, b) { return distanceKm(origin, a) - distanceKm(origin, b); });

    var title, sub, tags, verdict, tone;
    if (ui.plan) {
      var live = overlaps.filter(function (n) { return n.online; });
      title = 'Nodo planificado';
      sub = (ui.plan.kind === 'repetidor' ? 'Repetidor' : 'Punto de Encuentro') + ', radio ' + km(radius);
      tags = overlaps.map(function (n) { return tag(n.name + ' (' + km(distanceKm(origin, n)) + ')', n.online ? 'green' : 'red'); });
      verdict = live.length
        ? 'Quedaría conectado (estimado) con ' + plural(live.length, 'nodo', 'nodos') + '. Confirme con una prueba de enlace en terreno.'
        : 'Sin solape con nodos activos: quedaría aislado. Acérquelo a la red o agregue un repetidor.';
      tone = live.length ? 'green' : 'red';
    } else {
      var confirmed = 0;
      tags = overlaps.map(function (n) {
        var off = !me.online || !n.online;
        var linked = !off && linkBetween(me.node_num, n.node_num);
        if (linked) confirmed++;
        return tag(n.name + ' (' + km(distanceKm(origin, n)) + ') · ' + (off ? 'sin contacto' : linked ? 'enlace confirmado' : 'solo solape'), off ? 'red' : linked ? 'green' : 'amber');
      });
      title = me.name;
      sub = 'radio estimado ' + km(radius);
      if (!me.online) { verdict = 'El nodo no responde. Revise energía o antena.'; tone = 'red'; }
      else if (confirmed) { verdict = 'Conectado: ' + plural(confirmed, 'enlace confirmado', 'enlaces confirmados') + ' por radio.'; tone = 'green'; }
      else if (overlaps.length) { verdict = 'Hay solape, pero ningún enlace confirmado por radio: puede haber un obstáculo o faltar datos de vecindad.'; tone = 'amber'; }
      else { verdict = 'Sin solape con otros nodos: aislado.'; tone = 'red'; }
    }
    setHtml(box, '<b>' + esc(title) + '</b><span class="muted">' + sub + '</span>' + tags.join('') +
      '<span class="verdict c-' + tone + '">' + verdict + '</span><button type="button" class="btn btn--small" id="cov-clear">Limpiar</button>');
  }

  function setPlanning(on) {
    ui.planning = on;
    $('#plan').setAttribute('aria-pressed', on);
    $('#plan-kind').hidden = !on;
    $('#maphint').hidden = !on;
    $('#maphint').textContent = 'Haga clic en el mapa para ubicar el nodo';
    $('.mapwrap').classList.toggle('is-planning', on);
  }

  /* ====================================================================
     PUNTOS Y RED
     ==================================================================== */
  function pointState(n) {
    if (!n.online) return ['Sin contacto', 'red'];
    if (n.low_battery) return ['Batería baja', 'amber'];
    return ['Operativo', 'green'];
  }
  function stateCell(s) { return '<span class="state c-' + s[1] + '"><i class="dot"></i>' + s[0] + '</span>'; }
  function nameCell(n) { return '<td><b>' + esc(n.name) + '</b><span class="sub mono">' + esc(n.node_id) + '</span></td>'; }
  function energyCell(n) {
    var pct = n.battery === null || n.battery === undefined ? null : Math.min(100, n.battery);
    var meter = pct === null || n.battery > 100 ? '' : '<span class="meter"><span style="width:' + pct + '%"></span></span>';
    return meter + '<span class="mono">' + battery(n) + '</span>';
  }
  function configButton(n) { return '<td><button type="button" class="link" data-config="' + n.node_num + '">Configurar</button></td>'; }
  function dash(v) { return v === null || v === undefined || v === '' ? '—' : esc(v); }

  function renderNetwork() {
    var points = data.nodes.filter(function (n) { return n.role === 'punto'; });
    var persons = points.reduce(function (a, n) { return a + (n.point.people || 0); }, 0);
    var wifi = points.reduce(function (a, n) { return a + (n.point.wifi || 0); }, 0);
    $('#points-summary').textContent = plural(persons, 'persona', 'personas') + ' · ' + plural(wifi, 'celular conectado', 'celulares conectados');

    setHtml($('#points-body'), points.length ? points.map(function (n) {
      return '<tr>' + nameCell(n) + '<td>' + stateCell(pointState(n)) + '</td><td class="mono">' + dash(n.point.people) + '</td><td class="mono">' + dash(n.point.wifi) + '</td>' +
        '<td class="mono">' + km(n.coverage_km) + '</td><td>' + energyCell(n) + '<span class="sub">' + esc(n.point.solar) + '</span></td>' +
        '<td class="mono' + (n.online ? '' : ' c-red') + '">' + ago(n.last_heard) + '</td><td>' + dash(n.point.needs) + '</td>' + configButton(n) + '</tr>';
    }).join('') : '<tr><td colspan="9" class="empty">Aún no hay Puntos de Encuentro. Aparecen al enviar su estado, o puede marcar un nodo como Punto en “Configurar”.</td></tr>');

    var infra = data.nodes.filter(function (n) { return n.role !== 'punto'; });
    setHtml($('#infra-body'), infra.length ? infra.map(function (n) {
      var state = n.online ? ['En línea', 'green'] : [n.last_heard ? 'Sin contacto' : 'Nunca escuchado', 'red'];
      return '<tr>' + nameCell(n) + '<td>' + ROLE[n.role] + (n.is_self ? ' (este nodo)' : '') + '</td><td class="mono">' + km(n.coverage_km) + '</td><td>' + stateCell(state) + '</td>' +
        '<td>' + energyCell(n) + '</td><td class="mono">' + (n.snr === null || n.snr === undefined ? '—' : n.snr.toFixed(1) + ' dB') + '</td><td class="mono">' + dash(n.hops) + '</td>' +
        '<td class="mono muted">' + (n.is_self ? '—' : ago(n.last_heard)) + '</td>' + configButton(n) + '</tr>';
    }).join('') : '<tr><td colspan="9" class="empty">La radio todavía no ha escuchado otros nodos.</td></tr>');

    renderPeople();
    renderChannel();

    if (document.activeElement !== $('#notice-dest')) {
      setOptions($('#notice-dest'), [['^all', 'Todos los Puntos de Encuentro']].concat(points.map(function (n) { return [n.node_id, n.name]; })));
    }
    setHtml($('#notices'), data.notices.map(function (n) {
      var dest = n.dest === '^all' ? 'Todos' : (points.filter(function (p) { return p.node_id === n.dest; })[0] || { name: n.dest }).name;
      return '<li><span class="muted mono">' + dayTime(n.timestamp) + '</span> <span class="muted">· ' + esc(dest) + ' · ' + esc(n.status) + '</span><br>' + esc(n.text) + '</li>';
    }).join(''));

    setHtml($('#backup-info'),
      '<dt>Eventos sin respaldar</dt><dd class="mono">' + data.backup.pending + '</dd>' +
      '<dt>Último respaldo</dt><dd class="mono">' + (data.backup.last_export ? dayTime(data.backup.last_export) : 'nunca') + '</dd>');

    setHtml($('#audit'), data.audit.length ? data.audit.map(function (a) {
      return '<li><span class="mono muted">' + hhmm(a.timestamp) + '</span><span><b>' + esc(a.who) + '</b> ' + esc(a.text) + '</span></li>';
    }).join('') : '<li><span></span><span class="muted">Sin actividad registrada.</span></li>');
  }

  function renderPeople() {
    var q = ui.query.trim().toLowerCase();
    var list = data.registry.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) !== -1; }).slice(0, 50);
    setHtml($('#people'), list.length ? list.map(function (p) {
      var node = nodeBy(p.node_num);
      var hurt = p.state === 'herido';
      return '<li><b>' + esc(p.name) + '</b><span class="' + (hurt ? 'c-amber' : 'c-green') + '">' + (hurt ? 'Herido' : 'Bien') + '</span>' +
        '<span class="muted small">' + esc(node ? node.name : '') + '</span><span class="muted small mono">' + dayTime(p.timestamp) + '</span></li>';
    }).join('') : '<li><span class="muted">' + (q ? 'Sin coincidencias.' : 'Todavía no hay personas registradas.') + '</span></li>');
  }

  function renderChannel() {
    var byMinute = {};
    data.channel.forEach(function (c) { byMinute[c.minute] = c.util; });
    var end = Math.floor(now() / 60);
    var last = data.channel.length ? data.channel[data.channel.length - 1].util : null;
    var max = 50;
    data.channel.forEach(function (c) { if (c.util > max) max = c.util; });
    var bars = '<b style="bottom:' + (40 / max * 100) + '%"></b>';
    for (var m = end - 29; m <= end; m++) {
      var u = byMinute[m];
      bars += u === undefined ? '<i class="none"></i>' : '<i class="' + (u >= 40 ? 'hi' : '') + '" style="height:' + (u / max * 100) + '%"></i>';
    }
    setHtml($('#util-chart'), bars);
    var text = last === null ? '—' : Math.round(last) + '%';
    $('#util-now').textContent = text;
    $('#util-chart').setAttribute('aria-label', 'Uso del canal, valor más reciente ' + text);
    $('#util-note').textContent = last === null ? 'Sin lecturas de la radio en los últimos 30 minutos.' : '';
    $('#rail-util').textContent = text;
    $('#rail-util-bar').style.width = (last === null ? 0 : Math.min(100, last)) + '%';
  }

  /* ---------- Configurar nodo ---------- */
  function openNodeDialog(n) {
    $('#n-id').value = n ? n.node_id : '';
    $('#n-id').readOnly = !!n;
    $('#n-label').value = n ? n.label : '';
    $('#n-role').value = n ? (n.role === 'otro' ? 'punto' : n.role) : 'punto';
    $('#n-lat').value = n && n.fixed_lat !== null ? n.fixed_lat : '';
    $('#n-lon').value = n && n.fixed_lon !== null ? n.fixed_lon : '';
    $('#n-km').value = n ? n.coverage_km : '';
    $('#node-dialog').showModal();
  }

  /* ====================================================================
     RADIO
     ==================================================================== */
  function renderRadio() {
    if (document.activeElement !== $('#radio-target')) {
      setOptions($('#radio-target'), [['^all', 'Toda la malla']].concat(
        data.nodes.filter(function (n) { return !n.is_self; }).map(function (n) { return [n.node_id, n.name]; })));
    }
    var chat = $('#chat');
    var mine = data.radio.my_node_num;
    var atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
    var changed = chat.__count !== data.messages.length;
    setHtml(chat, data.messages.length ? data.messages.map(function (m) {
      var own = (mine && m.from_num === mine) || m.sender_name === 'Puesto de Mando (Base)';
      var to = m.to_num === BROADCAST ? 'Toda la malla' : ((nodeBy(m.to_num) || {}).name || 'Privado');
      return '<div class="msg' + (own ? ' msg--mine' : '') + (m.is_emergency ? ' msg--sos' : '') + '">' +
        '<div class="msg__meta">' + esc(own ? 'Central' : m.sender_name) + ' → ' + esc(to) + ' · ' + dayTime(m.timestamp) + '</div>' +
        '<div class="msg__text">' + esc(m.text) + '</div></div>';
    }).join('') : '<div class="empty">Sin mensajes todavía.</div>');
    chat.__count = data.messages.length;
    if (changed && atBottom) chat.scrollTop = chat.scrollHeight;
  }

  /* ====================================================================
     ESTADO Y CONEXIÓN
     ==================================================================== */
  var online = false;

  function renderSystem() {
    var dot = $('#radio-dot');
    var connected = online && data && data.radio.is_connected;
    dot.className = 'dot dot--' + (connected ? 'green' : online ? 'red' : 'amber');
    $('#radio-state').textContent = !online ? 'Sin conexión con la central' : connected ? 'Radio conectada' : 'Radio desconectada';
    $('#radio-detail').textContent = data ? (connected ? data.radio.my_node_id : data.radio.port) : '';
    if (data) {
      $('#site-name').textContent = data.site;
      $('#backup-pending').textContent = data.backup.pending + ' eventos sin respaldar';
    }
  }

  function render() {
    if (!data) return;
    renderSystem();
    renderOperation();
    renderNetwork();
    renderRadio();
  }

  var loading = false, again = false;
  function refresh() {
    if (loading) { again = true; return; }
    loading = true;
    fetch('/api/state', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (state) {
        data = state;
        clockSkew = state.now - Math.floor(Date.now() / 1000);
        online = true;
        render();
      })
      .catch(function (e) { console.warn('[AlertaMesh] No se pudo leer el estado:', e); online = false; renderSystem(); })
      .then(function () { loading = false; if (again) { again = false; refresh(); } });
  }

  var refreshTimer = null;
  function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(function () { refreshTimer = null; refresh(); }, 250);
  }

  var ws = null, pingTimer = null;
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = function () {
      clearInterval(pingTimer);
      pingTimer = setInterval(function () { if (ws.readyState === WebSocket.OPEN) ws.send('{"action":"ping"}'); }, 15000);
      refresh();
    };
    ws.onclose = function () { clearInterval(pingTimer); online = false; renderSystem(); setTimeout(connect, 3000); };
    ws.onmessage = function (e) {
      var evt;
      try { evt = JSON.parse(e.data); } catch (err) { return; }
      if (evt.type === 'pong' || evt.type === 'init') return;
      if (evt.type === 'error') { toast((evt.data && evt.data.message) || 'Error en la transmisión'); return; }
      if (evt.type === 'sos') {
        startSiren(5000);
        toast('Nuevo SOS ' + evt.data.code);
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      }
      scheduleRefresh();
    };
  }

  /* ====================================================================
     EVENTOS
     ==================================================================== */
  function updateCount(input, output, max) { $(output).textContent = $(input).value.length + '/' + max; }

  function chips(container, items, input, count, max) {
    $(container).innerHTML = items.map(function (it, i) { return '<button type="button" data-i="' + i + '">' + esc(it[0]) + '</button>'; }).join('');
    $(container).addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      $(input).value = items[+b.dataset.i][1].slice(0, max);
      updateCount(input, count, max);
      $(input).focus();
    });
    $(input).addEventListener('input', function () { updateCount(input, count, max); });
  }

  function showView() {
    var name = location.hash.slice(1);
    if (['operacion', 'red', 'radio'].indexOf(name) < 0) name = 'operacion';
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + name; });
    $$('.nav [data-view]').forEach(function (a) {
      if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (name === 'operacion' && map) setTimeout(function () { map.invalidateSize(); }, 50);
    if (name === 'radio') { var c = $('#chat'); c.scrollTop = c.scrollHeight; }
    window.scrollTo(0, 0);
  }

  function syncTheme() {
    var theme = document.documentElement.getAttribute('data-theme');
    $$('[data-theme-set]').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.themeSet === theme); });
  }

  function bind() {
    window.addEventListener('hashchange', showView);
    document.addEventListener('pointerdown', unlockAudio, { once: true });

    $$('[data-theme-set]').forEach(function (b) {
      b.addEventListener('click', function () { window.setTheme(b.dataset.themeSet); syncTheme(); renderMap(); });
    });

    try { $('#operator').value = localStorage.getItem('alertamesh-operator') || ''; } catch (e) { /* sin almacenamiento */ }
    $('#operator').addEventListener('change', function () {
      try { localStorage.setItem('alertamesh-operator', this.value.trim()); } catch (e) { /* sin almacenamiento */ }
    });

    $('#mute').addEventListener('click', function () {
      ui.muted = !ui.muted;
      if (ui.muted) stopSiren();
      this.setAttribute('aria-pressed', ui.muted);
      this.querySelector('use').setAttribute('href', ui.muted ? '#i-volume-off' : '#i-volume');
      this.querySelector('span').textContent = ui.muted ? 'Sirena silenciada' : 'Sirena activa';
    });

    $('#banner-attend').addEventListener('click', function () { ui.filter = 'activos'; selectIncident(+this.dataset.id, true); });
    $('#filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]');
      if (b) { ui.filter = b.dataset.filter; ui.selected = null; renderOperation(); }
    });
    $('#queue').addEventListener('click', function (e) {
      var b = e.target.closest('[data-id]');
      if (b) selectIncident(+b.dataset.id, true);
    });

    function changeStatus(status) {
      var inc = selectedIncident();
      if (!inc) return;
      post('/api/incidents/' + inc.id + '/status', { status: status }).catch(function () {});
    }
    $('#d-next').addEventListener('click', function () {
      var inc = selectedIncident();
      if (!inc || !NEXT[inc.status]) return;
      if (inc.status === 'nuevo' && !inc.unit) { $('#d-unit').focus(); toast('Elija primero la unidad que atenderá el aviso'); return; }
      changeStatus(NEXT[inc.status][0]);
    });
    $('#d-reopen').addEventListener('click', function () { changeStatus('nuevo'); });
    $('#d-unit').addEventListener('change', function () {
      var inc = selectedIncident();
      this.blur();
      if (inc) post('/api/incidents/' + inc.id + '/unit', { unit: $('#d-unit').value }).catch(function () {});
    });

    chips('#reply-quick', [
      ['Vamos en camino', 'Recibido, una unidad va en camino.'],
      ['Quédense en el Punto', 'Permanezcan en el Punto de Encuentro.'],
      ['Pedir referencia', 'Necesitamos una referencia exacta del lugar.'],
      ['Zona peligrosa', 'No se acerquen a la zona afectada.']
    ], '#reply-text', '#reply-count', 120);
    $('#reply-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var inc = selectedIncident(), text = $('#reply-text').value.trim();
      if (!inc || !text) return;
      post('/api/incidents/' + inc.id + '/reply', { text: text }).then(function () {
        $('#reply-text').value = '';
        updateCount('#reply-text', '#reply-count', 120);
        toast('Respuesta transmitida');
      }).catch(function () {});
    });

    $$('[data-base]').forEach(function (b) { b.addEventListener('click', function () { setBase(b.dataset.base); }); });
    $$('[data-layer]').forEach(function (box) {
      box.addEventListener('change', function () {
        if (!map) return;
        var group = groups[box.dataset.layer];
        if (box.checked) { map.addLayer(group); if (box.dataset.layer === 'trails' && data) loadTrails(); }
        else map.removeLayer(group);
      });
    });
    $('#center-map').addEventListener('click', centerMap);
    $('#plan').addEventListener('click', function () {
      var on = !ui.planning;
      setPlanning(on);
      if (on) { ui.covNode = null; ui.plan = null; renderMap(); }
    });
    $('#coverage').addEventListener('click', function (e) {
      if (e.target.id === 'cov-clear') { ui.covNode = null; ui.plan = null; renderMap(); }
    });

    $('#person-search').addEventListener('input', function () { ui.query = this.value; if (data) renderPeople(); });
    ['#points-body', '#infra-body'].forEach(function (sel) {
      $(sel).addEventListener('click', function (e) {
        var b = e.target.closest('[data-config]');
        if (b) openNodeDialog(nodeBy(+b.dataset.config));
      });
    });
    $('#add-node').addEventListener('click', function () { openNodeDialog(null); });
    $('#n-cancel').addEventListener('click', function () { $('#node-dialog').close(); });
    $('#node-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var number = function (sel) { var v = $(sel).value; return v === '' ? null : Number(v); };
      post('/api/nodes/' + encodeURIComponent($('#n-id').value.trim()) + '/config', {
        label: $('#n-label').value.trim(), role: $('#n-role').value,
        lat: number('#n-lat'), lon: number('#n-lon'), coverage_km: number('#n-km')
      }).then(function () { $('#node-dialog').close(); toast('Nodo guardado'); }).catch(function () {});
    });

    chips('#notice-templates', [
      ['Albergue', 'Albergue habilitado en [lugar]. Lleve documentos y abrigo.'],
      ['Evacuación', 'Evacuar [sector] hacia [lugar seguro]. Siga las instrucciones.'],
      ['Agua potable', 'Entrega de agua en [lugar] a las [hora]. Traiga bidones.'],
      ['Corte de ruta', 'Camino [nombre] cortado. No transitar.']
    ], '#notice-text', '#notice-count', 160);
    $('#notice-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var text = $('#notice-text').value.trim();
      if (!text) return;
      if (/\[.+?\]/.test(text)) { toast('Complete los espacios entre corchetes antes de enviar'); return; }
      post('/api/notices', { dest: $('#notice-dest').value, text: text }).then(function () {
        $('#notice-text').value = '';
        updateCount('#notice-text', '#notice-count', 160);
        toast('Aviso transmitido');
      }).catch(function () {});
    });

    $('#export-backup').addEventListener('click', function () { setTimeout(refresh, 1500); });
    $('#import-config').addEventListener('click', function () { $('#import-file').click(); });
    $('#import-file').addEventListener('change', function () {
      var file = this.files[0], input = this;
      if (!file) return;
      file.text().then(function (text) {
        var config;
        try { config = JSON.parse(text); } catch (e) { toast('El archivo no es JSON válido'); return; }
        return post('/api/config', { config: config }).then(function (r) {
          toast('Importados ' + r.nodes + ' nodos y ' + r.units + ' unidades');
        });
      }).catch(function () {}).then(function () { input.value = ''; });
    });

    chips('#radio-quick', [
      ['SITREP', 'SITREP: solicito reporte de situación y novedades.'],
      ['Base OK', 'Base operativa. Mantengan enlace.'],
      ['Prueba', 'Prueba de enlace desde la central. Confirmen recepción.']
    ], '#radio-text', '#radio-count', 200);
    $('#radio-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var text = $('#radio-text').value.trim();
      if (!text) return;
      var dest = $('#radio-target').value;
      post('/api/messages', { text: text, destination_id: dest === '^all' ? null : dest }).then(function () {
        $('#radio-text').value = '';
        updateCount('#radio-text', '#radio-count', 200);
      }).catch(function () {});
    });
    $('#radio-text').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#radio-form').requestSubmit(); }
    });
  }

  function tick() {
    var d = new Date();
    $('#clock-local').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    $('#clock-utc').textContent = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
  }

  bind();
  syncTheme();
  showView();
  setupMap();
  tick();
  setInterval(tick, 1000);
  setInterval(refresh, 20000);   // mantiene al día "hace X" y los nodos sin contacto
  refresh();
  connect();
})();
