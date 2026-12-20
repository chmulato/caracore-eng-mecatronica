/* Tres Dedos: o Vazamento — motor de missao + interface da bancada.
   100% estatico: sem backend, sem anuncios, sem telemetria externa.
   O armazenamento local guarda apenas o estado do jogo (nunca segredos). */
(function (root) {
  "use strict";

  var PROGRESSO_KEY = "mecatronica-tres-dedos:progresso-v1";
  var FIM = "fim";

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
    ["alex", "devia", "morais"].forEach(function (campo) {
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
      var caixa = el("div", "mapa");
      var escada = el("div", "mapa-escada");
      escada.setAttribute("role", "group");
      escada.setAttribute("aria-label", "Escada do caso");
      var feitos = 0;
      passos.forEach(function (s, i) {
        var st = estadoPasso(cenario, progresso, s.id);
        var feito = (st === "destreza" || st === "tropeco" || st === "feito");
        if (feito && s.id !== FIM) feitos += 1;
        var col = el("div", "mapa-passo " + st + (feito ? " feito" : ""));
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
      var faltam = totalBlocos - feitos;
      var resumo = progresso.completo
        ? "Caso encerrado: " + totalBlocos + " de " + totalBlocos + " no mural."
        : (faltam === 1
          ? "Falta 1 passo para encerrar o caso."
          : "Faltam " + faltam + " passos para encerrar o caso.");
      caixa.appendChild(el("p", "mapa-resumo", resumo));
      caixa.appendChild(el("p", "mapa-legenda", "★ acertou de primeira · ✓ concluído · âmbar é onde você está · apagado ainda falta"));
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

    function renderHistoria() {
      raiz.innerHTML = "";
      raiz.appendChild(el("h2", "cartao-titulo", cenario.titulo));
      raiz.appendChild(el("p", "historia", cenario.historia));
      var dupla = el("div", "dupla");
      cenario.personagens.forEach(function (p) {
        var cartao = el("div", "ficha ficha-" + p.id);
        cartao.appendChild(el("strong", null, p.nome));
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

    function ligarAbas() {
      var abas = document.querySelectorAll("[data-abar]");
      Array.prototype.forEach.call(abas, function (aba) {
        aba.addEventListener("click", function () {
          Array.prototype.forEach.call(abas, function (a) { a.classList.toggle("ativa", a === aba); });
          var qual = aba.getAttribute("data-abar");
          if (qual === "historia") renderHistoria();
          else renderBancada();
        });
      });
    }

    fetch("data/cenario-tres-dedos.json")
      .then(function (resposta) { return resposta.json(); })
      .then(function (dados) {
        cenario = dados;
        progresso = carregarProgresso(cenario);
        ligarAbas();
        renderBancada();
        var status = document.getElementById("status-app");
        if (status) status.textContent = "Progresso salvo neste aparelho. Sem rede, sem contas, sem anuncios.";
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
  };
  root.MecatronicaMissao = API;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
