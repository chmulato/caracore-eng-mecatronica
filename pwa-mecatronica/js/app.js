/* Tres Dedos: o Vazamento — motor de missao + interface da bancada.
   100% estatico: sem backend e sem telemetria externa. O unico script de terceiro da   pagina e o do espaco de anuncio (js/cc-anuncio.js), e ele so entra quando online.
   O armazenamento local guarda apenas o estado do jogo (nunca segredos). */
(function (root) {
  "use strict";

  var PROGRESSO_KEY = "mecatronica-tres-dedos:progresso-v1";
  var FIM = "fim";
  var SVGNS = "http://www.w3.org/2000/svg";
  /* Pecas do circuito desenhado na bancada — a cena e 100% inline (SVG
     gerado em codigo), entao nao ha arquivo novo nem carga externa. */
  var DESAFIO_PECAS = ["garra", "mangueira", "sensor", "registro"];
  /* A frota que a Alex religa no magazzino, na ordem dos quatro desafios:
     esteira, empilhadeira, transelevador e o proprio AMR 12 do caso. Cada
     mascote e SVG gerado em codigo — zero arquivo, zero carga externa. */
  var FROTA_MAGAZZINO = ["esteira", "empilhadeira", "transelevador", "amr12"];
  var BOT_NOME = {
    esteira: "esteira religada",
    empilhadeira: "empilhadeira religada",
    transelevador: "transelevador religado",
    amr12: "AMR 12 religado"
  };

  /* ------------------------------- estado ------------------------------- */

  function criarProgresso(cenario) {
    return {
      cenario: cenario.id,
      versao: cenario.versao,
      atual: cenario.inicio,
      resolvidos: [],
      escolhas: [],
      completo: false
    };
  }

  function escolher(cenario, progresso, opcaoId) {
    if (progresso.completo) {
      return { ok: false, feedback: "A missao ja fechou o caso. Reinicie para jogar de novo." };
    }
    var bloco = cenario.blocos[progresso.atual];
    var opcao = null;
    for (var i = 0; i < bloco.opciones.length; i += 1) {
      if (bloco.opciones[i].id === opcaoId) { opcao = bloco.opciones[i]; break; }
    }
    if (!opcao) {
      return { ok: false, feedback: "Escolha um bloco de intencao da lista." };
    }
    progresso.escolhas.push({ bloco: progresso.atual, opcao: opcao.id, acertou: Boolean(opcao.correta) });
    if (!opcao.correta) {
      return { ok: false, feedback: opcao.contradicao };
    }
    progresso.resolvidos.push(progresso.atual);
    progresso.atual = opcao.proximo;
    if (opcao.proximo === FIM) progresso.completo = true;
    return { ok: true, feedback: opcao.resultado, proximo: opcao.proximo, completo: progresso.completo };
  }

  /* ------------------------- mapa grafico do caso ------------------------ */
  /* A escada e a rota das respostas corretas. Cada degrau conta ao leitor, sem
     texto escondido: estrela = passou de primeira (destreza), visto = passou
     mas tropecou antes, âmbar = onde ele esta, apagado = o que falta. */

  function passosDoCaso(cenario) {
    var lista = [];
    var id = cenario.inicio;
    var guarda = 0;
    while (id !== FIM && guarda < 24) {
      var bloco = cenario.blocos[id];
      if (!bloco) break;
      lista.push({ id: id, atalho: bloco.atalho || ("passo " + (lista.length + 1)) });
      var certa = null;
      for (var i = 0; i < bloco.opciones.length; i += 1) {
        if (bloco.opciones[i].correta) { certa = bloco.opciones[i]; break; }
      }
      id = certa ? certa.proximo : FIM;
      guarda += 1;
    }
    lista.push({ id: FIM, atalho: (cenario.fim && cenario.fim.atalho) || "Encerrado" });
    return lista;
  }

  function estadoPasso(cenario, progresso, passoId) {
    if (passoId === FIM) return progresso.completo ? "feito" : "travado";
    if (progresso.resolvidos.indexOf(passoId) !== -1) {
      var tropecou = false;
      progresso.escolhas.forEach(function (e) {
        if (e.bloco === passoId && !e.acertou) tropecou = true;
      });
      return tropecou ? "tropeco" : "destreza";
    }
    if (!progresso.completo && progresso.atual === passoId) return "atual";
    return "travado";
  }

  /* Visao linear da jornada: a barra anda so com acertos, e cada tropeco
     deixa um marco na casa do bloco onde aconteceu. */
  function linhaDoProgresso(cenario, progresso) {
    var passos = passosDoCaso(cenario);
    var total = passos.length - 1;
    var feitos = progresso.resolvidos.length;
    var porBloco = {};
    progresso.escolhas.forEach(function (e) {
      if (!e.acertou) porBloco[e.bloco] = (porBloco[e.bloco] || 0) + 1;
    });
    var tropecos = [];
    passos.forEach(function (s, i) {
      if (s.id !== FIM && porBloco[s.id]) tropecos.push({ index: i, atalho: s.atalho, qtd: porBloco[s.id] });
    });
    var tropecoTotal = tropecos.reduce(function (a, t) { return a + t.qtd; }, 0);
    return {
      total: total,
      feitos: feitos,
      pct: total ? Math.round(feitos * 100 / total) : 0,
      tropecos: tropecos,
      tropecoTotal: tropecoTotal
    };
  }

  /* Guia de leitura da aba Historia: o desafio de agora em prosa simples e a
     fila do que as etapas ja atravessadas ensinaram. */
  function guiaDaEtapa(cenario, progresso) {
    var ordem = Object.keys(cenario.blocos);
    var aprendidos = progresso.resolvidos.map(function (id) {
      var feito = cenario.blocos[id] || {};
      var fd = feito.desafio || {};
      return {
        id: id,
        atalho: feito.atalho || id,
        habilidade: fd.habilidade || "",
        selo: fd.selo || "",
        maquina: fd.maquina || "",
        licao: fd.licao || ""
      };
    });
    if (progresso.completo) {
      return { completo: true, numero: ordem.length, total: ordem.length, aprendidos: aprendidos };
    }
    var idx = ordem.indexOf(progresso.atual);
    if (idx < 0) idx = 0;
    var bloco = cenario.blocos[ordem[idx]] || {};
    var d = bloco.desafio || {};
    return {
      completo: false,
      numero: idx + 1,
      total: ordem.length,
      atalho: bloco.atalho || ordem[idx],
      titulo: bloco.titulo || "",
      habilidade: d.habilidade || "",
      guia: d.guia || "",
      licao: d.licao || "",
      aprendidos: aprendidos
    };
  }

  /* --------------------------- integridade ------------------------------ */

  function validarCenario(cenario) {
    var erros = [];
    var camposObrigatorios = ["id", "versao", "titulo", "historia", "inicio", "blocos", "fim", "personagens"];
    camposObrigatorios.forEach(function (campo) {
      if (cenarioTem(cenario, campo) === false) erros.push("falta o campo " + campo);
    });
    if (erros.length) return erros;
    var nomes = cenario.personagens.map(function (p) { return p.id; });
    if (nomes.indexOf("alex") === -1) erros.push("sem o personagem alex");
    if (nomes.indexOf("devia") === -1) erros.push("sem o personagem devia");
    if (nomes.length !== 2) erros.push("a dupla canonica e alex + devia, nem mais nem menos");
    if (!cenario.blocos[cenario.inicio]) erros.push("o inicio aponta para bloco inexistente: " + cenario.inicio);
    Object.keys(cenario.blocos).forEach(function (id) {
      var bloco = cenario.blocos[id];
      ["titulo", "alex", "devia", "pergunta", "opciones"].forEach(function (campo) {
        if (!bloco[campo]) erros.push(id + " sem o campo " + campo);
      });
      var d = bloco.desafio;
      if (!d || !d.habilidade || !d.peca || !d.lei || !d.selo) {
        erros.push(id + " sem desafio visivel (habilidade, peca, lei, selo)");
      } else if (DESAFIO_PECAS.indexOf(d.peca) === -1) {
        erros.push(id + " com peca fora da cena: " + d.peca);
      }
      if (!d || !d.maquina || !d.frase) {
        erros.push(id + " sem premiacao ludica (maquina, frase)");
      } else if (FROTA_MAGAZZINO.indexOf(d.maquina) === -1) {
        erros.push(id + " com maquina fora do magazzino: " + d.maquina);
      }
      if (!d || !d.guia || !d.licao) {
        erros.push(id + " sem guia de leitura (guia, licao)");
      }
      var corretas = bloco.opciones.filter(function (o) { return o.correta; });
      if (corretas.length !== 1) erros.push(id + " precisa de exatamente uma opcao correta");
      bloco.opciones.forEach(function (o) {
        if (!o.id || !o.intencao) erros.push(id + " tem opcao sem id ou intencao");
        if (o.correta) {
          if (!o.resultado) erros.push(id + ":" + o.id + " correta sem resultado");
          var alvo = o.proximo;
          if (alvo !== FIM && !cenario.blocos[alvo]) erros.push(id + ":" + o.id + " aponta para " + alvo + ", que nao existe");
        } else if (!o.contradicao) {
          erros.push(id + ":" + o.id + " errada sem contradicao");
        }
      });
    });
    var alcancaveis = {};
    var fila = [cenario.inicio];
    while (fila.length) {
      var atual = fila.shift();
      if (atual === FIM || alcancaveis[atual]) continue;
      alcancaveis[atual] = true;
      (cenario.blocos[atual] ? cenario.blocos[atual].opciones : []).forEach(function (o) {
        if (o.correta) fila.push(o.proximo);
      });
    }
    Object.keys(cenario.blocos).forEach(function (id) {
      if (!alcancaveis[id]) erros.push(id + " esta orphan: nenhuma rota correta chega ate ele");
    });
    ["alex", "devia", "morais", "selo"].forEach(function (campo) {
      if (!cenario.fim[campo]) erros.push("o fim sem o campo " + campo);
    });
    if (!Array.isArray(cenario.fim.morais) || cenario.fim.morais.length < 1) erros.push("o fim precisa de ao menos uma moral");
    return erros;
  }

  function cenarioTem(obj, campo) {
    return Object.prototype.hasOwnProperty.call(obj, campo) && obj[campo] !== null && obj[campo] !== undefined;
  }

  /* --------------------------- persistencia ----------------------------- */

  function storagePadrao() {
    try { return typeof localStorage !== "undefined" ? localStorage : null; }
    catch (e) { return null; }
  }

  function carregarProgresso(cenario, storage) {
    var sto = storage === undefined ? storagePadrao() : storage;
    try {
      var bruto = sto ? sto.getItem(PROGRESSO_KEY) : null;
      if (!bruto) return criarProgresso(cenario);
      var salvo = JSON.parse(bruto);
      var alvoValido = salvo && (salvo.completo ? true : Boolean(cenario.blocos[salvo.atual]));
      if (!salvo || salvo.cenario !== cenario.id || salvo.versao !== cenario.versao || !alvoValido) {
        return criarProgresso(cenario);
      }
      return salvo;
    } catch (e) {
      return criarProgresso(cenario);
    }
  }

  function salvarProgresso(progresso, storage) {
    var sto = storage === undefined ? storagePadrao() : storage;
    try { if (sto) sto.setItem(PROGRESSO_KEY, JSON.stringify(progresso)); return true; }
    catch (e) { return false; }
  }

  /* ----------------------------- retratos ------------------------------- */
  /* Bustos de dialogo (icons/portraits/, WebP 256px, precacheados). Se o
     retrato nao carregar, o selo de letra volta a aparecer como fallback. */

  var RETRATOS = {
    alex: { foco: "alex-foco", alerta: "alex-alerta", fechado: "alex-fechado" },
    devia: { contrato: "devia-contrato", objecao: "devia-objecao", ok: "devia-ok" }
  };
  var RETRATOS_BLOCO = {
    "cena-sintoma": { alex: "foco", devia: "contrato" },
    "cena-mangueira": { alex: "alerta", devia: "objecao" },
    "cena-sensor": { alex: "alerta", devia: "contrato" },
    "cena-diagnostico": { alex: "foco", devia: "objecao" }
  };
  var RETRATOS_FIM = { alex: "fechado", devia: "ok" };

  function retratoArquivo(personagemId, expressao) {
    var mapa = RETRATOS[personagemId] || {};
    return mapa[expressao] || mapa.foco || mapa.contrato || personagemId + "-foco";
  }

  /* ----------------------------- interface ------------------------------ */

  function boot() {
    var raiz = document.getElementById("app");
    var cenario = null;
    var progresso = null;
    var ultimoFeedback = null;

    function el(nome, classe, texto) {
      var no = document.createElement(nome);
      if (classe) no.className = classe;
      if (texto !== undefined) no.textContent = texto;
      return no;
    }

    function personagem(id) {
      var lista = cenario.personagens.filter(function (p) { return p.id === id; });
      return lista[0] || { id: id, nome: id };
    }

    function fala(personagemId, texto, expressao) {
      var p = personagem(personagemId);
      var cartao = el("article", "fala fala-" + personagemId);
      var caixa = el("div", "retrato-caixa");
      var selo = el("span", "selo", personagemId === "alex" ? "A" : "D");
      selo.hidden = true;
      var img = document.createElement("img");
      img.className = "retrato";
      img.alt = "";
      img.width = 56;
      img.height = 56;
      img.addEventListener("error", function () { img.hidden = true; selo.hidden = false; });
      img.src = "icons/portraits/" + retratoArquivo(personagemId, expressao) + ".webp";
      caixa.appendChild(img);
      caixa.appendChild(selo);
      var corpo = el("div", "fala-corpo");
      corpo.appendChild(el("strong", "fala-nome", p.nome));
      corpo.appendChild(el("p", "fala-texto", texto));
      cartao.appendChild(caixa);
      cartao.appendChild(corpo);
      return cartao;
    }

    function renderMapa() {
      var passos = passosDoCaso(cenario);
      var totalBlocos = passos.length - 1;
      var lp = linhaDoProgresso(cenario, progresso);
      var premiadoId = null;
      var premiacaoFim = false;
      if (ultimoFeedback && ultimoFeedback.ok) {
        premiadoId = progresso.resolvidos[progresso.resolvidos.length - 1] || null;
        if (progresso.completo) premiacaoFim = true;
      }
      var caixa = el("div", "mapa");

      /* Barra linear: anda só com acerto; tropeço vira marco na casa do bloco. */
      var barra = el("div", "linha-progresso");
      var trilho = el("div", "lp-trilho");
      trilho.setAttribute("role", "progressbar");
      trilho.setAttribute("aria-valuenow", String(lp.feitos));
      trilho.setAttribute("aria-valuemin", "0");
      trilho.setAttribute("aria-valuemax", String(lp.total));
      trilho.setAttribute("aria-valuetext", lp.feitos + " de " + lp.total + " gavetas");
      var fill = el("div", "lp-fill");
      fill.style.width = lp.pct + "%";
      trilho.appendChild(fill);
      for (var m = 1; m < lp.total; m += 1) {
        var marco = el("span", "lp-marco");
        marco.style.left = (m * 100 / lp.total) + "%";
        trilho.appendChild(marco);
      }
      lp.tropecos.forEach(function (t) {
        var tk = el("span", "lp-tropeco");
        tk.style.left = (((t.index + 0.5) * 100) / lp.total) + "%";
        tk.title = t.atalho + ": " + (t.qtd === 1 ? "1 tropeço" : t.qtd + " tropeços");
        trilho.appendChild(tk);
      });
      barra.appendChild(trilho);
      var lpTxt = "Progresso: " + lp.feitos + " de " + lp.total + " gavetas";
      if (lp.tropecoTotal) {
        lpTxt += " · " + lp.tropecoTotal + (lp.tropecoTotal === 1 ? " tropeço registrado" : " tropeços registrados");
      }
      barra.appendChild(el("p", "lp-legenda", lpTxt));
      caixa.appendChild(barra);

      var escada = el("div", "mapa-escada");
      escada.setAttribute("role", "group");
      escada.setAttribute("aria-label", "Escada do caso");
      var feitos = 0;
      passos.forEach(function (s, i) {
        var st = estadoPasso(cenario, progresso, s.id);
        var feito = (st === "destreza" || st === "tropeco" || st === "feito");
        if (feito && s.id !== FIM) feitos += 1;
        var acabouAgora = (s.id === FIM) ? premiacaoFim : (s.id === premiadoId);
        var col = el("div", "mapa-passo " + st + (feito ? " feito" : "") + (acabouAgora ? " premiado" : ""));
        var glifo = feito ? (st === "destreza" ? "★" : "✓") : (s.id === FIM ? "⚑" : String(i + 1));
        col.appendChild(el("span", "mapa-no", glifo));
        col.appendChild(el("span", "mapa-rotulo", s.atalho));
        var palavra = st === "destreza" ? "acertou de primeira"
          : st === "tropeco" ? "concluído depois de tropeçar"
          : st === "feito" ? "caso encerrado"
          : st === "atual" ? "você está aqui"
          : "ainda falta";
        col.setAttribute("aria-label", s.atalho + ": " + palavra);
        col.title = s.atalho + " — " + palavra;
        if (st === "atual") col.setAttribute("aria-current", "step");
        escada.appendChild(col);
      });
      caixa.appendChild(escada);

      /* Condecoracao da jogada que acabou de fechar: o mascote da maquina
         religada, o selo com a frase ludica, estrela ou visto conforme o
         tropeço; no caso fechado, a frota desfila sob a coroa. */
      if (premiadoId || premiacaoFim) {
        var strip = el("div", "premiacao" + (premiacaoFim ? " fim" : ""));
        strip.setAttribute("role", "status");
        if (premiacaoFim) {
          var desfile = el("div", "bot-frota");
          FROTA_MAGAZZINO.forEach(function (b) { desfile.appendChild(buildBot(b)); });
          strip.appendChild(desfile);
          strip.appendChild(el("span", "selo-icone", "⚑"));
          strip.appendChild(el("span", null, (cenario.fim.selo || "Caso encerrado") +
            " — magazzino acordado: " + totalBlocos + " de " + totalBlocos + " máquinas religadas."));
        } else {
          var selo = (cenario.blocos[premiadoId] || {}).desafio || {};
          var est = estadoPasso(cenario, progresso, premiadoId);
          if (selo.maquina) strip.appendChild(buildBot(selo.maquina));
          strip.appendChild(el("span", "selo-icone", est === "destreza" ? "★" : "✓"));
          strip.appendChild(el("span", null, (selo.selo || "Gaveta concluída") + " — " +
            (selo.frase || "maquina religada no magazzino.") + " " +
            (est === "destreza" ? "gaveta condecorada de primeira, sem um risco."
                                : "gaveta concluída — o tropeço ficou marcado na barra.")));
        }
        caixa.appendChild(strip);
      }

      var faltam = totalBlocos - feitos;
      var resumo = progresso.completo
        ? "Caso encerrado: " + totalBlocos + " de " + totalBlocos + " máquinas religadas."
        : (faltam === 1
          ? "Falta 1 passo para encerrar o caso."
          : "Faltam " + faltam + " passos para encerrar o caso.");
      caixa.appendChild(el("p", "mapa-resumo", resumo));
      caixa.appendChild(el("p", "mapa-legenda", "★ acertou de primeira · ✓ concluído · âmbar é onde você está · apagado ainda falta"));
      return caixa;
    }

    function svgNo(nome, attrs, texto) {
      var no = document.createElementNS(SVGNS, nome);
      if (attrs) Object.keys(attrs).forEach(function (k) { no.setAttribute(k, attrs[k]); });
      if (texto !== undefined) no.textContent = texto;
      return no;
    }

    var ROTULO_PECA = {
      garra: "a garra",
      mangueira: "a mangueira com a válvula",
      sensor: "o sensor e o mostrador",
      registro: "o caderno de registro"
    };

    /* Circuito pneumático do AMR 12 desenhado em código, sem arquivo nem
       carga externa: garra, mangueira com válvula, sensor com mostrador e o
       caderno da frota. A peça do desafio vem acesa; as outras, apagadas. */
    function buildCena(peca) {
      var svg = svgNo("svg", {
        viewBox: "0 0 300 104",
        "class": "cena",
        role: "img",
        "aria-label": "Circuito da máquina com " + (ROTULO_PECA[peca] || peca) + " em destaque"
      });
      var pecas = {
        garra: {
          halo: [8, 20, 46, 58],
          partes: [
            ["rect", { x: 16, y: 26, width: 30, height: 20, rx: 3 }, null, "enchimento"],
            ["path", { d: "M22 46 V56 M31 46 V58 M40 46 V56" }, null, null],
            ["rect", { x: 14, y: 58, width: 34, height: 16, rx: 2 }, null, "enchimento"]
          ],
          rotulo: "garra"
        },
        mangueira: {
          halo: [44, 12, 66, 46],
          partes: [
            ["path", { d: "M46 36 C 66 36, 70 22, 92 22" }, null, null],
            ["rect", { x: 92, y: 15, width: 14, height: 14, rx: 2 }, null, "enchimento"],
            ["path", { d: "M95 18 L104 26 M104 18 L95 26" }, null, null],
            ["circle", { cx: 66, cy: 46, r: 2.4 }, null, "gota"],
            ["circle", { cx: 76, cy: 53, r: 2 }, null, "gota"]
          ],
          rotulo: "mangueira"
        },
        sensor: {
          halo: [112, 4, 92, 36],
          partes: [
            ["path", { d: "M106 22 H128" }, null, null],
            ["circle", { cx: 134, cy: 22, r: 6 }, null, "enchimento"],
            ["path", { d: "M140 22 H158" }, null, null],
            ["rect", { x: 158, y: 10, width: 38, height: 24, rx: 3 }, null, "enchimento"],
            ["text", { x: 177, y: 25, "text-anchor": "middle", "font-size": 8 }, "6,0 bar", "leitura"]
          ],
          rotulo: "sensor"
        },
        registro: {
          halo: [214, 6, 52, 52],
          partes: [
            ["rect", { x: 222, y: 14, width: 36, height: 42, rx: 3 }, null, "enchimento"],
            ["rect", { x: 233, y: 10, width: 14, height: 7, rx: 2 }, null, null],
            ["path", { d: "M228 26 H252 M228 34 H252 M228 42 H246" }, null, null]
          ],
          rotulo: "registro"
        }
      };
      Object.keys(pecas).forEach(function (nome) {
        var p = pecas[nome];
        var g = svgNo("g", { "class": "pc" + (nome === peca ? " pc-ativa" : ""), "data-peca": nome });
        g.appendChild(svgNo("rect", {
          x: p.halo[0], y: p.halo[1], width: p.halo[2], height: p.halo[3], rx: 8, "class": "halo"
        }));
        p.partes.forEach(function (def) {
          var no = svgNo(def[0], def[1], def[2]);
          if (def[3]) no.setAttribute("class", def[3]);
          g.appendChild(no);
        });
        g.appendChild(svgNo("text", {
          x: p.halo[0] + p.halo[2] / 2, y: 96, "text-anchor": "middle", "font-size": 8, "class": "rot"
        }, p.rotulo));
        svg.appendChild(g);
      });
      return svg;
    }

    /* Mascote da premiacao: a maquina do magazzino que o acerto acabou de
       religar, desenhada em codigo com um olho aceso. Quatro bichos, um por
       gaveta; no caso fechado eles desfilam juntos. */
    function buildBot(id) {
      var svg = svgNo("svg", {
        viewBox: "0 0 64 64",
        "class": "bot",
        "data-bot": id,
        role: "img",
        "aria-label": BOT_NOME[id] || id
      });
      var bichos = {
        esteira: [
          ["path", { d: "M12 44 H52" }, null],
          ["circle", { cx: 17, cy: 49, r: 5 }, null],
          ["circle", { cx: 47, cy: 49, r: 5 }, null],
          ["rect", { x: 24, y: 20, width: 18, height: 16, rx: 3 }, "ench"],
          ["circle", { cx: 33, cy: 28, r: 3 }, "olho"],
          ["path", { d: "M22 44 V40 M42 44 V40" }, null]
        ],
        empilhadeira: [
          ["rect", { x: 8, y: 32, width: 26, height: 14, rx: 3 }, "ench"],
          ["circle", { cx: 19, cy: 39, r: 3 }, "olho"],
          ["path", { d: "M40 14 V46 M40 42 H54 M40 30 V42" }, null],
          ["rect", { x: 44, y: 34, width: 12, height: 8, rx: 2 }, "ench"],
          ["circle", { cx: 14, cy: 50, r: 4 }, null],
          ["circle", { cx: 30, cy: 50, r: 4 }, null]
        ],
        transelevador: [
          ["path", { d: "M14 8 V56 M50 8 V56 M14 8 H50 M14 56 H50" }, null],
          ["rect", { x: 22, y: 24, width: 20, height: 12, rx: 2 }, "ench"],
          ["circle", { cx: 32, cy: 30, r: 3 }, "olho"],
          ["rect", { x: 25, y: 42, width: 14, height: 10, rx: 2 }, "ench"]
        ],
        amr12: [
          ["rect", { x: 14, y: 24, width: 36, height: 24, rx: 8 }, "ench"],
          ["circle", { cx: 32, cy: 36, r: 6 }, "olho"],
          ["path", { d: "M32 24 V16" }, null],
          ["circle", { cx: 32, cy: 13, r: 2.5 }, "olho"],
          ["circle", { cx: 22, cy: 52, r: 5 }, null],
          ["circle", { cx: 42, cy: 52, r: 5 }, null]
        ]
      };
      (bichos[id] || []).forEach(function (def) {
        var no = svgNo(def[0], def[1]);
        if (def[2]) no.setAttribute("class", def[2]);
        svg.appendChild(no);
      });
      return svg;
    }

    function renderDesafio(bloco) {
      var d = bloco.desafio;
      var caixa = el("div", "desafio");
      var cab = el("div", "desafio-cab");
      var total = Object.keys(cenario.blocos).length;
      cab.appendChild(el("span", "desafio-num", "Desafio " + (progresso.resolvidos.length + 1) + " de " + total));
      cab.appendChild(el("span", "chip-hab", d.habilidade));
      caixa.appendChild(cab);
      caixa.appendChild(buildCena(d.peca));
      caixa.appendChild(el("p", "desafio-lei", d.lei));
      return caixa;
    }

    function renderBancada() {
      raiz.innerHTML = "";
      var barra = el("div", "trilha");
      var total = Object.keys(cenario.blocos).length;
      barra.appendChild(el("span", "trilha-ponto", "Gaveta " + (progresso.completo ? total : progresso.resolvidos.length + 1) + " de " + total));
      var reiniciar = el("button", "botao-linha", "Reiniciar o cenario");
      reiniciar.type = "button";
      reiniciar.addEventListener("click", function () {
        progresso = criarProgresso(cenario);
        ultimoFeedback = null;
        salvarProgresso(progresso);
        renderBancada();
      });
      barra.appendChild(reiniciar);
      raiz.appendChild(barra);
      raiz.appendChild(renderMapa());

      if (progresso.completo) {
        raiz.appendChild(el("h2", "cartao-titulo", "Caso encerrado"));
        raiz.appendChild(fala("alex", cenario.fim.alex, RETRATOS_FIM.alex));
        raiz.appendChild(fala("devia", cenario.fim.devia, RETRATOS_FIM.devia));
        var morais = el("ul", "morais");
        cenario.fim.morais.forEach(function (m) { morais.appendChild(el("li", null, m)); });
        raiz.appendChild(morais);
        if (ultimoFeedback) raiz.appendChild(feedbackNo(ultimoFeedback));
        return;
      }

      var bloco = cenario.blocos[progresso.atual];
      var expressoes = RETRATOS_BLOCO[progresso.atual] || {};
      raiz.appendChild(el("h2", "cartao-titulo", bloco.titulo));
      raiz.appendChild(fala("alex", bloco.alex, expressoes.alex || "foco"));
      raiz.appendChild(fala("devia", bloco.devia, expressoes.devia || "contrato"));
      raiz.appendChild(renderDesafio(bloco));
      raiz.appendChild(el("p", "pergunta", bloco.pergunta));
      var gavetas = el("div", "gavetas");
      bloco.opciones.forEach(function (o) {
        var botao = el("button", "gaveta", o.intencao);
        botao.type = "button";
        botao.addEventListener("click", function () {
          var resultado = escolher(cenario, progresso, o.id);
          ultimoFeedback = resultado;
          salvarProgresso(progresso);
          renderBancada();
        });
        gavetas.appendChild(botao);
      });
      raiz.appendChild(gavetas);
      if (ultimoFeedback) raiz.appendChild(feedbackNo(ultimoFeedback));
    }

    function feedbackNo(resultado) {
      var no = el("p", "feedback " + (resultado.ok ? "feedback-ok" : "feedback-erro"), resultado.feedback);
      no.setAttribute("role", "status");
      if (resultado.ok && !resultado.completo) {
        var seguir = el("button", "botao-avancar", "Proxima parada");
        seguir.type = "button";
        seguir.addEventListener("click", function () { ultimoFeedback = null; renderBancada(); });
        no.appendChild(document.createTextNode(" "));
        no.appendChild(seguir);
      }
      return no;
    }

    /* Guia da aba Historia: o desafio de agora explicado em prosa simples e a
       fila do que as etapas passadas ja ensinaram. Fica sempre no topo. */
    function guiaDoFim(total) {
      return "Nenhum desafio aberto: as " + total + " gavetas estão seladas e a frota do magazzino está de pé. " +
        "Quer refazer uma jogada? Reinicie o cenário na bancada.";
    }

    function guiaDaEtapaNo() {
      var g = guiaDaEtapa(cenario, progresso);
      var painel = el("section", "guia");
      painel.setAttribute("aria-label", "Guia do desafio atual");
      painel.appendChild(el("h3", "guia-titulo", g.completo
        ? "Percurso cumprido: o que o caso deixou"
        : "O desafio de agora: " + g.habilidade));
      painel.appendChild(el("p", "guia-etapa", g.completo
        ? "Etapa " + g.total + " de " + g.total + " — caso encerrado"
        : "Etapa " + g.numero + " de " + g.total + " · " + g.atalho + " — " + g.titulo));
      painel.appendChild(el("p", "guia-texto", g.completo ? guiaDoFim(g.total) : g.guia));
      if (!g.completo) painel.appendChild(el("p", "guia-ensina", "O que esta etapa ensina: " + g.licao));
      painel.appendChild(el("p", "aprendido-cab",
        g.aprendidos.length ? "O que você já atravessou" : "O caminho até aqui"));
      if (!g.aprendidos.length) {
        painel.appendChild(el("p", "aprendido-vazio",
          "Nenhuma gaveta selada ainda. A primeira fecha na bancada, registrando o que a máquina faz."));
      } else {
        var lista = el("ul", "aprendido-lista");
        g.aprendidos.forEach(function (a) {
          var item = el("li", "aprendido-item");
          item.appendChild(el("strong", "aprendido-selo", a.selo + " (" + a.habilidade + ")"));
          item.appendChild(el("span", null, " — " + a.licao));
          if (a.maquina) item.appendChild(el("span", "aprendido-maquina", " · " + (BOT_NOME[a.maquina] || a.maquina)));
          lista.appendChild(item);
        });
        painel.appendChild(lista);
      }
      var ir = el("button", "guia-ir", g.completo ? "Rever o caso na bancada" : "Ir para o desafio na bancada");
      ir.type = "button";
      ir.addEventListener("click", function () { trocarAba("bancada"); });
      painel.appendChild(ir);
      return painel;
    }

    function renderHistoria() {
      raiz.innerHTML = "";
      raiz.appendChild(el("h2", "cartao-titulo", cenario.titulo));
      raiz.appendChild(el("p", "historia", cenario.historia));
      raiz.appendChild(guiaDaEtapaNo());
      var dupla = el("div", "dupla");
      cenario.personagens.forEach(function (p) {
        var cartao = el("div", "ficha ficha-" + p.id);
        cartao.appendChild(el("strong", null, p.nome));
        if (p.titulo) cartao.appendChild(el("p", "titulo", p.titulo));
        cartao.appendChild(el("p", null, p.papel));
        if (p.nota) cartao.appendChild(el("p", "nota", p.nota));
        if (p.reino) {
          cartao.appendChild(el("p", "reino-convite", p.reino.convite));
          var link = el("a", "ficha-reino", p.reino.rotulo + " ↗");
          link.href = p.reino.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          cartao.appendChild(link);
        }
        dupla.appendChild(cartao);
      });
      raiz.appendChild(dupla);
    }

    function trocarAba(qual) {
      var abas = document.querySelectorAll("[data-abar]");
      Array.prototype.forEach.call(abas, function (a) {
        a.classList.toggle("ativa", a.getAttribute("data-abar") === qual);
      });
      if (qual === "historia") renderHistoria();
      else renderBancada();
    }

    function ligarAbas() {
      var abas = document.querySelectorAll("[data-abar]");
      Array.prototype.forEach.call(abas, function (aba) {
        aba.addEventListener("click", function () {
          trocarAba(aba.getAttribute("data-abar"));
        });
      });
    }

    fetch("data/cenario-tres-dedos.json")
      .then(function (resposta) {
        if (!resposta.ok) throw new Error("a carga respondeu HTTP " + resposta.status);
        return resposta.json();
      })
      .then(function (dados) {
        cenario = dados;
        progresso = carregarProgresso(cenario);
        ligarAbas();
        renderBancada();
        var status = document.getElementById("status-app");
        if (status) status.textContent = "Progresso salvo neste aparelho. Sem rede, sem contas.";
      })
      .catch(function (erro) {
        raiz.appendChild(el("p", "feedback feedback-erro", "A cena nao abriu: " + erro.message));
      });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(function () { /* offline fica opcional */ });
    }
  }

  var API = {
    PROGRESSO_KEY: PROGRESSO_KEY,
    criarProgresso: criarProgresso,
    escolher: escolher,
    validarCenario: validarCenario,
    carregarProgresso: carregarProgresso,
    salvarProgresso: salvarProgresso,
    passosDoCaso: passosDoCaso,
    estadoPasso: estadoPasso,
    linhaDoProgresso: linhaDoProgresso,
    guiaDaEtapa: guiaDaEtapa,
    FROTA_MAGAZZINO: FROTA_MAGAZZINO,
  };
  root.MecatronicaMissao = API;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
