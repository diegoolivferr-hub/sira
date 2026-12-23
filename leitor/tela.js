/**
 * Tela do leitor. Lê pela câmera ou por fotos, deixa a pessoa conferir as
 * dúvidas e devolve as respostas ao SIRA que abriu esta página. Se não houver
 * ligação, as respostas saem por "Copiar respostas".
 * As leituras ficam no sessionStorage: somem quando a página é fechada.
 */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function el(tag, atributos) {
    var no = document.createElement(tag), a = atributos || {};
    Object.keys(a).forEach(function (k) {
      if (k === 'texto') no.textContent = a[k];
      else if (k.indexOf('on') === 0) no.addEventListener(k.slice(2), a[k]);
      else if (a[k] === true) no.setAttribute(k, '');
      else if (a[k] !== false && a[k] !== null) no.setAttribute(k, a[k]);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) no.appendChild(arguments[i]);
    return no;
  }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function avisar(texto, tipo) { $('aviso').textContent = texto; $('aviso').className = 'aviso' + (tipo ? ' ' + tipo : ''); }

  /* ---------- leituras guardadas ----------
   * situacao: conferir (há dúvida), pronta (falta o SIRA receber), recebida, recusada */

  var ESCALA_FOTO = 5; // pixels por milímetro na foto guardada
  var leituras = [];
  try { leituras = JSON.parse(sessionStorage.getItem('leituras') || '[]'); } catch (e) { /* começa vazio */ }

  function guardar() {
    try { sessionStorage.setItem('leituras', JSON.stringify(leituras)); }
    catch (e) { // sem espaço: as respostas valem mais que as fotos
      try { sessionStorage.setItem('leituras', JSON.stringify(leituras.map(function (l) { return Object.assign({}, l, { foto: '' }); }))); } catch (e2) { /* só na memória */ }
    }
  }

  function achar(c) { return leituras.find(function (l) { return l.idEstudante === c.idEstudante && l.idAvaliacao === c.idAvaliacao; }); }

  function incluir(c) {
    var l = { idAvaliacao: c.idAvaliacao, idEstudante: c.idEstudante, n: c.n, respostas: c.respostas,
      duvidas: c.duvidas, emBranco: c.emBranco, situacao: c.duvidas.length || c.emBranco ? 'conferir' : 'pronta', motivo: '', foto: fotoDe(c.reta) };
    leituras.unshift(l);
    guardar();
    desenharLista();
    enviarProntas();
    if (navigator.vibrate) navigator.vibrate(60);
    return l;
  }

  function fotoDe(reta) {
    var tela = el('canvas'), img, i;
    tela.width = reta.largura; tela.height = reta.altura;
    var ctx = tela.getContext('2d');
    img = ctx.createImageData(reta.largura, reta.altura);
    for (i = 0; i < reta.cinza.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = reta.cinza[i]; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    var menor = el('canvas');
    menor.width = reta.largura * ESCALA_FOTO / reta.escala; menor.height = reta.altura * ESCALA_FOTO / reta.escala;
    menor.getContext('2d').drawImage(tela, 0, 0, menor.width, menor.height);
    return menor.toDataURL('image/jpeg', 0.6);
  }

  /** Pedaço da foto do cartão, em milímetros. */
  function recorte(l, x, y, largura, altura, rotulo) {
    var tela = el('canvas', { class: 'recorte', role: 'img', 'aria-label': rotulo });
    tela.width = largura * ESCALA_FOTO; tela.height = altura * ESCALA_FOTO;
    if (l.foto) {
      var img = new Image();
      img.onload = function () { tela.getContext('2d').drawImage(img, -x * ESCALA_FOTO, -y * ESCALA_FOTO); };
      img.src = l.foto;
    }
    return tela;
  }

  /* ---------- lista ---------- */

  function desenharLista() {
    var lista = $('lista');
    lista.textContent = '';
    leituras.forEach(function (l, i) {
      var g = CARTAO.geometria(l.n);
      var marcadas = l.respostas.replace(/-/g, '').length;
      var texto = { conferir: l.emBranco ? 'Nenhuma marca: confira' : plural(l.duvidas.length, 'questão para conferir', 'questões para conferir'),
        pronta: ligado ? 'Aguardando o SIRA' : 'Pronto', recebida: 'Recebido pelo SIRA', recusada: 'Não aceito: ' + l.motivo }[l.situacao];
      lista.appendChild(el('li', { 'data-situacao': l.situacao, 'data-estudante': l.idEstudante },
        recorte(l, g.nome.x - 1, g.nome.y - 1, 46, 10.5, 'Nome escrito no cartão ' + (leituras.length - i)),
        el('div', { class: 'estado' }, el('b', { texto: texto }), el('span', { class: 'dica', texto: marcadas + ' de ' + l.n + ' marcadas' })),
        el('button', { type: 'button', class: l.situacao === 'conferir' ? 'botao' : 'botao contorno', texto: l.situacao === 'conferir' ? 'Conferir' : 'Ver',
          'aria-label': (l.situacao === 'conferir' ? 'Conferir' : 'Ver') + ' o cartão ' + (leituras.length - i), onclick: function () { abrirCaixa(l); } })));
    });
    var conferir = leituras.filter(function (l) { return l.situacao === 'conferir'; }).length;
    var recebidas = leituras.filter(function (l) { return l.situacao === 'recebida'; }).length;
    $('lidos-titulo').textContent = leituras.length ? plural(leituras.length, 'cartão lido', 'cartões lidos') : 'Nenhum cartão lido';
    $('proximo').textContent = conferir ? plural(conferir, 'cartão precisa', 'cartões precisam') + ' da sua conferência antes de ir para o SIRA.'
      : recebidas && recebidas === leituras.length ? 'O SIRA recebeu tudo, mas ainda não salvou. Volte à aba dele, confira e clique em "Salvar lançamento". Se a folha estiver sem as respostas, use "Copiar respostas" aqui e "Colar respostas" lá.'
      : leituras.length && !ligado ? 'Use "Copiar respostas" e, no SIRA, "Colar respostas" na folha da turma.' : '';
    $('acoes-lista').hidden = !leituras.length;
    $('copiar').disabled = conferir === leituras.length;
  }

  /* ---------- conferir um cartão ---------- */

  var aberta = null, novas = [], pendentes = [];

  function abrirCaixa(l) {
    aberta = l;
    novas = l.respostas.split('');
    pendentes = l.duvidas.map(function (d) { return d.questao; });
    var g = CARTAO.geometria(l.n), corpo = $('caixa-corpo');
    corpo.textContent = '';
    corpo.appendChild(recorte(l, g.nome.x - 1, g.nome.y - 1, g.nome.largura, 26, 'Nome escrito no cartão'));
    if (l.emBranco) corpo.appendChild(el('p', { class: 'aviso erro', texto: 'O leitor não achou nenhuma marca. Se o estudante entregou em branco, confirme.' }));
    // As dúvidas vêm primeiro
    pendentes.forEach(function (q) { corpo.appendChild(questao(l, g, q, l.duvidas.find(function (d) { return d.questao === q; }).motivo)); });
    for (var q = 0; q < l.n; q++) if (pendentes.indexOf(q) === -1) corpo.appendChild(questao(l, g, q, ''));
    resumir();
    $('caixa').showModal();
    corpo.scrollTop = 0;
  }

  function questao(l, g, q, motivo) {
    var onde = g.questoes[q];
    var grupo = el('div', { class: 'opcoes', role: 'group', 'aria-label': 'Questão ' + (q + 1) });
    (CARTAO.LETRAS + '-').split('').forEach(function (letra) {
      grupo.appendChild(el('button', { type: 'button', texto: letra === '-' ? 'Branco' : letra, 'data-letra': letra,
        'aria-pressed': String(novas[q] === letra && !motivo), onclick: function () {
          novas[q] = letra;
          pendentes = pendentes.filter(function (p) { return p !== q; });
          Array.prototype.forEach.call(grupo.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-letra') === letra)); });
          linha.classList.remove('duvida');
          resumir();
        } }));
    });
    var linha = el('div', { class: motivo ? 'questao duvida' : 'questao', 'data-questao': q + 1 },
      el('p', { class: 'numero' }, el('b', { texto: String(q + 1) }), motivo ? el('span', { texto: motivo }) : null),
      recorte(l, onde.xNumero - 6, onde.y - 3.5, 40, 7, 'Foto da questão ' + (q + 1)), grupo);
    return linha;
  }

  function resumir() {
    $('caixa-resumo').textContent = pendentes.length ? 'Escolha a resposta de ' + plural(pendentes.length, 'questão', 'questões') + ' para confirmar.' : 'Nenhuma dúvida pendente.';
    $('confirmar').disabled = pendentes.length > 0;
  }

  $('confirmar').addEventListener('click', function () {
    var respostas = novas.join('');
    if (aberta.situacao === 'conferir' || aberta.situacao === 'recusada' || respostas !== aberta.respostas) aberta.situacao = 'pronta';
    aberta.respostas = respostas;
    aberta.duvidas = [];
    aberta.emBranco = false;
    $('caixa').close();
    guardar(); desenharLista(); enviarProntas();
  });
  $('descartar').addEventListener('click', function () {
    leituras = leituras.filter(function (l) { return l !== aberta; });
    vistos = {};
    $('caixa').close();
    guardar(); desenharLista();
    avisar('Leitura descartada. Leia o cartão de novo.');
  });
  $('fechar').addEventListener('click', function () { $('caixa').close(); });

  $('apagar').addEventListener('click', function () {
    var faltam = leituras.filter(function (l) { return l.situacao !== 'recebida'; }).length;
    if (!window.confirm('Apagar as leituras deste aparelho?' + (faltam ? ' ' + plural(faltam, 'cartão ainda não foi', 'cartões ainda não foram') + ' para o SIRA.' : ''))) return;
    leituras = []; vistos = {};
    guardar(); desenharLista();
  });

  $('copiar').addEventListener('click', function () {
    var prontas = leituras.filter(function (l) { return l.situacao !== 'conferir'; });
    var texto = prontas.map(function (l) { return CARTAO.codigo(l.idAvaliacao, l.idEstudante, l.n) + ' ' + l.respostas; }).join('\n');
    var certo = function () { avisar(plural(prontas.length, 'cartão copiado', 'cartões copiados') + '. No SIRA, abra a folha da turma, clique em "Colar respostas" e cole.', 'certo'); };
    var antigo = function () { // navegador sem permissão para a área de transferência
      var t = el('textarea'); t.value = texto; document.body.appendChild(t); t.select();
      var ok = document.execCommand('copy'); t.remove();
      if (ok) certo(); else avisar('O navegador não deixou copiar.', 'erro');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(texto).then(certo, antigo); else antigo();
  });

  /* ---------- ligação com o SIRA ---------- */

  var ligado = null; // origem confirmada
  var local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

  function origemDoSira(origem) {
    return /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(origem) || (local && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origem));
  }

  window.addEventListener('message', function (ev) {
    if (!window.opener || ev.source !== window.opener || !origemDoSira(ev.origin) || !ev.data || ev.data.sira !== 1) return;
    var d = ev.data;
    if (d.evento === 'folha') {
      ligado = ev.origin;
      $('ligacao').textContent = String(d.titulo) + ', ' + String(d.turma);
      leituras.forEach(function (l) { if (l.situacao === 'recusada') l.situacao = 'pronta'; }); // outra folha aberta: vale tentar de novo
      desenharLista(); enviarProntas();
    }
    if (d.evento === 'recebida') {
      var l = achar(d);
      if (!l || l.situacao !== 'pronta' || d.situacao === 'espera') return; // em espera, a repetição cuida
      l.situacao = d.situacao === 'ok' ? 'recebida' : 'recusada';
      l.motivo = String(d.motivo || '');
      guardar(); desenharLista();
    }
  });

  function enviarProntas() {
    if (!ligado || !window.opener || window.opener.closed) return;
    leituras.forEach(function (l) {
      if (l.situacao === 'pronta') window.opener.postMessage({ sira: 1, evento: 'leitura', idAvaliacao: l.idAvaliacao, idEstudante: l.idEstudante, n: l.n, respostas: l.respostas }, ligado);
    });
  }
  setInterval(function () {
    if (ligado && (!window.opener || window.opener.closed)) { ligado = null; semLigacao(); desenharLista(); }
    enviarProntas();
  }, 2500);

  function semLigacao() { $('ligacao').textContent = 'Sem ligação com o SIRA'; }
  semLigacao();
  if (window.opener) window.opener.postMessage({ sira: 1, evento: 'pronto' }, '*'); // sem dados: só avisa que abriu

  window.addEventListener('beforeunload', function (ev) {
    if (leituras.some(function (l) { return l.situacao !== 'recebida'; })) ev.preventDefault();
  });

  /* ---------- leitura ---------- */

  var trabalho = new Worker('trabalho.js'), pedidos = {}, numero = 0;
  trabalho.onmessage = function (ev) { var f = pedidos[ev.data.pedido]; delete pedidos[ev.data.pedido]; f(ev.data.cartoes); };

  function lerImagem(fonte, largura, altura, maximo) {
    var k = Math.min(1, maximo / Math.max(largura, altura));
    var tela = lerImagem.tela || (lerImagem.tela = el('canvas'));
    tela.width = Math.round(largura * k); tela.height = Math.round(altura * k);
    var ctx = tela.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(fonte, 0, 0, tela.width, tela.height);
    var d = ctx.getImageData(0, 0, tela.width, tela.height);
    return new Promise(function (ok) {
      pedidos[++numero] = ok;
      trabalho.postMessage({ pedido: numero, rgba: d.data.buffer, largura: d.width, altura: d.height }, [d.data.buffer]);
    });
  }

  $('fotos').addEventListener('click', function () { $('arquivos').click(); });
  $('arquivos').addEventListener('change', function () {
    var arquivos = Array.prototype.slice.call($('arquivos').files), novos = 0, repetidos = 0, ruins = [];
    $('arquivos').value = '';
    if (!arquivos.length) return;
    $('fotos').disabled = true;
    arquivos.reduce(function (antes, arq, i) {
      return antes.then(function () {
        avisar('Lendo a foto ' + (i + 1) + ' de ' + arquivos.length + '…');
        return createImageBitmap(arq).then(function (b) {
          return lerImagem(b, b.width, b.height, 1600).then(function (c) { return c.length ? c : lerImagem(b, b.width, b.height, 2600); }).then(function (c) { b.close(); return c; });
        }).catch(function () { return []; }).then(function (cartoes) {
          if (!cartoes.length) ruins.push(arq.name);
          cartoes.forEach(function (c) { if (achar(c)) repetidos++; else { incluir(c); novos++; } });
        });
      });
    }, Promise.resolve()).then(function () {
      $('fotos').disabled = false;
      avisar((novos ? plural(novos, 'cartão lido', 'cartões lidos') : 'Nenhum cartão novo') + '.' +
        (repetidos ? ' ' + plural(repetidos, 'já estava', 'já estavam') + ' na lista.' : '') +
        (ruins.length ? ' Sem cartão legível em: ' + ruins.join(', ') + '. Fotografe de novo, de perto e com luz, mostrando os quatro quadrados pretos.' : ''), ruins.length ? 'erro' : 'certo');
    });
  });

  /* ---------- câmera ---------- */

  var fluxo = null, vistos = {}; // vistos: últimas leituras de cada cartão, até duas iguais seguidas

  $('camera').addEventListener('click', function () { if (fluxo) fecharCamera(); else abrirCamera(); });

  function abrirCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { avisar('Este navegador não abre a câmera. Use "Escolher fotos".', 'erro'); return; }
    $('camera').disabled = true;
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function (s) {
      fluxo = s;
      $('video').srcObject = s;
      $('visor').hidden = false;
      $('camera').textContent = 'Fechar câmera';
      avisar('Aponte para o cartão inteiro e espere o aviso.');
      return $('video').play();
    }).then(quadro).catch(function (e) {
      fecharCamera();
      avisar(e && e.name === 'NotAllowedError' ? 'A câmera está bloqueada para esta página. Libere nas permissões do navegador ou use "Escolher fotos".'
        : 'Não foi possível abrir a câmera. Use "Escolher fotos".', 'erro');
    }).then(function () { $('camera').disabled = false; });
  }

  function fecharCamera() {
    if (fluxo) fluxo.getTracks().forEach(function (t) { t.stop(); });
    fluxo = null;
    vistos = {};
    $('visor').hidden = true;
    $('camera').textContent = 'Abrir câmera';
  }

  function quadro() {
    var v = $('video');
    if (!fluxo) return;
    if (!v.videoWidth || document.hidden || $('caixa').open) { setTimeout(quadro, 250); return; }
    var L = v.videoWidth, A = v.videoHeight;
    lerImagem(v, L, A, 1600).then(function (cartoes) {
      if (!fluxo) return;
      contornar(cartoes, Math.min(1, 1600 / Math.max(L, A)), L, A);
      cartoes.forEach(considerar);
      setTimeout(quadro, 60);
    });
  }

  /** Duas leituras iguais seguidas valem. Com dúvida, dá mais algumas chances antes de pedir conferência. */
  function considerar(c) {
    if (achar(c)) { avisar('Este cartão já foi lido. Passe ao próximo.', 'certo'); return; }
    var v = vistos[c.idEstudante] || (vistos[c.idEstudante] = { vezes: 0, ultima: '' });
    var assinatura = c.respostas + JSON.stringify(c.duvidas.map(function (d) { return d.questao; }));
    v.vezes++;
    var igual = v.ultima === assinatura;
    v.ultima = assinatura;
    if (!igual || (c.duvidas.length && v.vezes < 5)) { avisar('Segure firme…'); return; }
    delete vistos[c.idEstudante];
    var l = incluir(c);
    avisar(l.situacao === 'conferir' ? 'Cartão lido, com dúvida para conferir depois. Pode passar ao próximo.' : 'Cartão lido. Pode passar ao próximo.', 'certo');
  }

  function contornar(cartoes, k, L, A) {
    var tela = $('contorno'), ctx = tela.getContext('2d');
    tela.width = L; tela.height = A;
    ctx.strokeStyle = '#6fd3bf'; ctx.lineWidth = Math.max(4, L / 160);
    cartoes.forEach(function (c) {
      ctx.beginPath();
      c.cantos.forEach(function (p, i) { if (i) ctx.lineTo(p[0] / k, p[1] / k); else ctx.moveTo(p[0] / k, p[1] / k); });
      ctx.closePath(); ctx.stroke();
    });
  }

  desenharLista();
})();
