/* Página de descarga: muestra los datos reales del archivo disponible en la central. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };

  $('#theme').addEventListener('click', function () {
    window.setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  $('#qr').addEventListener('error', function () { $('#share').hidden = true; });
  $('#apk').addEventListener('click', function () { $('#started').hidden = false; });

  function unavailable(text) {
    $('#apk-info').textContent = text;
    $('#apk').setAttribute('aria-disabled', 'true');
    $('#apk').removeAttribute('href');
  }

  fetch('/api/app-info')
    .then(function (r) { return r.json(); })
    .then(function (info) {
      $('#zip').hidden = !info.zip;
      if (!info.apk) { unavailable('La app todavía no está cargada en esta central.'); return; }
      var size = (info.apk.size / 1048576).toFixed(1).replace('.', ',');
      $('#apk-info').textContent = 'APK' + (info.version ? ' · versión ' + info.version : '') + ' · ' + size + ' MB';
      $('#sha').textContent = 'Verificación del APK (SHA-256): ' + info.apk.sha256;
      $('#sha').hidden = false;
    })
    .catch(function () { $('#apk-info').textContent = 'No se pudo consultar el archivo.'; });
})();
