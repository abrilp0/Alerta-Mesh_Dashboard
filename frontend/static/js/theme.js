/* Aplica el tema antes de pintar la página. La preferencia queda guardada. */
(function () {
  var saved = null;
  try { saved = localStorage.getItem('alertamesh-theme'); } catch (e) { /* sin almacenamiento */ }
  var fallback = document.documentElement.getAttribute('data-default-theme');
  if (!fallback) {
    fallback = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    if (location.pathname !== '/app') fallback = 'dark';
  }
  document.documentElement.setAttribute('data-theme', saved || fallback);
  window.setTheme = function (name) {
    document.documentElement.setAttribute('data-theme', name);
    try { localStorage.setItem('alertamesh-theme', name); } catch (e) { /* sin almacenamiento */ }
  };
})();
