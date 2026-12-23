/** A leitura roda fora da tela, para a câmera não travar. */
importScripts('modelo.js', 'leitura.js');
onmessage = function (ev) {
  var d = ev.data;
  var cartoes = [];
  try {
    cartoes = LEITURA.ler(LEITURA.cinzaDe(new Uint8ClampedArray(d.rgba), d.largura, d.altura)).map(function (c) {
      return { idAvaliacao: c.idAvaliacao, idEstudante: c.idEstudante, n: c.n, respostas: c.respostas, duvidas: c.duvidas,
        emBranco: c.emBranco, cantos: c.cantos, reta: c.reta };
    });
  } catch (e) { /* imagem impossível de ler: conta como nenhum cartão */ }
  postMessage({ pedido: d.pedido, cartoes: cartoes }, cartoes.map(function (c) { return c.reta.cinza.buffer; }));
};
