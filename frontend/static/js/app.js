/* ==========================================================================
   ALERTA MESH — PUESTO DE MANDO C2 · app.js
   Interactividad de UI únicamente (pestañas, relojes, filtros, chat local,
   sirena de prueba). Los datos de abajo son DEMO: el backend/radio los
   reemplaza usando la API pública `window.AlertaMeshUI` (al final del archivo).
   Sin dependencias externas.
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var ico = function (name, cls) {
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  };

  /* ------------------------------------------------------------------------
     Datos DEMO (reemplazar con datos reales)
     x / y = posición en % sobre el mapa simulado; en Leaflet use lat/lon reales.
     status: online | idle | sos
     ------------------------------------------------------------------------ */
  var MAP = { lat: -35.5821, lon: -71.1934, dLat: 0.036, dLon: 0.060 };
  var BASE = { x: 46, y: 56 };

  var nodes = [
    { id: '!a3f9c21e', call: 'CÓNDOR-3', name: 'Sgto. R. Fuentes',  status: 'sos',    batt: 41, volt: 3.71, sig: 2, x: 72, y: 28, seen: 'hace 3 s' },
    { id: '!b71e04d2', call: 'HALCÓN-1', name: 'Cabo J. Rivas',     status: 'online', batt: 88, volt: 4.12, sig: 4, x: 57, y: 46, seen: 'hace 5 s' },
    { id: '!c0d85a17', call: 'HALCÓN-2', name: 'Paramédico M. Soto', status: 'online', batt: 74, volt: 3.93, sig: 3, x: 35, y: 40, seen: 'hace 12 s' },
    { id: '!d49b73ee', call: 'ÁGUILA-4', name: 'Brig. P. Lagos',    status: 'online', batt: 63, volt: 3.86, sig: 3, x: 60, y: 70, seen: 'hace 8 s' },
    { id: '!e2a1f09c', call: 'PUMA-2',   name: 'Rescatista A. Mella', status: 'online', batt: 29, volt: 3.54, sig: 2, x: 24, y: 66, seen: 'hace 21 s' },
    { id: '!f5c37b80', call: 'ZORRO-6',  name: 'Guía canino D. Vera', status: 'online', batt: 92, volt: 4.15, sig: 4, x: 80, y: 58, seen: 'hace 4 s' },
    { id: '!0a6e2d93', call: 'TUCÁN-5',  name: 'Enlace C. Parra',   status: 'idle',   batt: 18, volt: 3.41, sig: 1, x: 14, y: 30, seen: 'hace 14 min' },
    { id: '!1b8f4c66', call: 'LIEBRE-7', name: 'Op. drones T. Núñez', status: 'idle',  batt: 55, volt: 3.82, sig: 0, x: 88, y: 82, seen: 'hace 32 min' }
  ];

  var messages = [
    { kind: 'base',    from: 'BASE C2',  to: 'BROADCAST', time: '00:31', text: 'Verificación de malla. Todos los nodos reporten estado.', status: 'sent' },
    { kind: 'rescuer', from: 'HALCÓN-1', to: 'BASE C2',   time: '00:32', text: 'HALCÓN-1 en posición, sector norte despejado. Batería 88%.' },
    { kind: 'rescuer', from: 'ÁGUILA-4', to: 'BASE C2',   time: '00:36', text: 'Cruzando quebrada, retorno estimado en 40 minutos.' },
    { kind: 'base',    from: 'BASE C2',  to: 'ÁGUILA-4',  time: '00:37', text: 'Recibido. Confirme al llegar al punto de reunión.', status: 'ack' },
    { kind: 'sos',     from: 'SOS',      to: 'BASE C2',   time: '00:52', text: 'CÓNDOR-3: Atrapado, requiere extracción inmediata.' },
    { kind: 'system',  time: '00:52', text: 'Alerta SOS recibida desde !a3f9c21e · sirena activada' }
  ];

  /* ------------------------------------------------------------------------
     Estado de UI
     ------------------------------------------------------------------------ */
  var state = { filter: 'all', query: '', selected: null, muted: false, trails: false, layer: 'tactical' };

  /* ------------------------------------------------------------------------
     Utilidades de geo (mapa simulado)
     ------------------------------------------------------------------------ */
  function toLat(y) { return MAP.lat - (y - 50) / 100 * MAP.dLat; }
  function toLon(x) { return MAP.lon + (x - 50) / 100 * MAP.dLon; }
  function fmtCoord(v) { return v.toFixed(5); }
  function nodeCoords(n) {
    var lat = (typeof n.lat === 'number') ? n.lat : toLat(n.y);
    var lon = (typeof n.lon === 'number') ? n.lon : toLon(n.x);
    return { lat: lat, lon: lon };
  }
  function nowLocal() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  /* ------------------------------------------------------------------------
     Relojes (local y UTC)
     ------------------------------------------------------------------------ */
  function tickClocks() {
    var d = new Date();
    var local = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    var utc = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
    $$('[data-clock="local"]').forEach(function (el) { el.textContent = local; });
    $$('[data-clock="utc"]').forEach(function (el) { el.textContent = utc; });
  }

  /* ------------------------------------------------------------------------
     Pestañas (móvil / tablet vertical). En escritorio todos los paneles son visibles.
     ------------------------------------------------------------------------ */
  function setTab(name) {
    document.body.setAttribute('data-tab', name);
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    // Leaflet: al volver a mostrar el mapa llame a map.invalidateSize()
    window.dispatchEvent(new CustomEvent('alertamesh:tabchange', { detail: { tab: name } }));
    if (name === 'radio') { var c = $('#chat'); if (c) c.scrollTop = c.scrollHeight; }
  }

  /* ------------------------------------------------------------------------
     Flota
     ------------------------------------------------------------------------ */
  var STATUS_LABEL = { online: 'Online', idle: 'Inactivo', sos: 'SOS' };
  var STATUS_ORDER = { sos: 0, online: 1, idle: 2 };

  function battLevel(p) { return p > 50 ? 'ok' : (p >= 20 ? 'mid' : 'low'); }

  function nodeRow(n) {
    var c = nodeCoords(n);
    return '' +
      '<article class="node' + (state.selected === n.id ? ' is-selected' : '') + '" role="listitem" tabindex="0" data-id="' + esc(n.id) + '" data-status="' + n.status + '">' +
        '<div class="node__top">' +
          '<div class="node__id">' +
            '<div class="node__call">' + esc(n.call) + '</div>' +
            '<div class="node__name">' + esc(n.name) + ' · <span class="mono">' + esc(n.id) + '</span></div>' +
          '</div>' +
          '<span class="pill pill--' + n.status + '">' + STATUS_LABEL[n.status] + '</span>' +
          '<button type="button" class="icon-btn" data-msg="' + esc(n.id) + '" aria-label="Enviar mensaje a ' + esc(n.call) + '" title="Enviar mensaje">' + ico('message') + '</button>' +
        '</div>' +
        '<div class="node__meta">' +
          '<div class="batt" data-level="' + battLevel(n.batt) + '" title="Batería">' +
            '<span class="batt__bar"><i style="width:' + Math.max(4, Math.min(100, n.batt)) + '%"></i></span>' +
            '<span class="mono">' + n.batt + '% · ' + n.volt.toFixed(2) + 'V</span>' +
          '</div>' +
          '<div class="sig" data-level="' + n.sig + '" role="img" aria-label="Señal LoRa ' + n.sig + ' de 4"><i></i><i></i><i></i><i></i></div>' +
          '<span class="node__seen mono">' + esc(n.seen || '') + '</span>' +
          '<div class="node__coords mono">' + ico('pin') + fmtCoord(c.lat) + ', ' + fmtCoord(c.lon) + '</div>' +
        '</div>' +
      '</article>';
  }

  function visibleNodes() {
    var q = state.query.trim().toLowerCase();
    return nodes.filter(function (n) {
      if (state.filter !== 'all' && n.status !== state.filter) return false;
      if (!q) return true;
      return (n.call + ' ' + n.name + ' ' + n.id).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || a.call.localeCompare(b.call);
    });
  }

  function renderFleet() {
    var list = $('#fleet-list');
    if (!list) return;
    var vis = visibleNodes();
    list.innerHTML = vis.length
      ? vis.map(nodeRow).join('')
      : '<div class="fleet__empty">Sin resultados para la búsqueda actual.</div>';
    var count = $('#fleet-count');
    if (count) count.textContent = vis.length + '/' + nodes.length;
    updateCounts();
  }

  function updateCounts() {
    var c = { all: nodes.length, online: 0, idle: 0, sos: 0 };
    nodes.forEach(function (n) { if (n.status === 'idle') c.idle++; else c.online++; if (n.status === 'sos') c.sos++; });
    // "Online" incluye nodos en SOS (siguen conectados a la malla)
    Object.keys(c).forEach(function (k) {
      $$('[data-chip="' + k + '"]').forEach(function (el) { el.textContent = c[k]; });
    });
    $$('[data-metric="online"]').forEach(function (el) { el.textContent = c.online; });
    $$('[data-metric="total"]').forEach(function (el) { el.textContent = c.all; });
    $$('[data-metric="sos"]').forEach(function (el) { el.textContent = c.sos; });
    $$('[data-sos-count]').forEach(function (el) { el.textContent = c.sos; el.hidden = c.sos === 0; });
  }

  /* ------------------------------------------------------------------------
     Mapa simulado: marcadores y rastros
     ------------------------------------------------------------------------ */
  function renderMarkers() {
    var box = $('#markers');
    if (!box) return;
    var html = '' +
      '<div class="mk mk--base" style="left:' + BASE.x + '%;top:' + BASE.y + '%">' +
        '<span class="ring ring--mid" style="--d:300px"></span>' +
        '<span class="ring" style="--d:180px"></span>' +
        '<span class="ring" style="--d:420px"></span>' +
        '<span class="mk__hex">' + ico('radio') + '</span>' +
        '<span class="mk__badge mono">BASE C2</span>' +
      '</div>';
    nodes.forEach(function (n) {
      var c = nodeCoords(n);
      html += '' +
        '<button type="button" class="mk mk--' + n.status + (state.selected === n.id ? ' is-selected' : '') + '" data-id="' + esc(n.id) + '"' +
        ' style="left:' + n.x + '%;top:' + n.y + '%" title="' + esc(n.call) + ' · ' + fmtCoord(c.lat) + ', ' + fmtCoord(c.lon) + '"' +
        ' aria-label="' + esc(n.call) + ', ' + STATUS_LABEL[n.status] + '">' +
          '<span class="mk__pulse"></span><span class="mk__dot"></span>' +
          '<span class="mk__badge mono">' + esc(n.call) + '</span>' +
        '</button>';
    });
    box.innerHTML = html;
  }

  function renderTrails() {
    var svg = $('#trails');
    if (!svg) return;
    svg.innerHTML = nodes.map(function (n, i) {
      // Rastro simulado y determinista: base -> nodo con leve ondulación
      var d = 'M' + BASE.x + ' ' + BASE.y;
      var steps = 6;
      var dx = n.x - BASE.x, dy = n.y - BASE.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var px = -dy / len, py = dx / len;
      for (var s = 1; s <= steps; s++) {
        var t = s / steps;
        var w = Math.sin(t * Math.PI * (2 + (i % 3)) + i) * 2.2 * (1 - t * 0.4);
        d += ' L' + (BASE.x + dx * t + px * w).toFixed(2) + ' ' + (BASE.y + dy * t + py * w).toFixed(2);
      }
      return '<path class="' + (n.status === 'sos' ? 'is-sos' : n.status === 'idle' ? 'is-idle' : '') + '" d="' + d + '"/>';
    }).join('');
  }

  function selectNode(id, opts) {
    state.selected = id;
    $$('.node').forEach(function (el) { el.classList.toggle('is-selected', el.getAttribute('data-id') === id); });
    $$('.mk[data-id]').forEach(function (el) { el.classList.toggle('is-selected', el.getAttribute('data-id') === id); });
    if (opts && opts.scroll) {
      var row = $('.node[data-id="' + id + '"]');
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  /* ------------------------------------------------------------------------
     Retícula de coordenadas en vivo
     ------------------------------------------------------------------------ */
  function setupReticle() {
    var wrap = $('#map-wrap'), ret = $('#reticle');
    var latEl = $('#ret-lat'), lonEl = $('#ret-lon');
    if (!wrap) return;
    latEl.textContent = fmtCoord(MAP.lat);
    lonEl.textContent = fmtCoord(MAP.lon);
    function move(e) {
      var r = wrap.getBoundingClientRect();
      var px = Math.max(0, Math.min(r.width, e.clientX - r.left));
      var py = Math.max(0, Math.min(r.height, e.clientY - r.top));
      ret.style.setProperty('--rx', px + 'px');
      ret.style.setProperty('--ry', py + 'px');
      ret.classList.add('is-on');
      latEl.textContent = fmtCoord(toLat(py / r.height * 100));
      lonEl.textContent = fmtCoord(toLon(px / r.width * 100));
    }
    wrap.addEventListener('pointermove', move);
    wrap.addEventListener('pointerdown', move);
    wrap.addEventListener('pointerleave', function () { ret.classList.remove('is-on'); });
    wrap.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') ret.classList.remove('is-on'); });
  }

  /* ------------------------------------------------------------------------
     Capas del mapa
     ------------------------------------------------------------------------ */
  function setLayer(name) {
    state.layer = name;
    var map = $('#map');
    map.classList.remove('map--tactical', 'map--sat', 'map--streets');
    map.classList.add('map--' + name);
    $$('.seg').forEach(function (b) {
      var on = b.getAttribute('data-layer') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    window.dispatchEvent(new CustomEvent('alertamesh:layerchange', { detail: { layer: name } }));
  }

  /* ------------------------------------------------------------------------
     Audio: sirena de prueba con WebAudio (sin archivos externos)
     ------------------------------------------------------------------------ */
  var audio = { ctx: null, nodes: null, timer: null };

  function startSiren(ms) {
    if (state.muted) { toast('Audio silenciado'); return; }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { toast('Audio no disponible'); return; }
    stopSiren(true);
    audio.ctx = audio.ctx || new Ctx();
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    var c = audio.ctx, t = c.currentTime;
    var osc = c.createOscillator(), lfo = c.createOscillator(), lfoGain = c.createGain(), gain = c.createGain();
    osc.type = 'sawtooth'; osc.frequency.value = 760;
    lfo.type = 'triangle'; lfo.frequency.value = 1.2;
    lfoGain.gain.value = 240;
    lfo.connect(lfoGain); lfoGain.connect(osc.frequency);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.1, t + 0.15);
    osc.connect(gain); gain.connect(c.destination);
    osc.start(); lfo.start();
    audio.nodes = { osc: osc, lfo: lfo, gain: gain };
    document.body.classList.add('is-siren');
    audio.timer = setTimeout(function () { stopSiren(); }, ms || 2500);
  }

  function stopSiren(silent) {
    clearTimeout(audio.timer);
    var n = audio.nodes;
    if (n && audio.ctx) {
      var t = audio.ctx.currentTime;
      try {
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setValueAtTime(Math.max(n.gain.gain.value, 0.0001), t);
        n.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        n.osc.stop(t + 0.12); n.lfo.stop(t + 0.12);
      } catch (e) { /* ya detenido */ }
    }
    audio.nodes = null;
    document.body.classList.remove('is-siren');
  }

  function setMuted(m) {
    state.muted = m;
    $$('[data-action="toggle-mute"]').forEach(function (b) {
      b.setAttribute('aria-pressed', m ? 'true' : 'false');
      var use = $('use', b);
      if (use) use.setAttribute('href', m ? '#i-volume-off' : '#i-volume');
      if (b.classList.contains('icon-btn')) {
        b.setAttribute('aria-label', m ? 'Activar audio' : 'Silenciar audio');
        b.title = m ? 'Audio silenciado' : 'Audio activo';
      }
      var lbl = $('[data-mute-label]', b);
      if (lbl) lbl.textContent = m ? 'Audio silenciado' : 'Audio activo';
    });
    if (m) stopSiren();
    toast(m ? 'Audio silenciado' : 'Audio activo');
  }

  /* ------------------------------------------------------------------------
     Banner SOS
     ------------------------------------------------------------------------ */
  var sosNodeId = null;

  function showSOS(n, text, time) {
    sosNodeId = n.id;
    var c = nodeCoords(n);
    $('#sos-call').textContent = n.call;
    $('#sos-id').textContent = n.id;
    $('#sos-coords').textContent = fmtCoord(c.lat) + ', ' + fmtCoord(c.lon);
    $('#sos-text').textContent = text ? '"' + text + '"' : '';
    $('#sos-time').textContent = (time || (function () { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); })()) + ' L';
    $('#sos').classList.add('is-active');
  }
  function hideSOS() { $('#sos').classList.remove('is-active'); sosNodeId = null; }

  /* ------------------------------------------------------------------------
     Radio: destinatarios y chat
     ------------------------------------------------------------------------ */
  function renderTargets() {
    var sel = $('#radio-target');
    var prev = sel.value || '*';
    sel.innerHTML = '<option value="*">Toda la Malla (Broadcast)</option>' +
      nodes.slice().sort(function (a, b) { return a.call.localeCompare(b.call); }).map(function (n) {
        return '<option value="' + esc(n.id) + '">' + esc(n.call) + ' — ' + esc(n.id) + '</option>';
      }).join('');
    sel.value = prev;
    if (sel.value !== prev) sel.value = '*';
  }

  var msgSeq = 0;
  function messageHtml(m, id) {
    if (m.kind === 'system') {
      return '<div class="msg msg--system"><div class="msg__bubble">' + esc(m.time) + ' · ' + esc(m.text) + '</div></div>';
    }
    var status = '';
    if (m.kind === 'base' && m.status) {
      var label = m.status === 'tx' ? 'Transmitiendo…' : (m.status === 'ack' ? 'ACK recibido' : 'Enviado');
      status = '<div class="msg__status is-' + m.status + '" data-status-for="' + id + '">' + label + '</div>';
    }
    return '<div class="msg msg--' + m.kind + '" data-mid="' + id + '">' +
      '<div class="msg__meta"><span class="msg__from">' + esc(m.from) + '</span>' +
      (m.to ? '<span>→ ' + esc(m.to) + '</span>' : '') + '<span>' + esc(m.time) + '</span></div>' +
      '<div class="msg__bubble">' + esc(m.text) + '</div>' + status + '</div>';
  }

  function addMessage(m) {
    var chat = $('#chat');
    var id = 'm' + (++msgSeq);
    chat.insertAdjacentHTML('beforeend', messageHtml(m, id));
    chat.scrollTop = chat.scrollHeight;
    return id;
  }

  function updateCounter() {
    var input = $('#radio-input'), out = $('#char-count');
    var n = input.value.length, max = parseInt(input.getAttribute('maxlength'), 10) || 200;
    out.textContent = n + '/' + max;
    out.classList.toggle('is-warn', n >= max * 0.85 && n < max);
    out.classList.toggle('is-max', n >= max);
  }

  function setStatus(id, status) {
    var el = $('[data-status-for="' + id + '"]');
    if (!el) return;
    el.className = 'msg__status is-' + status;
    el.textContent = status === 'ack' ? 'ACK recibido' : 'Enviado';
  }

  function setupComposer() {
    var form = $('#composer'), input = $('#radio-input');

    input.addEventListener('input', updateCounter);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }
    });

    $$('.quick__btn').forEach(function (b) {
      b.addEventListener('click', function () {
        input.value = b.getAttribute('data-template');
        updateCounter();
        input.focus();
      });
    });
  }

  /* ------------------------------------------------------------------------
     Eventos globales
     ------------------------------------------------------------------------ */
  function bind() {
    // Pestañas
    $$('.tab').forEach(function (t) { t.addEventListener('click', function () { setTab(t.getAttribute('data-tab')); }); });

    // Capas
    $$('.seg').forEach(function (b) { b.addEventListener('click', function () { setLayer(b.getAttribute('data-layer')); }); });

    // Filtros de flota
    $$('.chip').forEach(function (c) {
      c.addEventListener('click', function () {
        state.filter = c.getAttribute('data-filter');
        $$('.chip').forEach(function (x) {
          var on = x === c; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        renderFleet();
      });
    });
    $('#fleet-search').addEventListener('input', function (e) { state.query = e.target.value; renderFleet(); });

    // Lista de flota (delegación)
    $('#fleet-list').addEventListener('click', function (e) {
      var msgBtn = e.target.closest('[data-msg]');
      if (msgBtn) {
        e.stopPropagation();
        $('#radio-target').value = msgBtn.getAttribute('data-msg');
        setTab('radio');
        $('#radio-input').focus();
        return;
      }
      var row = e.target.closest('.node');
      if (row) selectNode(row.getAttribute('data-id'));
    });
    $('#fleet-list').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('node')) {
        e.preventDefault(); selectNode(e.target.getAttribute('data-id'));
      }
    });

    // Marcadores
    $('#markers').addEventListener('click', function (e) {
      var mk = e.target.closest('.mk[data-id]');
      if (mk) { selectNode(mk.getAttribute('data-id'), { scroll: true }); }
    });

    // Acciones por data-action
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-action]');
      if (!a) return;
      switch (a.getAttribute('data-action')) {
        case 'toggle-mute': setMuted(!state.muted); break;
        case 'test-siren': startSiren(2500); if (!state.muted) toast('Prueba de sirena'); break;
        case 'sos-silence': stopSiren(); toast('Sirena silenciada'); break;
        case 'sos-view-map':
          setTab('map');
          if (sosNodeId) {
            selectNode(sosNodeId, { scroll: true });
            var mk = $('.mk[data-id="' + sosNodeId + '"]');
            if (mk) { mk.classList.add('is-flash'); setTimeout(function () { mk.classList.remove('is-flash'); }, 2000); }
          }
          break;
        case 'center-mesh':
          selectNode(null);
          $$('.mk[data-id]').forEach(function (m) { m.classList.add('is-flash'); setTimeout(function () { m.classList.remove('is-flash'); }, 1900); });
          toast('Malla centrada · ' + nodes.length + ' nodos');
          window.dispatchEvent(new CustomEvent('alertamesh:centermesh'));
          break;
        case 'toggle-trails':
          state.trails = !state.trails;
          a.setAttribute('aria-pressed', state.trails ? 'true' : 'false');
          $('#map').classList.toggle('trails-on', state.trails);
          toast(state.trails ? 'Rastros GPS activados' : 'Rastros GPS ocultos');
          window.dispatchEvent(new CustomEvent('alertamesh:trails', { detail: { on: state.trails } }));
          break;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Inicio
     ------------------------------------------------------------------------ */
  function renderAll() {
    renderFleet(); renderMarkers(); renderTrails(); renderTargets();
  }

  function init() {
    bind();
    setupReticle();
    setupComposer();
    renderAll();
    messages.forEach(addMessage);
    updateCounter();
    tickClocks();
    setInterval(tickClocks, 1000);

    var sosNode = nodes.filter(function (n) { return n.status === 'sos'; })[0];
    if (sosNode) showSOS(sosNode, 'Atrapado, requiere extracción inmediata.', '00:52:07');
  }

  /* ------------------------------------------------------------------------
     API pública para el integrador (backend / Leaflet / radio)
     ------------------------------------------------------------------------ */
  window.AlertaMeshUI = {
    /** Reemplaza la lista de nodos. Cada nodo: {id, call, name, status, batt, volt, sig, lat, lon, seen} */
    setNodes: function (list) { nodes = list || []; renderAll(); },
    /** Actualiza o inserta un nodo individual en memoria sin reconstruir todo el estado */
    upsertNode: function (updated) {
      if (!updated || !updated.id) return;
      var found = false;
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].id === updated.id) {
          for (var k in updated) {
            if (updated[k] !== undefined && updated[k] !== null) {
              nodes[i][k] = updated[k];
            }
          }
          found = true;
          break;
        }
      }
      if (!found) {
        nodes.push(updated);
      }
      renderFleet();
      renderTargets();
    },
    getNodes: function () { return nodes; },
    /** Agrega un mensaje: {kind:'base'|'rescuer'|'sos'|'system', from, to, time, text, status} */
    addMessage: addMessage,
    showSOS: function (nodeId, text) {
      var n = nodes.filter(function (x) { return x.id === nodeId; })[0];
      if (n) showSOS(n, text);
    },
    hideSOS: hideSOS,
    startSiren: startSiren,
    stopSiren: stopSiren,
    toast: toast,
    /** Quita el mapa simulado para montar Leaflet en #map */
    removeMock: function () { var m = $('#map-mock'); if (m && m.parentNode) m.parentNode.removeChild(m); },
    setTab: setTab
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* ==========================================================================
   ALERTA MESH C2 — ADAPTADOR EN VIVO (WEBSOCKET, RADIO WISBLOCK & LEAFLET)
   ========================================================================== */
(function initLiveBackend() {
  var ws = null;
  var leafletMap = null;
  var currentTileLayer = null;
  var leafletMarkers = {};
  var leafletPolylines = {};
  var showTrails = false;
  var activeAlertId = null;

  // 1. Inicializar Leaflet Real
  function setupLeaflet() {
    if (typeof L === 'undefined') {
      setTimeout(setupLeaflet, 100);
      return;
    }

    // Quitar el mapa SVG simulado
    if (window.AlertaMeshUI && window.AlertaMeshUI.removeMock) {
      window.AlertaMeshUI.removeMock();
    }

    var mapEl = document.getElementById('map');
    if (!mapEl) return;

    leafletMap = L.map('map', {
      zoomControl: false,
      attributionControl: false
    }).setView([-35.4247, -71.6263], 13); // Región del Maule / Talca

    L.control.zoom({ position: 'bottomright' }).addTo(leafletMap);

    setLeafletLayer('tactical');

    // Actualizar retícula en vivo cuando el cursor se mueve por el mapa
    leafletMap.on('mousemove', function (e) {
      var latEl = document.getElementById('ret-lat');
      var lonEl = document.getElementById('ret-lon');
      if (latEl) latEl.textContent = e.latlng.lat.toFixed(5);
      if (lonEl) lonEl.textContent = e.latlng.lng.toFixed(5);
    });

    // Escuchar eventos emitidos por la UI de Gemini Argon
    window.addEventListener('alertamesh:layerchange', function (e) {
      setLeafletLayer(e.detail.layer);
    });

    window.addEventListener('alertamesh:centermesh', function () {
      centerMeshOnMap();
    });

    window.addEventListener('alertamesh:trails', function (e) {
      showTrails = Boolean(e.detail.on);
      updateLeafletTrails();
    });

    window.addEventListener('alertamesh:tabchange', function (e) {
      if (e.detail.tab === 'map' && leafletMap) {
        setTimeout(function () { leafletMap.invalidateSize(); }, 150);
      }
    });
  }

  function setLeafletLayer(layerName) {
    if (!leafletMap) return;
    if (currentTileLayer) {
      leafletMap.removeLayer(currentTileLayer);
    }

    var tileUrl = '';
    var className = '';

    if (layerName === 'sat') {
      tileUrl = '/api/tiles/sat/{z}/{x}/{y}.png';
    } else if (layerName === 'streets') {
      tileUrl = '/api/tiles/street/{z}/{x}/{y}.png';
    } else {
      // Táctico Nocturno: Inversión de calles
      tileUrl = '/api/tiles/street/{z}/{x}/{y}.png';
      className = 'leaflet-tile-tactical';
    }

    currentTileLayer = L.tileLayer(tileUrl, {
      maxZoom: 18,
      minZoom: 3,
      className: className
    }).addTo(leafletMap);
  }

  function updateLeafletMarkers(nodeList) {
    if (!leafletMap) return;

    nodeList.forEach(function (n) {
      if (!n.lat || !n.lon || (n.lat === 0 && n.lon === 0)) return;

      var latlng = [n.lat, n.lon];
      var isSos = n.status === 'sos';
      var isIdle = n.status === 'idle';

      var customIcon = L.divIcon({
        className: 'custom-tactical-pin',
        html: '<div class="mk mk--pin' + (isSos ? ' is-sos' : (isIdle ? ' is-idle' : '')) + '" data-id="' + n.id + '">' +
              '<span class="mk__ring"></span>' +
              '<span class="mk__dot"></span>' +
              '<span class="mk__tag mono">' + (n.call || n.id) + '</span>' +
              '</div>',
        iconSize: [60, 60],
        iconAnchor: [30, 30]
      });

      if (!leafletMarkers[n.id]) {
        var m = L.marker(latlng, { icon: customIcon }).addTo(leafletMap);
        m.on('click', function () {
          flyToNode(n);
        });
        leafletMarkers[n.id] = m;
      } else {
        leafletMarkers[n.id].setLatLng(latlng);
        leafletMarkers[n.id].setIcon(customIcon);
      }
    });
  }

  function flyToNode(n) {
    if (!leafletMap || !n.lat || !n.lon) return;
    leafletMap.flyTo([n.lat, n.lon], 16, { duration: 1.2 });
  }

  function centerMeshOnMap() {
    if (!leafletMap) return;
    var activeMarkers = Object.values(leafletMarkers);
    if (activeMarkers.length > 0) {
      var group = new L.featureGroup(activeMarkers);
      leafletMap.fitBounds(group.getBounds().pad(0.2));
    }
  }

  function updateLeafletTrails() {
    Object.values(leafletPolylines).forEach(function (poly) {
      if (showTrails) {
        poly.addTo(leafletMap);
      } else {
        leafletMap.removeLayer(poly);
      }
    });
  }

  // 2. Conectar WebSocket con el Backend Python / WisBlock LoRa
  var pingInterval = null;

  function updateRadioStatusUI(radioInfo) {
    var stateEl = document.querySelector('.radio-chip__state');
    var dot = document.querySelector('.radio-chip .live-dot');
    if (!stateEl || !dot) return;

    if (radioInfo && radioInfo.is_connected) {
      stateEl.textContent = 'BASE ACTIVA';
      dot.style.background = 'var(--green, #10b981)';
      dot.classList.remove('is-error');
    } else {
      stateEl.textContent = 'RADIO DESCONECTADA';
      dot.style.background = 'var(--red, #ef4444)';
      dot.classList.add('is-error');
    }
  }

  function resyncFullState() {
    fetch('/api/messages?limit=50')
      .then(function (r) { return r.json(); })
      .then(function (msgs) {
        if (!msgs || !msgs.length) return;
        var chatBox = document.getElementById('chat');
        if (chatBox) chatBox.innerHTML = '';
        msgs.forEach(function (m) {
          var mappedMsg = transformBackendMessage(m);
          if (window.AlertaMeshUI && window.AlertaMeshUI.addMessage) {
            window.AlertaMeshUI.addMessage(mappedMsg);
          }
        });
      }).catch(function () {});

    fetch('/api/nodes')
      .then(function (r) { return r.json(); })
      .then(function (all) {
        if (!all) return;
        var mapped = all.map(transformBackendNode);
        if (window.AlertaMeshUI && window.AlertaMeshUI.setNodes) {
          window.AlertaMeshUI.setNodes(mapped);
        }
        updateLeafletMarkers(mapped);
        updateMetricsUI(mapped);
      }).catch(function () {});

    fetch('/api/status')
      .then(function (r) { return r.json(); })
      .then(function (st) {
        if (st && st.radio) updateRadioStatusUI(st.radio);
      }).catch(function () {});
  }

  function connectLiveWS() {
    var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    var wsUrl = proto + '//' + window.location.host + '/ws';
    ws = new WebSocket(wsUrl);

    ws.onopen = function () {
      console.log('[AlertaMesh C2] WebSocket conectado a la base central.');
      clearInterval(pingInterval);
      pingInterval = setInterval(function () {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: 'ping' }));
        }
      }, 15000);

      // Resincronizar estado completo automáticamente (sin requerir F5)
      resyncFullState();
    };

    ws.onclose = function () {
      clearInterval(pingInterval);
      console.warn('[AlertaMesh C2] WebSocket desconectado. Reintentando...');
      var stateEl = document.querySelector('.radio-chip__state');
      if (stateEl) stateEl.textContent = 'RECONECTANDO';
      var dot = document.querySelector('.radio-chip .live-dot');
      if (dot) dot.style.background = 'var(--amber, #f59e0b)';
      setTimeout(connectLiveWS, 3000);
    };

    ws.onmessage = function (e) {
      try {
        var payload = JSON.parse(e.data);
        handleLiveEvent(payload);
      } catch (err) {
        console.error('[AlertaMesh C2] Error en evento WS:', err);
      }
    };
  }

  function handleLiveEvent(evt) {
    if (evt.type === 'init') {
      var data = evt.data;
      if (data.radio) {
        updateRadioStatusUI(data.radio);
      }
      if (data.nodes) {
        var mappedNodes = data.nodes.map(transformBackendNode);
        if (window.AlertaMeshUI && window.AlertaMeshUI.setNodes) {
          window.AlertaMeshUI.setNodes(mappedNodes);
        }
        updateLeafletMarkers(mappedNodes);
        updateMetricsUI(mappedNodes);
      }
      if (data.messages && data.messages.length > 0) {
        var chatBox = document.getElementById('chat');
        if (chatBox) chatBox.innerHTML = '';
        data.messages.forEach(function (m) {
          var mappedMsg = transformBackendMessage(m);
          if (window.AlertaMeshUI && window.AlertaMeshUI.addMessage) {
            window.AlertaMeshUI.addMessage(mappedMsg);
          }
        });
      }
      if (data.alerts && data.alerts.length > 0) {
        var firstAlert = data.alerts[0];
        activeAlertId = firstAlert.id;
        if (window.AlertaMeshUI && window.AlertaMeshUI.showSOS) {
          window.AlertaMeshUI.showSOS(firstAlert.from_id || '!sos', firstAlert.message);
        }
      }
    } else if (evt.type === 'radio_status') {
      if (evt.data) updateRadioStatusUI(evt.data);
    } else if (evt.type === 'node_update') {
      // Actualización en caliente en memoria sin sobrecargar peticiones HTTP
      var mappedNode = transformBackendNode(evt.data);
      if (window.AlertaMeshUI && window.AlertaMeshUI.upsertNode) {
        window.AlertaMeshUI.upsertNode(mappedNode);
      }
      updateLeafletMarkers([mappedNode]);
      if (window.AlertaMeshUI && window.AlertaMeshUI.getNodes) {
        updateMetricsUI(window.AlertaMeshUI.getNodes());
      }
    } else if (evt.type === 'message') {
      var msgObj = transformBackendMessage(evt.data);
      if (window.AlertaMeshUI && window.AlertaMeshUI.addMessage) {
        window.AlertaMeshUI.addMessage(msgObj);
      }
      if (evt.data.is_emergency) {
        activeAlertId = evt.data.id;
        if (window.AlertaMeshUI && window.AlertaMeshUI.showSOS) {
          window.AlertaMeshUI.showSOS(evt.data.from_id || '!sos', evt.data.text);
        }
        if (window.AlertaMeshUI && window.AlertaMeshUI.startSiren) {
          window.AlertaMeshUI.startSiren(4000);
        }
      }
    } else if (evt.type === 'alert_ack') {
      if (window.AlertaMeshUI && window.AlertaMeshUI.hideSOS) {
        window.AlertaMeshUI.hideSOS();
      }
    } else if (evt.type === 'error') {
      if (window.AlertaMeshUI && window.AlertaMeshUI.toast) {
        window.AlertaMeshUI.toast(evt.data && evt.data.message ? evt.data.message : 'Error en transmisión');
      }
    } else if (evt.type === 'pong') {
      // Heartbeat verificado
    }
  }

  function transformBackendNode(bn) {
    var status = 'online';
    if (bn.is_emergency) status = 'sos';
    else if (bn.is_online === false) status = 'idle';

    var snr = bn.snr || 0;
    var sig = 1;
    if (snr > 6) sig = 4;
    else if (snr > 0) sig = 3;
    else if (snr > -6) sig = 2;

    var diff = bn.last_heard ? Math.floor(Date.now() / 1000 - bn.last_heard) : 99999;
    var seen = 'hace ' + diff + ' s';
    if (diff >= 60) seen = 'hace ' + Math.floor(diff / 60) + ' min';

    return {
      id: bn.node_id || ('!' + bn.node_num.toString(16)),
      call: bn.long_name || bn.short_name || bn.node_id,
      name: bn.short_name || bn.long_name || 'Rescatista',
      status: status,
      batt: bn.battery_level !== null && bn.battery_level !== undefined ? bn.battery_level : 0,
      volt: bn.voltage || 0.0,
      sig: sig,
      lat: bn.latitude || 0,
      lon: bn.longitude || 0,
      x: 50, y: 50,
      seen: seen
    };
  }

  function transformBackendMessage(bm) {
    var kind = bm.is_local_send ? 'base' : (bm.is_emergency ? 'sos' : 'rescuer');
    var timeStr = bm.timestamp ? new Date(bm.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return {
      kind: kind,
      from: bm.sender_name || (bm.is_local_send ? 'BASE C2' : (bm.from_id || 'RESCATISTA')),
      to: bm.to_num === 0xFFFFFFFF ? 'BROADCAST' : 'PRIVADO',
      time: timeStr,
      text: bm.text || '',
      status: bm.is_local_send ? 'sent' : undefined
    };
  }

  function updateMetricsUI(nList) {
    var total = nList.length;
    var online = nList.filter(function (n) { return n.status === 'online'; }).length;
    var sos = nList.filter(function (n) { return n.status === 'sos'; }).length;

    var onEl = document.querySelector('[data-metric="online"]');
    var totEl = document.querySelector('[data-metric="total"]');
    var sosEl = document.querySelector('[data-metric="sos"]');

    if (onEl) onEl.textContent = online;
    if (totEl) totEl.textContent = total;
    if (sosEl) sosEl.textContent = sos;

    var fleetCount = document.getElementById('fleet-count');
    if (fleetCount) fleetCount.textContent = online + '/' + total;
  }

  // 3. Interceptar Transmisión de Mensajes LoRa
  function setupCommsTransmit() {
    var form = document.getElementById('composer');
    var input = document.getElementById('radio-input');
    var sel = document.getElementById('radio-target');
    if (!form || !input) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) { input.focus(); return; }
      var targetId = sel ? sel.value : '*';
      var dest = (targetId === '*' ? null : targetId);

      // Limpiar input y reiniciar contador
      input.value = '';
      var counterEl = document.getElementById('char-count');
      if (counterEl) counterEl.textContent = '0/200';

      // Transmitir vía WebSocket
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          action: 'send_message',
          text: text,
          to: dest
        }));
      } else {
        // Fallback REST
        fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text, destination_id: dest })
        }).then(function (res) {
          if (!res.ok) {
            return res.json().then(function (err) {
              if (window.AlertaMeshUI && window.AlertaMeshUI.toast) {
                window.AlertaMeshUI.toast('Error: ' + (err.detail || 'Fallo de transmisión LoRa'));
              }
            });
          }
        }).catch(function () {
          if (window.AlertaMeshUI && window.AlertaMeshUI.toast) {
            window.AlertaMeshUI.toast('Error de red al transmitir');
          }
        });
      }

      // Vibración háptica en móvil
      if (navigator.vibrate) navigator.vibrate(20);
    });
  }

  // Silenciar alerta en el servidor
  document.addEventListener('click', function (e) {
    var silenceBtn = e.target.closest('[data-action="sos-silence"]');
    if (silenceBtn && activeAlertId) {
      fetch('/api/alerts/' + activeAlertId + '/ack', { method: 'POST' });
      activeAlertId = null;
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setupLeaflet();
      connectLiveWS();
      setupCommsTransmit();
    });
  } else {
    setupLeaflet();
    connectLiveWS();
    setupCommsTransmit();
  }
})();
