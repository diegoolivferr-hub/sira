/* modelo do cartão: início (igual em site/leitor/modelo.js e src/Cartoes.html; os testes conferem) */
/**
 * O que quem imprime e quem lê o cartão precisam saber igual: onde fica cada
 * coisa (em milímetros) e o que vai no QR code. Mudou aqui, mude VERSAO: um
 * cartão impresso antes deixaria de ser lido certo.
 */
var CARTAO = (function () {
  'use strict';
  var VERSAO = 1;
  var MAXIMO = 100;            // questões que cabem numa folha A4
  var LETRAS = 'ABCDE';
  var QR = 29;                 // módulos do QR code (versão 3, correção H)

  /** Quatro tamanhos: 6, 4, 2 ou 1 cartão por folha A4. ate: maior número de questões. */
  var TIPOS = {
    C: { ate: 10, largura: 94, altura: 92, porFolha: 6, linhas: 5, inicioY: 52, passoY: 6.5 },
    P: { ate: 20, largura: 94, altura: 136, porFolha: 4, linhas: 10, inicioY: 55, passoY: 7 },
    M: { ate: 40, largura: 190, altura: 136, porFolha: 2, linhas: 10, inicioY: 55, passoY: 7 },
    G: { ate: MAXIMO, largura: 190, altura: 276, porFolha: 1, linhas: 25, inicioY: 55, passoY: 8 }
  };
  var MARCO = 6;               // lado do quadrado preto de cada canto
  var CENTRO = 6;              // distância do centro do quadrado até a borda
  var RAIO = 2.3;
  var PASSO_X = 6.4;

  function tipoDe(n) { return Object.keys(TIPOS).find(function (t) { return n <= TIPOS[t].ate; }); }

  function geometria(n) {
    var tipo = tipoDe(n);
    var t = TIPOS[tipo];
    var linhas = n <= 5 ? n : n <= 10 ? Math.ceil(n / 2) : t.linhas;
    var colunas = Math.ceil(n / linhas);
    var bloco = 8 + 5 * PASSO_X;
    var vao = Math.max(4, Math.min(14, (t.largura - 24 - colunas * bloco) / Math.max(1, colunas - 1))); // entre as colunas
    var inicio = (t.largura - colunas * bloco - (colunas - 1) * vao) / 2;
    var questoes = [];
    for (var q = 0; q < n; q++) {
      var x = inicio + Math.floor(q / linhas) * (bloco + vao);
      questoes.push({ xNumero: x + 6, x: x + 8 + PASSO_X / 2, y: t.inicioY + (q % linhas) * t.passoY });
    }
    return {
      tipo: tipo, largura: t.largura, altura: t.altura, porFolha: t.porFolha,
      marco: MARCO, marcos: marcos(tipo), raio: RAIO, passoX: PASSO_X, questoes: questoes,
      qr: { x: t.largura - 35, y: 13, lado: 24 },
      nome: { x: 11, y: 11, largura: t.largura - 49, altura: 29 }
    };
  }

  /** Centros dos quadrados, em sentido horário a partir do canto de cima à esquerda. */
  function marcos(tipo) {
    var l = TIPOS[tipo].largura - CENTRO;
    var a = TIPOS[tipo].altura - CENTRO;
    return [[CENTRO, CENTRO], [l, CENTRO], [l, a], [CENTRO, a]];
  }

  /* ---------- texto do QR: só códigos, nada de nome, matrícula ou gabarito ---------- */

  function codigo(idAvaliacao, idEstudante, n) {
    var a = /^AVA-([0-9A-F]{12})$/.exec(idAvaliacao);
    var e = /^EST-([0-9A-F]{12})$/.exec(idEstudante);
    if (!a || !e) throw new Error('Identificador fora do padrão: não dá para gerar o cartão.');
    return 'SIRA' + VERSAO + ':' + a[1] + ':' + e[1] + ':' + ('00' + n).slice(-3);
  }

  function lerCodigo(texto) {
    var m = /^SIRA(\d):([0-9A-F]{12}):([0-9A-F]{12}):(\d{3})$/.exec(texto);
    if (!m || Number(m[1]) !== VERSAO || Number(m[4]) < 1 || Number(m[4]) > MAXIMO) return null;
    return { idAvaliacao: 'AVA-' + m[2], idEstudante: 'EST-' + m[3], n: Number(m[4]) };
  }

  /* ---------- QR code (ISO 18004) de tamanho fixo: 35 caracteres, versão 3, correção H, máscara 0 ---------- */

  var ALFA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  var DADOS = 13, CORRECAO = 22, BLOCOS = 2;

  function vezes(x, y) { // no corpo GF(2^8) do QR
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z;
  }

  function correcao(dados) {
    var div = [], raiz = 1, i, j;
    for (i = 0; i < CORRECAO; i++) div.push(i === CORRECAO - 1 ? 1 : 0);
    for (i = 0; i < CORRECAO; i++) {
      for (j = 0; j < CORRECAO; j++) {
        div[j] = vezes(div[j], raiz);
        if (j + 1 < CORRECAO) div[j] ^= div[j + 1];
      }
      raiz = vezes(raiz, 2);
    }
    var resto = div.map(function () { return 0; });
    dados.forEach(function (b) {
      var fator = b ^ resto.shift();
      resto.push(0);
      for (var k = 0; k < CORRECAO; k++) resto[k] ^= vezes(div[k], fator);
    });
    return resto;
  }

  /** Módulos que não são dados: { fixo[y][x], preto[y][x] }. */
  function moldura() {
    var fixo = [], preto = [], i, x, y;
    for (y = 0; y < QR; y++) { fixo.push([]); preto.push([]); for (x = 0; x < QR; x++) { fixo[y].push(false); preto[y].push(false); } }
    function por(px, py, v) { if (px >= 0 && py >= 0 && px < QR && py < QR) { fixo[py][px] = true; preto[py][px] = !!v; } }
    for (i = 0; i < QR; i++) { por(6, i, i % 2 === 0); por(i, 6, i % 2 === 0); }
    [[3, 3], [QR - 4, 3], [3, QR - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        por(c[0] + dx, c[1] + dy, d !== 2 && d !== 4);
      }
    });
    for (y = -2; y <= 2; y++) for (x = -2; x <= 2; x++) por(22 + x, 22 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    var formato = 2 << 3, resto = formato; // correção H, máscara 0
    for (i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
    var bits = ((formato << 10) | resto) ^ 0x5412;
    function bit(k) { return (bits >>> k) & 1; }
    for (i = 0; i <= 5; i++) por(8, i, bit(i));
    por(8, 7, bit(6)); por(8, 8, bit(7)); por(7, 8, bit(8));
    for (i = 9; i < 15; i++) por(14 - i, 8, bit(i));
    for (i = 0; i < 8; i++) por(QR - 1 - i, 8, bit(i));
    for (i = 8; i < 15; i++) por(8, QR - 15 + i, bit(i));
    por(8, QR - 8, 1);
    return { fixo: fixo, preto: preto };
  }

  /** Posições dos bits de dados, na ordem em que o QR os guarda. */
  function caminho(fixo) {
    var lista = [];
    for (var dir = QR - 1; dir >= 1; dir -= 2) {
      if (dir === 6) dir = 5;
      for (var v = 0; v < QR; v++) for (var j = 0; j < 2; j++) {
        var x = dir - j;
        var y = ((dir + 1) & 2) === 0 ? QR - 1 - v : v;
        if (!fixo[y][x]) lista.push([x, y]);
      }
    }
    return lista;
  }

  /** Matriz [y][x] de verdadeiro (preto) e falso. */
  function qr(texto) {
    var bits = [], i, b;
    function por(valor, tamanho) { for (var k = tamanho - 1; k >= 0; k--) bits.push((valor >>> k) & 1); }
    por(2, 4);
    por(texto.length, 9);
    for (i = 0; i + 1 < texto.length; i += 2) por(ALFA.indexOf(texto[i]) * 45 + ALFA.indexOf(texto[i + 1]), 11);
    if (i < texto.length) por(ALFA.indexOf(texto[i]), 6);
    var total = DADOS * BLOCOS * 8;
    if (bits.length > total) throw new Error('Texto grande demais para o QR code.');
    por(0, Math.min(4, total - bits.length));
    while (bits.length % 8) bits.push(0);
    for (i = 0; bits.length < total; i++) por(i % 2 ? 0x11 : 0xEC, 8);
    var blocos = [];
    for (b = 0; b < BLOCOS; b++) {
      var dados = [];
      for (i = 0; i < DADOS; i++) dados.push(parseInt(bits.slice((b * DADOS + i) * 8, (b * DADOS + i + 1) * 8).join(''), 2));
      blocos.push(dados.concat(correcao(dados)));
    }
    var m = moldura();
    caminho(m.fixo).forEach(function (p, k) {
      var palavra = k >>> 3;
      var valor = palavra < (DADOS + CORRECAO) * BLOCOS
        ? (blocos[palavra % BLOCOS][Math.floor(palavra / BLOCOS)] >>> (7 - (k & 7))) & 1 : 0;
      m.preto[p[1]][p[0]] = !!(valor ^ ((p[0] + p[1]) % 2 === 0 ? 1 : 0));
    });
    return m.preto;
  }

  return {
    VERSAO: VERSAO, MAXIMO: MAXIMO, LETRAS: LETRAS, QR: QR, ALFA: ALFA, DADOS: DADOS, CORRECAO: CORRECAO, BLOCOS: BLOCOS,
    TIPOS: TIPOS, tipoDe: tipoDe, geometria: geometria, marcos: marcos, codigo: codigo, lerCodigo: lerCodigo,
    qr: qr, moldura: moldura, caminho: caminho, vezes: vezes
  };
})();
/* modelo do cartão: fim */
