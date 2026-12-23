/**
 * Lê cartões-resposta do SIRA numa imagem. Só contas, sem tela nem rede:
 *   LEITURA.ler({ cinza, largura, altura }) -> [cartão, ...]
 * 1. acha os quadrados pretos dos cantos;
 * 2. quatro quadrados viram um cartão só se o QR code lido entre eles for válido;
 * 3. endireita a imagem e mede quanto cada bolinha está preenchida.
 * Na dúvida, avisa: o leitor nunca escolhe uma resposta em silêncio.
 */
var LEITURA = (function () {
  'use strict';
  var PREENCHIDA = 0.22; // escurecimento a mais que uma bolinha vazia do mesmo cartão
  var FRACA = 0.055;     // entre os dois valores, a pessoa confere
  var RISCO = 0.2;       // ou um traço fino, que escurece só alguns pontos
  var LETRA = [0, 0.02, 0, 0.02, -0.01]; // o B e o D impressos escurecem um pouco mais, o E um pouco menos

  function cinzaDe(rgba, largura, altura) {
    var c = new Uint8Array(largura * altura);
    for (var i = 0, j = 0; i < c.length; i++, j += 4) c[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return { cinza: c, largura: largura, altura: altura };
  }

  /* ---------- 1. quadrados pretos ---------- */

  function quadrados(img) {
    var L = img.largura, A = img.altura, c = img.cinza, x, y, i;
    var soma = new Float64Array((L + 1) * (A + 1));
    for (y = 0; y < A; y++) {
      var linha = 0;
      for (x = 0; x < L; x++) { linha += c[y * L + x]; soma[(y + 1) * (L + 1) + x + 1] = soma[y * (L + 1) + x + 1] + linha; }
    }
    var r = Math.max(8, Math.round(Math.max(L, A) / 16));
    var escuro = new Uint8Array(L * A);
    for (y = 0; y < A; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(A, y + r + 1);
      for (x = 0; x < L; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(L, x + r + 1);
        var s = soma[y1 * (L + 1) + x1] - soma[y0 * (L + 1) + x1] - soma[y1 * (L + 1) + x0] + soma[y0 * (L + 1) + x0];
        if (c[y * L + x] * (y1 - y0) * (x1 - x0) < s * 0.72) escuro[y * L + x] = 1;
      }
    }
    var pilha = new Int32Array(L * A);
    var achados = [];
    var maximo = Math.pow(Math.max(L, A) / 6, 2);
    for (i = 0; i < escuro.length; i++) {
      if (escuro[i] !== 1) continue;
      var topo = 0, n = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
      pilha[topo++] = i; escuro[i] = 2;
      while (topo) {
        var p = pilha[--topo], px = p % L, py = (p - px) / L;
        n++; sx += px; sy += py; sxx += px * px; syy += py * py;
        if (px > 0 && escuro[p - 1] === 1) { escuro[p - 1] = 2; pilha[topo++] = p - 1; }
        if (px < L - 1 && escuro[p + 1] === 1) { escuro[p + 1] = 2; pilha[topo++] = p + 1; }
        if (py > 0 && escuro[p - L] === 1) { escuro[p - L] = 2; pilha[topo++] = p - L; }
        if (py < A - 1 && escuro[p + L] === 1) { escuro[p + L] = 2; pilha[topo++] = p + L; }
      }
      if (n < 40 || n > maximo) continue;
      // Espalhamento em torno do centro: 1/6 num quadrado cheio, em qualquer rotação; maior em letras e riscos
      var espalha = (sxx / n - (sx / n) * (sx / n) + syy / n - (sy / n) * (sy / n)) / n;
      if (espalha < 0.15 || espalha > 0.215) continue;
      achados.push({ x: sx / n + 0.5, y: sy / n + 0.5, area: n });
    }
    return achados.sort(function (a, b) { return b.area - a.area; }).slice(0, 36);
  }

  /* ---------- 2. grupos de quatro cantos ---------- */

  /** Matriz que leva os pontos "de" para os pontos "para" (perspectiva). */
  function homografia(de, para) {
    var m = [], i, j, k;
    for (i = 0; i < 4; i++) {
      var x = de[i][0], y = de[i][1], u = para[i][0], v = para[i][1];
      m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (i = 0; i < 8; i++) {
      var melhor = i;
      for (j = i + 1; j < 8; j++) if (Math.abs(m[j][i]) > Math.abs(m[melhor][i])) melhor = j;
      if (Math.abs(m[melhor][i]) < 1e-9) return null;
      var troca = m[i]; m[i] = m[melhor]; m[melhor] = troca;
      for (j = 0; j < 8; j++) {
        if (j === i) continue;
        var f = m[j][i] / m[i][i];
        for (k = i; k < 9; k++) m[j][k] -= f * m[i][k];
      }
    }
    var h = m.map(function (l, n) { return l[8] / l[n]; });
    h.push(1);
    return h;
  }

  function levar(h, x, y) {
    var w = h[6] * x + h[7] * y + 1;
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  }

  /** Quatro pontos em ordem horária, ou null se não formam um quadrilátero convexo. */
  function ordenar(q) {
    var cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
    var o = q.slice().sort(function (a, b) { return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx); });
    for (var i = 0; i < 4; i++) {
      var a = o[i], b = o[(i + 1) % 4], c = o[(i + 2) % 4];
      if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return null;
    }
    return o;
  }

  function lado(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function grupos(cantos) {
    var lista = [], n = cantos.length;
    for (var a = 0; a < n; a++) for (var b = a + 1; b < n; b++) {
      if (cantos[a].area > cantos[b].area * 4) break; // em ordem de tamanho: os próximos são menores ainda
      for (var c = b + 1; c < n; c++) for (var d = c + 1; d < n; d++) {
        if (cantos[a].area > cantos[d].area * 4) break;
        var o = ordenar([cantos[a], cantos[b], cantos[c], cantos[d]]);
        if (!o) continue;
        var l = [lado(o[0], o[1]), lado(o[1], o[2]), lado(o[2], o[3]), lado(o[3], o[0])];
        if (l[0] > l[2] * 1.8 || l[2] > l[0] * 1.8 || l[1] > l[3] * 1.8 || l[3] > l[1] * 1.8) continue;
        var media = (l[0] + l[1] + l[2] + l[3]) / 4;
        var marco = (Math.sqrt(o[0].area) + Math.sqrt(o[1].area) + Math.sqrt(o[2].area) + Math.sqrt(o[3].area)) / 4 / media;
        if (marco < 0.017 || marco > 0.11) continue;
        // lado do quadrado sobre o lado médio: C 0,074; P 0,058; M 0,040; G 0,028
        lista.push({ cantos: o, marco: marco, tipos: (marco > 0.05 ? 'C' : '') + (marco > 0.04 && marco < 0.085 ? 'P' : '') + (marco > 0.027 && marco < 0.058 ? 'M' : '') + (marco < 0.041 ? 'G' : '') });
      }
    }
    return lista;
  }

  /** Tom da imagem num ponto quebrado (média dos 4 vizinhos); fora dela, -1. */
  function tom(img, x, y) {
    x -= 0.5; y -= 0.5;
    var x0 = Math.floor(x), y0 = Math.floor(y), L = img.largura;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= L || y0 + 1 >= img.altura) return -1;
    var fx = x - x0, fy = y - y0, i = y0 * L + x0, c = img.cinza;
    return (c[i] * (1 - fx) + c[i + 1] * fx) * (1 - fy) + (c[i + L] * (1 - fx) + c[i + L + 1] * fx) * fy;
  }

  /* ---------- QR code entre os cantos ---------- */

  var MOLDURA = CARTAO.moldura();
  var CAMINHO = CARTAO.caminho(MOLDURA.fixo);
  var ALVOS = [];
  for (var ay = 0; ay < CARTAO.QR; ay++) for (var ax = 0; ax < CARTAO.QR; ax++) {
    if ((ax < 8 && ay < 8) || (ax > CARTAO.QR - 9 && ay < 8) || (ax < 8 && ay > CARTAO.QR - 9)) ALVOS.push([ax, ay, MOLDURA.preto[ay][ax]]);
  }

  /** Quanto os três quadrados do QR aparecem onde deveriam: 1 = perfeito, 0 = nada. */
  function alvosDoQr(img, h, qr, dx, dy) {
    var passo = qr.lado / CARTAO.QR, sp = 0, sb = 0, np = 0, nb = 0, tons = [], i;
    for (i = 0; i < ALVOS.length; i++) {
      var p = levar(h, qr.x + dx + (ALVOS[i][0] + 0.5) * passo, qr.y + dy + (ALVOS[i][1] + 0.5) * passo);
      var t = tom(img, p[0], p[1]);
      if (t < 0) return 0;
      tons.push(t);
      if (ALVOS[i][2]) { sp += t; np++; } else { sb += t; nb++; }
    }
    var corte = (sp / np + sb / nb) / 2;
    if (sb / nb - sp / np < 15) return 0;
    var certos = 0;
    for (i = 0; i < ALVOS.length; i++) if ((tons[i] < corte) === ALVOS[i][2]) certos++;
    return Math.max(0, certos / ALVOS.length * 2 - 1);
  }

  /** Teste barato, para descartar logo os grupos errados: miolo dos três quadrados escuro, papel em volta claro. */
  function pareceQr(img, h, qr) {
    var passo = qr.lado / CARTAO.QR, claro = 0, escuro = 0;
    var miolos = [[3.5, 3.5], [CARTAO.QR - 3.5, 3.5], [3.5, CARTAO.QR - 3.5]];
    var fora = [[3.5, -3], [CARTAO.QR - 3.5, -3], [-3, CARTAO.QR - 3.5]];
    for (var i = 0; i < 3; i++) {
      var p = levar(h, qr.x + miolos[i][0] * passo, qr.y + miolos[i][1] * passo);
      var f = levar(h, qr.x + fora[i][0] * passo, qr.y + fora[i][1] * passo);
      var a = tom(img, p[0], p[1]), b = tom(img, f[0], f[1]);
      if (a < 0 || b < 0 || a > b * 0.8) return false;
      escuro += a; claro += b;
    }
    return escuro < claro * 0.7;
  }

  function lerQr(img, h, qr) {
    if (!pareceQr(img, h, qr)) return null;
    var melhor = { nota: 0, dx: 0, dy: 0 };
    function procurar(cx, cy, alcance, passo) { // papel curvo desloca o QR: procura o melhor encaixe em volta
      for (var dy = -alcance; dy <= alcance + 0.01; dy += passo) for (var dx = -alcance; dx <= alcance + 0.01; dx += passo) {
        var nota = alvosDoQr(img, h, qr, cx + dx, cy + dy) - Math.hypot(cx + dx, cy + dy) * 0.01;
        if (nota > melhor.nota) melhor = { nota: nota, dx: cx + dx, dy: cy + dy };
      }
    }
    procurar(0, 0, 2, 0.5);
    if (melhor.nota < 0.4) return null;
    procurar(melhor.dx, melhor.dy, 0.4, 0.2);
    if (melhor.nota < 0.6) return null;
    var passo = qr.lado / CARTAO.QR, tons = [], x, y;
    for (y = 0; y < CARTAO.QR; y++) for (x = 0; x < CARTAO.QR; x++) {
      var s = 0;
      for (var k = 0; k < 5; k++) {
        var p = levar(h, qr.x + melhor.dx + (x + [0.5, 0.3, 0.7, 0.3, 0.7][k]) * passo, qr.y + melhor.dy + (y + [0.5, 0.3, 0.3, 0.7, 0.7][k]) * passo);
        s += tom(img, p[0], p[1]);
      }
      tons.push(s / 5);
    }
    // Corte por região: a sombra pode cobrir só uma parte do QR
    return decodificar(function (px, py) {
      var min = 255, max = 0;
      for (var vy = Math.max(0, py - 4); vy <= Math.min(CARTAO.QR - 1, py + 4); vy++) for (var vx = Math.max(0, px - 4); vx <= Math.min(CARTAO.QR - 1, px + 4); vx++) {
        var t = tons[vy * CARTAO.QR + vx];
        if (t < min) min = t;
        if (t > max) max = t;
      }
      return tons[py * CARTAO.QR + px] < (min + max) / 2;
    });
  }

  function decodificar(preto) {
    var total = (CARTAO.DADOS + CARTAO.CORRECAO) * CARTAO.BLOCOS, palavras = [], i;
    for (i = 0; i < total; i++) palavras.push(0);
    for (i = 0; i < total * 8; i++) {
      var x = CAMINHO[i][0], y = CAMINHO[i][1];
      if (preto(x, y) !== ((x + y) % 2 === 0)) palavras[i >>> 3] |= 128 >>> (i & 7);
    }
    var bits = '';
    for (var b = 0; b < CARTAO.BLOCOS; b++) {
      var bloco = palavras.filter(function (_, k) { return k % CARTAO.BLOCOS === b; });
      if (!corrigir(bloco)) return null;
      for (i = 0; i < CARTAO.DADOS; i++) bits += ('0000000' + bloco[i].toString(2)).slice(-8);
    }
    function num(de, n) { return parseInt(bits.substr(de, n), 2); }
    if (num(0, 4) !== 2 || num(4, 9) !== 35) return null;
    var texto = '';
    for (i = 0; i < 17; i++) { var v = num(13 + i * 11, 11); texto += (CARTAO.ALFA[Math.floor(v / 45)] || '?') + CARTAO.ALFA[v % 45]; }
    return CARTAO.lerCodigo(texto + (CARTAO.ALFA[num(13 + 187, 6)] || '?'));
  }

  /* ---------- correção de erros do QR (Reed-Solomon) ---------- */

  var EXP = [], LOG = [];
  for (var e = 0, v = 1; e < 255; e++) { EXP[e] = v; LOG[v] = e; v = CARTAO.vezes(v, 2); }
  function vezes(a, b) { return a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0; }
  function dividir(a, b) { return a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0; }
  function avaliar(pol, x) { var s = 0; for (var i = pol.length - 1; i >= 0; i--) s = vezes(s, x) ^ pol[i]; return s; }

  /** Conserta o bloco no lugar. Falso se há erros demais (até 9 dos 11 possíveis, para não "consertar" errado). */
  function corrigir(bloco) {
    var n = bloco.length, sind = sindromes(bloco), i, j;
    if (!sind.some(Boolean)) return true;
    var loc = [1], antes = [1], grau = 0, m = 1, b = 1; // Berlekamp-Massey
    for (i = 0; i < sind.length; i++) {
      var d = sind[i];
      for (j = 1; j <= grau; j++) d ^= vezes(loc[j] || 0, sind[i - j]);
      if (!d) { m++; continue; }
      var copia = loc.slice(), f = dividir(d, b);
      for (j = 0; j < antes.length; j++) loc[j + m] = (loc[j + m] || 0) ^ vezes(f, antes[j]);
      for (j = 0; j < loc.length; j++) loc[j] = loc[j] || 0;
      if (2 * grau <= i) { grau = i + 1 - grau; antes = copia; b = d; m = 1; } else m++;
    }
    if (grau > 9) return false;
    var omega = [];
    for (i = 0; i < sind.length; i++) { omega[i] = 0; for (j = 0; j <= i; j++) omega[i] ^= vezes(loc[j] || 0, sind[i - j]); }
    var achados = 0;
    for (i = 0; i < n; i++) {
      var inv = EXP[(255 - (n - 1 - i)) % 255];
      if (avaliar(loc, inv)) continue;
      var derivada = 0;
      for (j = 1; j < loc.length; j += 2) derivada ^= vezes(loc[j], EXP[(LOG[inv] * (j - 1)) % 255]);
      if (!derivada) return false;
      bloco[i] ^= vezes(EXP[(n - 1 - i) % 255], dividir(avaliar(omega, inv), derivada));
      achados++;
    }
    return achados === grau && !sindromes(bloco).some(Boolean);
  }

  function sindromes(bloco) {
    var s = [];
    for (var i = 0; i < CARTAO.CORRECAO; i++) s.push(avaliar(bloco.slice().reverse(), EXP[i]));
    return s;
  }

  /* ---------- 3. bolinhas ---------- */

  /** Desenha o cartão visto de frente. escala: pixels por milímetro. */
  function endireitar(img, h, g, escala) {
    var L = Math.round(g.largura * escala), A = Math.round(g.altura * escala), c = new Uint8Array(L * A);
    for (var y = 0; y < A; y++) for (var x = 0; x < L; x++) {
      var p = levar(h, (x + 0.5) / escala, (y + 0.5) / escala);
      var t = tom(img, p[0], p[1]);
      c[y * L + x] = t < 0 ? 255 : t;
    }
    return { cinza: c, largura: L, altura: A, escala: escala };
  }

  var ANEL = [];
  for (var g16 = 0; g16 < 16; g16++) ANEL.push([Math.cos(g16 * Math.PI / 8), Math.sin(g16 * Math.PI / 8)]);
  var MIOLO = [];
  for (var my = -3; my <= 3; my++) for (var mx = -3; mx <= 3; mx++) if (mx * mx + my * my <= 10) MIOLO.push([mx / 3.2 * 0.74, my / 3.2 * 0.74]);

  function medirBolinhas(reta, g) {
    var s = reta.escala;
    function t(x, y) { return tom(reta, x * s, y * s); }
    var linhas = g.questoes.map(function (q) {
      var melhor = { nota: -1e9, dx: 0, dy: 0, giro: 0 };
      function encaixe(dx, dy, giro) { // o contorno impresso é mais escuro que o papel em volta dele
        var soma = 0;
        for (var a = 0; a < 5; a++) for (var i = 0; i < 16; i++) {
          var cx = q.x + a * g.passoX + dx, cy = q.y + dy + (a - 2) * giro;
          soma += t(cx + ANEL[i][0] * 2.95, cy + ANEL[i][1] * 2.95) - t(cx + ANEL[i][0] * g.raio, cy + ANEL[i][1] * g.raio);
        }
        return soma / 80;
      }
      function procurar(cx, cy, giro, alcance, passo) {
        for (var dy = -alcance; dy <= alcance + 0.01; dy += passo) for (var dx = -alcance; dx <= alcance + 0.01; dx += passo) {
          var nota = encaixe(cx + dx, cy + dy, giro) - Math.hypot(cx + dx, cy + dy) * 1.5;
          if (nota > melhor.nota) melhor = { nota: nota, dx: cx + dx, dy: cy + dy, giro: giro };
        }
      }
      procurar(0, 0, 0, 2, 0.4);
      for (var k = 0, cx0 = melhor.dx, cy0 = melhor.dy; k < 5; k++) procurar(cx0, cy0, [0, -0.2, 0.2, -0.4, 0.4][k], 0.4, 0.2); // no papel curvo a linha inclina
      procurar(melhor.dx, melhor.dy, melhor.giro, 0.1, 0.1);
      function altura(a) { return q.y + melhor.dy + (a - 2) * melhor.giro; }
      var tons = [], picos = [], claro = 0, apagada = 1;
      for (var a = 0; a < 5; a++) {
        // Papel em volta de cada bolinha, e não da linha: a sombra da mão pode cobrir só uma parte
        var papel = 0, soma = 0, i;
        for (i = 0; i < 16; i++) papel += t(q.x + a * g.passoX + melhor.dx + ANEL[i][0] * 3.05, altura(a) + ANEL[i][1] * 3.05) / 16;
        papel = Math.max(1, papel);
        var aro = 0;
        for (i = 0; i < 16; i++) aro += t(q.x + a * g.passoX + melhor.dx + ANEL[i][0] * g.raio, altura(a) + ANEL[i][1] * g.raio) / 16;
        apagada = Math.min(apagada, 1 - aro / papel); // reflexo apaga o contorno e a marca juntos
        claro = Math.max(claro, papel);
        var pontos = [];
        for (i = 0; i < MIOLO.length; i++) {
          var v = t(q.x + a * g.passoX + melhor.dx + MIOLO[i][0] * g.raio, altura(a) + MIOLO[i][1] * g.raio);
          soma += v;
          pontos.push(v);
        }
        pontos.sort(function (x, y) { return x - y; });
        picos.push(1 - (pontos[0] + pontos[1] + pontos[2] + pontos[3]) / 4 / papel); // um X fino escurece pouco a média, mas muito alguns pontos
        tons.push(1 - soma / MIOLO.length / papel - LETRA[a]);
      }
      return { tons: tons, picos: picos, contorno: melhor.nota / Math.max(1, claro), apagada: apagada, papel: claro, dx: melhor.dx, dy: melhor.dy };
    });
    // Bolinha vazia deste cartão: a mediana, porque a maioria delas está vazia
    // Contorno bem mais apagado que no resto do cartão: ali o reflexo também pode ter apagado uma marca
    function mediana(campo) {
      var todos = [];
      linhas.forEach(function (l) { todos = todos.concat(l[campo]); });
      todos.sort(function (x, y) { return x - y; });
      return todos[Math.floor(todos.length / 2)];
    }
    var vazia = mediana('tons'), pico = mediana('picos'), nitidez = mediana('apagada'), traco = mediana('contorno');
    return linhas.map(function (l) { return { tons: l.tons.map(function (x) { return x - vazia; }), picos: l.picos.map(function (x) { return x - pico; }), contorno: l.contorno, apagada: l.apagada < Math.max(0.1, nitidez * 0.7) || l.contorno < traco * 0.68, papel: l.papel, dx: l.dx, dy: l.dy }; });
  }

  /** { letra, duvida }: letra '-' em branco; duvida = por que a pessoa precisa conferir. */
  function decidir(linha) {
    if (linha.contorno < 0.03 || linha.apagada || linha.papel < 40) return { letra: '-', duvida: 'não deu para ver esta questão' };
    var marcas = linha.tons.map(function (v, a) { return { v: v, letra: CARTAO.LETRAS[a], existe: v >= FRACA || linha.picos[a] >= RISCO }; })
      .filter(function (m) { return m.existe; }).sort(function (x, y) { return y.v - x.v; });
    if (!marcas.length) return { letra: '-', duvida: '' };
    if (marcas.length > 1) {
      return { letra: '-', duvida: 'marcas em ' + marcas.map(function (m) { return m.letra; }).sort().join(', ').replace(/, (.)$/, ' e $1') };
    }
    return { letra: marcas[0].letra, duvida: marcas[0].v < PREENCHIDA ? 'marca fraca em ' + marcas[0].letra : '' };
  }

  function ler(img) {
    var cartoes = [], usados = [];
    grupos(quadrados(img)).sort(function (a, b) { return b.cantos[0].area - a.cantos[0].area; }).forEach(function (grupo) {
      if (grupo.cantos.some(function (c) { return usados.indexOf(c) !== -1; })) return;
      for (var i = 0; i < 16; i++) {
        var tipo = 'CPMG'[Math.floor(i / 4)];
        if (grupo.tipos.indexOf(tipo) === -1) continue;
        var o = [0, 1, 2, 3].map(function (k) { var c = grupo.cantos[(k + i) % 4]; return [c.x, c.y]; });
        var h = homografia(CARTAO.marcos(tipo), o);
        if (!h) continue;
        var lido = lerQr(img, h, CARTAO.geometria(CARTAO.TIPOS[tipo].ate).qr);
        if (!lido || CARTAO.tipoDe(lido.n) !== tipo) continue;
        usados = usados.concat(grupo.cantos);
        cartoes.push(montar(img, h, lido));
        return;
      }
    });
    return cartoes;
  }

  function montar(img, h, lido) {
    var g = CARTAO.geometria(lido.n);
    var reta = endireitar(img, h, g, g.largura < 100 ? 8 : 6);
    var linhas = medirBolinhas(reta, g);
    var duvidas = [], respostas = '';
    linhas.forEach(function (l, q) {
      var d = decidir(l);
      respostas += d.letra;
      if (d.duvida) duvidas.push({ questao: q, motivo: d.duvida });
    });
    return {
      idAvaliacao: lido.idAvaliacao, idEstudante: lido.idEstudante, n: lido.n, respostas: respostas, duvidas: duvidas,
      emBranco: /^-+$/.test(respostas) && !duvidas.length, reta: reta, linhas: linhas,
      cantos: [[0, 0], [g.largura, 0], [g.largura, g.altura], [0, g.altura]].map(function (p) { return levar(h, p[0], p[1]); })
    };
  }

  return { ler: ler, cinzaDe: cinzaDe, decodificar: decodificar };
})();
