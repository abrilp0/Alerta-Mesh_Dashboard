/* Modo demostración para el sitio público: no hay central ni radio.
   Responde en el navegador las llamadas que app.js haría al servidor.
   Los datos son ficticios y los cambios se pierden al recargar. */
(function () {
  'use strict';

  var CENTRAL = 0x0A000001;
  var data = window.DEMO_STATE;
  var nowTs = function () { return Math.floor(Date.now() / 1000); };
  var shift = nowTs() - data.now;

  /* Mueve las marcas de tiempo para que el ejemplo se vea reciente */
  function move(list, key) { (list || []).forEach(function (x) { if (x[key]) x[key] += shift; }); }
  move(data.nodes, 'last_heard');
  move(data.links, 'last_seen');
  ['created_at', 'updated_at', 'resolved_at'].forEach(function (k) { move(data.incidents, k); });
  data.incidents.forEach(function (i) { move(i.events, 't'); });
  [data.registry, data.notices, data.audit, data.messages].forEach(function (l) { move(l, 'timestamp'); });
  data.channel.forEach(function (c) { c.minute += Math.floor(shift / 60); });
  data.radio = { is_connected: false, port: 'Demostración: sin radio', my_node_num: CENTRAL, my_node_id: '' };

  var LABEL = { nuevo: 'Reabierto', asignado: 'Asignado', camino: 'Marcado en camino', resuelto: 'Resuelto' };
  var COVERAGE = { central: 3, repetidor: 5, punto: 2.5, institucion: 3, otro: 1.5 };

  function log(who, text) {
    data.audit.unshift({ timestamp: nowTs(), who: who, text: text });
    data.audit.length = Math.min(data.audit.length, 15);
    data.backup.pending++;
  }
  function incidentBy(id) { return data.incidents.filter(function (i) { return i.id === +id; })[0]; }

  function post(path, body) {
    var who = body.operator || 'Operador', m;
    if ((m = path.match(/^\/api\/incidents\/(\d+)\/(status|unit|reply)$/))) {
      var inc = incidentBy(m[1]);
      if (!inc) return [404, { detail: 'Aviso no encontrado' }];
      if (m[2] === 'status') {
        inc.status = body.status;
        inc.resolved_at = body.status === 'resuelto' ? nowTs() : null;
        inc.events.push({ t: nowTs(), text: LABEL[body.status] + ' por ' + who });
        log(who, 'cambió ' + inc.code + ' a ' + body.status);
      } else if (m[2] === 'unit') {
        inc.unit = body.unit;
        inc.events.push({ t: nowTs(), text: body.unit ? 'Unidad asignada: ' + body.unit : 'Unidad desasignada' });
        log(who, 'cambió la unidad de ' + inc.code);
      } else {
        inc.events.push({ t: nowTs(), text: 'Respuesta simulada (no se transmitió): “' + body.text + '”' });
        log(who, 'respondió a ' + inc.code + ' (simulado)');
      }
      var done = data.incidents.filter(function (i) { return i.status === 'resuelto' && i.resolved_at; });
      data.resolved_today = done.length;
      data.average_minutes = done.length ? Math.round(done.reduce(function (s, i) { return s + i.resolved_at - i.created_at; }, 0) / done.length / 60) : null;
      return [200, { ok: true }];
    }
    if (path === '/api/notices') {
      data.notices.unshift({ id: Date.now(), dest: body.dest, text: body.text, operator: who, status: 'simulado', timestamp: nowTs() });
      log(who, 'envió un aviso (simulado): “' + body.text + '”');
      return [200, { ok: true }];
    }
    if (path === '/api/messages') {
      data.messages.push({ from_num: CENTRAL, to_num: body.destination_id ? parseInt(body.destination_id.slice(1), 16) : 0xFFFFFFFF,
        sender_name: 'Central', text: body.text, timestamp: nowTs(), is_emergency: 0 });
      return [200, { ok: true }];
    }
    if ((m = path.match(/^\/api\/nodes\/([^/]+)\/config$/))) {
      var num = parseInt(decodeURIComponent(m[1]).replace('!', ''), 16);
      var node = data.nodes.filter(function (n) { return n.node_num === num; })[0];
      if (!node) {
        var id = '!' + ('0000000' + num.toString(16)).slice(-8);
        node = { node_num: num, node_id: id, name: id, is_self: false, online: false, low_battery: false, battery: null, snr: null, hops: null,
          last_heard: null, lat: null, lon: null, point: { people: null, wifi: null, needs: '', solar: '' } };
        data.nodes.push(node);
      }
      node.label = body.label;
      node.name = body.label || node.node_id;
      node.role = body.role;
      node.fixed_lat = body.lat;
      node.fixed_lon = body.lon;
      if (body.lat !== null && body.lon !== null) { node.lat = body.lat; node.lon = body.lon; }
      node.coverage_km = body.coverage_km || COVERAGE[body.role];
      log(who, 'configuró el nodo ' + node.name);
      return [200, { ok: true }];
    }
    return [400, { detail: 'No disponible en la demostración' }];
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (url, options) {
    if (typeof url !== 'string' || url.indexOf('/api/') !== 0) return realFetch(url, options);
    var result;
    if (options && options.method === 'POST') result = post(url, JSON.parse(options.body));
    else if (url === '/api/state') { data.now = nowTs(); result = [200, data]; }
    else result = [200, []];
    return Promise.resolve(new Response(JSON.stringify(result[1]), { status: result[0], headers: { 'Content-Type': 'application/json' } }));
  };

  /* El WebSocket real no existe en el sitio público */
  function FakeSocket() {
    var self = this;
    self.readyState = 1;
    setTimeout(function () { if (self.onopen) self.onopen(); }, 0);
  }
  FakeSocket.OPEN = 1;
  FakeSocket.prototype.send = function () {};
  window.WebSocket = FakeSocket;

  document.addEventListener('DOMContentLoaded', function () {
    var credit = document.createElement('div');
    credit.className = 'demo-credit';
    credit.textContent = 'Mapa © Esri';
    var wrap = document.querySelector('.mapwrap');
    if (wrap) wrap.appendChild(credit);
    document.querySelectorAll('a[href="/api/backup"], a[href="/api/config"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var toast = document.getElementById('toast');
        toast.textContent = 'La descarga de archivos no está disponible en la demostración';
        toast.hidden = false;
        setTimeout(function () { toast.hidden = true; }, 3500);
      });
    });
  });
})();
