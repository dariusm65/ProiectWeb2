/* global localStorage, document */
(function () {
  var t = localStorage.getItem('seismo-theme');
  document.documentElement.dataset.theme = t === 'dark' || t === 'light' ? t : 'light';
})();
