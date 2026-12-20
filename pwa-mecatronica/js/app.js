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

  /* ----------------------- importador de snapshot ------------------------ */
  /* Somente leitura: nada aqui envia o arquivo para a rede nem grava em
     localStorage. Entende o JSON (exportar_snapshot) e o CSV de amostras que
     kart-telemetry/kart_telemetry/store.py gera, e devolve um resumo. */

  function linhaCsv(texto) {
    var campos = [], atual = "", dentro = false;
    for (var i = 0; i < texto.length; i += 1) {
      var c = texto.charAt(i);
      if (dentro) {
        if (c === '"') {
          if (texto.charAt(i + 1) === '"') { atual += '"'; i += 1; }
          else dentro = false;
        } else atual += c;
      } else if (c === '"') dentro = true;
      else if (c === ",") { campos.push(atual); atual = ""; }
      else atual += c;
    }
    campos.push(atual);
    return campos;
  }

  function analisarCsv(texto) {
    var linhas = texto.split(/\r?\n/).filter(function (l) { return l.trim() !== ""; });
    if (!linhas.length) throw new Error("csv sem linhas");
    var cabecalho = linhaCsv(linhas[0]).map(function (h) { return h.trim().toLowerCase(); });
    var idx = {};
    cabecalho.forEach(function (h, i) { idx[h] = i; });
    ["seq_ms", "rpm", "batt_mv", "flags"].forEach(function (campo) {
      if (!(campo in idx)) throw new Error("csv sem a coluna " + campo);
    });
    var amostras = [], invalidas = 0;
    for (var i = 1; i < linhas.length; i += 1) {
      var cels = linhaCsv(linhas[i]);
      var num = function (campo) { return Number(cels[idx[campo]]); };
      var batt = num("batt_mv"), rpm = num("rpm"), seq = num("seq_ms"), flags = num("flags");
      if (isNaN(batt) || isNaN(rpm) || isNaN(seq) || isNaN(flags)) { invalidas += 1; continue; }
      var temp = ("temp_decidegc" in idx) ? num("temp_decidegc") : NaN;
      var bruto = ("raw_frame" in idx) ? cels[idx.raw_frame] : "";
      if (isNaN(temp)) temp = 0;
      amostras.push({ seq_ms: seq, rpm: rpm, batt_mv: batt, flags: flags,
        temp_decidegc: temp, raw: bruto });
    }
    return { sessao: null, amostras: amostras, linhas_invalidas: invalidas };
  }

  function lerSnapshot(texto, nome) {
    if (typeof texto !== "string" || texto.trim() === "") {
      return { ok: false, erro: "O arquivo esta vazio." };
    }
    var bruto = texto.trim();
    var pareceJson = /\.json$/i.test(nome || "") || bruto.charAt(0) === "{" || bruto.charAt(0) === "[";
    var dados;
    try {
      dados = pareceJson ? JSON.parse(bruto) : analisarCsv(bruto);
    } catch (e) {
      return { ok: false, erro: "Arquivo malformado: " + e.message };
    }
    var amostras = Array.isArray(dados) ? dados : dados.amostras;
    if (!Array.isArray(amostras) || amostras.length === 0) {
      return { ok: false, erro: "Nenhuma amostra encontrada no arquivo." };
    }
    var batts = [], rpms = [], quedas = 0, flagsAcesas = 0, primeiroSeq = null, bons = 0;
    amostras.forEach(function (a) {
      var batt = Number(a.batt_mv), rpm = Number(a.rpm), flags = Number(a.flags);
      if (isNaN(batt) || isNaN(rpm)) return;
      bons += 1;
      batts.push(batt); rpms.push(rpm);
      var queda = batt < 11800 && rpm > 0;
      var luz = !isNaN(flags) && flags !== 0;
      if (queda) quedas += 1;
      if (luz) flagsAcesas += 1;
      if ((queda || luz) && primeiroSeq === null) primeiroSeq = Number(a.seq_ms);
    });
    if (!bons) return { ok: false, erro: "As amostras nao tem os campos numericos do contrato." };
    var sessao = (!Array.isArray(dados) && dados.sessao) ? dados.sessao : null;
    return {
      ok: true,
      tipo: pareceJson ? "json" : "csv",
      resumo: {
        amostras: bons,
        descartadas: (dados.linhas_invalidas || 0) + (amostras.length - bons),
        crc_errors: sessao && typeof sessao.crc_errors === "number" ? sessao.crc_errors : null,
        session_tag: sessao && sessao.session_tag ? sessao.session_tag : null,
        batt_min: Math.min.apply(null, batts), batt_max: Math.max.apply(null, batts),
        rpm_min: Math.min.apply(null, rpms), rpm_max: Math.max.apply(null, rpms),
        quedas_tensao: quedas, flags_acesas: flagsAcesas, anomalia_seq_ms: primeiroSeq
      }
    };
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
    var ultimoSnapshot = null;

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
        dupla.appendChild(cartao);
      });
      raiz.appendChild(dupla);
    }

    function pintaSaida(alvo, resultado) {
      alvo.innerHTML = "";
      if (!resultado || !resultado.ok) {
        var erro = el("p", "feedback feedback-erro snapshot-resumo",
          (resultado && resultado.erro) || "Nao consegui abrir o arquivo.");
        erro.setAttribute("role", "status");
        alvo.appendChild(erro);
        return;
      }
      var r = resultado.resumo;
      var cartao = el("div", "snapshot-resumo");
      function linha(rotulo, valor) {
        var p = el("p", "snapshot-linha");
        p.appendChild(el("strong", null, rotulo));
        p.appendChild(document.createTextNode(" " + valor));
        cartao.appendChild(p);
      }
      linha("Origem:", resultado.tipo.toUpperCase() +
        (r.session_tag ? " · sessao " + r.session_tag : ""));
      linha("Amostras:", r.amostras + (r.descartadas ? " (+" + r.descartadas + " linhas descartadas)" : ""));
      linha("Erros de XOR (crc_errors):", r.crc_errors === null ? "nao informado nesse formato" : String(r.crc_errors));
      linha("Bateria:", r.batt_min + " a " + r.batt_max + " mV");
      linha("RPM:", r.rpm_min + " a " + r.rpm_max);
      var anomalias = r.quedas_tensao + r.flags_acesas;
      if (anomalias > 0) {
        var alerta = el("p", "snapshot-alerta");
        alerta.textContent = "Anomalia: " + r.quedas_tensao +
          " queda(s) de tensao (bateria abaixo de 11800 mV com motor girando), " +
          r.flags_acesas + " amostra(s) com flags acesas" +
          (r.anomalia_seq_ms !== null ? ". Primeira ocorrencia em seq_ms=" + r.anomalia_seq_ms : ".");
        cartao.appendChild(alerta);
      } else {
        var calmo = el("p", "snapshot-ok");
        calmo.textContent = "Sem anomalia aparente: nenhuma queda de tensao e nenhuma flag acesa.";
        cartao.appendChild(calmo);
      }
      var nota = el("p", "snapshot-nota", "Leitura feita so neste aparelho: o arquivo nao foi enviado para lugar nenhum.");
      cartao.appendChild(nota);
      alvo.appendChild(cartao);
    }

    function renderKart() {
      raiz.innerHTML = "";
      raiz.appendChild(el("h2", "cartao-titulo", "Telemetria do kart"));
      raiz.appendChild(el("p", "pergunta",
        "Escolha um arquivo JSON ou CSV exportado pelo modulo kart-telemetry. A leitura acontece aqui dentro: nada sobe para a rede."));
      var input = el("input", "arquivo-snapshot");
      input.type = "file";
      input.id = "kart-arquivo";
      input.accept = ".json,.csv,application/json,text/csv";
      var saida = el("div", "snapshot-saida");
      input.addEventListener("change", function () {
        var arq = input.files && input.files[0];
        if (!arq) return;
        var leitor = new FileReader();
        leitor.onerror = function () {
          ultimoSnapshot = { ok: false, erro: "Nao consegui ler o arquivo." };
          pintaSaida(saida, ultimoSnapshot);
        };
        leitor.onload = function () {
          ultimoSnapshot = lerSnapshot(String(leitor.result || ""), arq.name);
          pintaSaida(saida, ultimoSnapshot);
        };
        leitor.readAsText(arq, "utf-8");
      });
      raiz.appendChild(input);
      raiz.appendChild(saida);
      if (ultimoSnapshot) pintaSaida(saida, ultimoSnapshot);
    }

    function ligarAbas() {
      var abas = document.querySelectorAll("[data-abar]");
      Array.prototype.forEach.call(abas, function (aba) {
        aba.addEventListener("click", function () {
          Array.prototype.forEach.call(abas, function (a) { a.classList.toggle("ativa", a === aba); });
          var qual = aba.getAttribute("data-abar");
          if (qual === "historia") renderHistoria();
          else if (qual === "kart") renderKart();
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
    lerSnapshot: lerSnapshot,
    analisarCsv: analisarCsv
  };
  root.MecatronicaMissao = API;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
