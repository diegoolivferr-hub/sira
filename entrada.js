/** Mostra o SIRA quando ele termina de carregar; até lá, fica a tela de abertura. */
(function () {
  'use strict';
  var moldura = document.getElementById('sira');
  function mostrar() {
    moldura.classList.add('pronto');
    document.querySelector('main').inert = true; // o link de baixo não recebe mais o Tab
  }
  // O SIRA avisa quando a tela dele aparece
  window.addEventListener('message', function (ev) {
    var google = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com$/.test(ev.origin);
    var local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    if ((google || local) && ev.data && ev.data.sira === 1 && ev.data.evento === 'aberto') mostrar();
  });
  // Se o aviso não vier, mostra assim mesmo
  moldura.addEventListener('load', function () { setTimeout(mostrar, 8000); });
})();
