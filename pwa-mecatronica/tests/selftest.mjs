/* Auto-teste do MVP 1 "Tres Dedos: o Vazamento".
   Rodar da raiz do repositorio:  node pwa-mecatronica/tests/selftest.mjs
   Cobre os tres contratos do despacho: integridade do JSON, presenca e IDs
   corretos de Alex e Devia, e execucao sem erro do fluxo principal (acerto e erro). */
"use strict";

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const base = path.join(aqui, "..");

let total = 0;
let falhas = 0;

function checar(nome, fn) {
  total += 1;
  try {
    fn();
    console.log("  [ok]    " + nome);
  } catch (erro) {
    falhas += 1;
    console.log("  [falha] " + nome);
    console.log("          " + erro.message);
  }
}

function assert(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

const caminhoCenario = path.join(base, "data", "cenario-tres-dedos.json");
const bruto = readFileSync(caminhoCenario, "utf8");
const cenario = JSON.parse(bruto);

const app = await import(pathToFileURL(path.join(base, "js", "app.js")).href);
const API = globalThis.MecatronicaMissao;
assert(API, "js/app.js nao exportou MecatronicaMissao");
assert(app && typeof app === "object", "import de js/app.js nao devolveu modulo");
["criarProgresso", "escolher", "validarCenario", "carregarProgresso", "salvarProgresso",
 "passosDoCaso", "estadoPasso"]
  .forEach((fn) => assert(typeof API[fn] === "function", "API sem a funcao " + fn));

console.log("Grupo 1 — integridade do roteiro JSON");
checar("o JSON e valido e tem os campos do contrato", () => {
  const erros = API.validarCenario(cenario);
  assert(erros.length === 0, "validarCenario devolveu: " + JSON.stringify(erros));
});
checar("os quatro blocos estao na ordem anunciada", () => {
  const ids = Object.keys(cenario.blocos);
  assert(ids.join(",") === "cena-sintoma,cena-mangueira,cena-sensor,cena-diagnostico",
    "blocos na ordem: " + ids.join(","));
});
checar("toda rota correta leva a um bloco existente ou ao fim", () => {
  Object.keys(cenario.blocos).forEach((id) => {
    cenario.blocos[id].opciones.forEach((o) => {
      if (!o.correta) return;
      assert(o.proximo === "fim" || cenario.blocos[o.proximo],
        id + ":" + o.id + " aponta para " + o.proximo);
    });
  });
});
checar("os arquivos prometidos pelo service worker existem no disco", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  const bloco = sw.match(/var PRECACHE = \[([\s\S]*?)\];/);
  assert(bloco, "sw.js sem lista PRECACHE");
  const entradas = [...bloco[1].matchAll(/"(\.\/[^"]*)"/g)].map((m) => m[1]);
  assert(entradas.length >= 17, "precache com poucas entradas: " + entradas.length);
  entradas.forEach((e) => {
    const arquivo = e.split("?")[0];
    assert(existsSync(path.resolve(base, arquivo)), "precache promete " + e + ", que nao existe");
  });
});
checar("o cache do service worker comeca em v19", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  assert(/var CACHE_VERSION = "v19";/.test(sw), "CACHE_VERSION explicito v19 nao encontrado");
});
checar("a query dos assets casa com a casca", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  const ver = sw.match(/var CACHE_VERSION = "v(\d+)";/)[1];
  const html = readFileSync(path.join(base, "index.html"), "utf8");
  assert(html.includes('href="styles.css?v=' + ver + '"'), "index.html sem styles.css?v=" + ver);
  assert(html.includes('src="js/app.js?v=' + ver + '"'), "index.html sem js/app.js?v=" + ver);
  assert(sw.includes('"./styles.css?v=' + ver + '"'), "precache sem styles.css?v=" + ver);
  assert(sw.includes('"./js/app.js?v=' + ver + '"'), "precache sem js/app.js?v=" + ver);
});

console.log("Grupo 2 — personagens Alex e Devia");
checar("a dupla canonica e exatamente alex + devia", () => {
  const ids = cenario.personagens.map((p) => p.id).sort();
  assert(ids.join(",") === "alex,devia", "ids encontrados: " + ids.join(","));
});
checar("alex e o engenheiro da bancada, nao o alex-client do Reino OIDC", () => {
  const alex = cenario.personagens.find((p) => p.id === "alex");
  assert(alex.id === "alex", "id de alex e " + alex.id);
  assert(alex.id !== "alex-client", "alex nao pode reutilizar o id alex-client");
  assert(alex.nota && alex.nota.includes("alex-client"),
    "a nota de alex deve avisar contra a confusao com alex-client");
});
checar("devia tem a grafia canonica sem acento", () => {
  const devia = cenario.personagens.find((p) => p.id === "devia");
  assert(devia.nome === "Devia", "nome de devia e " + devia.nome);
  assert(!bruto.includes("Devía"), "o roteiro grafou Devia com acento em algum lugar");
  assert(typeof devia.papel === "string" && devia.papel.length > 0, "devia sem papel definido");
  assert(typeof devia.titulo === "string" && devia.titulo.includes("Reino OIDC"),
    "devia sem titulo vinculado ao Reino OIDC");
});
checar("a ficha da Devia nomeia o reino e convida com URL pinada", () => {
  const devia = cenario.personagens.find((p) => p.id === "devia");
  assert(devia.reino, "devia sem campo reino");
  assert(devia.reino.nome === "Reino da Identidade Federada", "nome do reino inesperado: " + devia.reino.nome);
  assert(devia.reino.url === "https://oidc.caracore.com.br/", "URL do reino inesperada: " + devia.reino.url);
  assert(/entidades federadas/.test(devia.reino.convite), "o convite nao nomeia as entidades federadas");
  assert(devia.reino.convite.length > 80 && devia.reino.convite.length < 480,
    "convite fora da faixa de tamanho: " + devia.reino.convite.length + " chars");
});
checar("o app renderiza o convite como link noopener sem pedir nada de fora", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("p.reino"), "renderHistoria nao le o campo reino");
  assert(src.includes('link.rel = "noopener noreferrer"'), "link do reino sem noopener");
  assert(src.includes('link.target = "_blank"'), "link do reino sem _blank");
  assert(!/fetch\(\s*["']https?:/.test(src), "a pagina pede algo a uma origem externa so de abrir");
});
checar("a ficha imprime o titulo canonico do personagem quando ele existe", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes('el("p", "titulo", p.titulo)'), "renderHistoria nao imprime p.titulo");
  const comTitulo = cenario.personagens.filter((p) => typeof p.titulo === "string" && p.titulo);
  assert(comTitulo.length >= 1, "roteiro sem nenhum titulo para provar o ramo");
});
checar("a cena so abre depois de resposta ok do proprio servidor", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("if (!resposta.ok)"), "boot nao confere resposta.ok antes do .json()");
});

console.log("Grupo 3 — fluxo principal de diagnostico (acerto e erro)");
checar("caminho de acertos percorre os quatro blocos e fecha o caso", () => {
  const p = API.criarProgresso(cenario);
  let passo = 0;
  while (!p.completo) {
    passo += 1;
    assert(passo <= 10, "travou no bloco " + p.atual);
    const bloco = cenario.blocos[p.atual];
    const certa = bloco.opciones.find((o) => o.correta);
    const r = API.escolher(cenario, p, certa.id);
    assert(r.ok === true, "escolha correta " + p.atual + ":" + certa.id + " devolveu ok=false");
    assert(r.feedback === certa.resultado, "feedback nao trouxe o resultado de " + certa.id);
  }
  assert(passo === 4, "o caso fechou em " + passo + " passos, esperados 4");
  assert(p.atual === "fim", "terminou em " + p.atual);
  assert(p.resolvidos.length === 4, "resolvidos = " + p.resolvidos.length);
  assert(p.escolhas.every((e) => e.acertou), "alguma escolha do caminho limpo nao foi acerto");
});
checar("escolha errada devolve contradicao e nao move o progresso", () => {
  const p = API.criarProgresso(cenario);
  const errada = cenario.blocos["cena-sintoma"].opciones.find((o) => !o.correta);
  const r = API.escolher(cenario, p, errada.id);
  assert(r.ok === false, "escolha errada devolveu ok=true");
  assert(r.feedback === errada.contradicao, "feedback nao trouxe a contradicao de " + errada.id);
  assert(p.atual === "cena-sintoma", "a escolha errada moveu o progresso para " + p.atual);
  assert(p.resolvidos.length === 0, "a escolha errada poluiu resolvidos");
  assert(p.escolhas.length === 1 && p.escolhas[0].acertou === false,
    "o registro de escolhas nao marcara a falha");
  const certa = cenario.blocos["cena-sintoma"].opciones.find((o) => o.correta);
  const r2 = API.escolher(cenario, p, certa.id);
  assert(r2.ok === true && p.atual === "cena-mangueira", "apos errar, o acerto deveria avancar");
});
checar("escolher id inexistente nao quebra o motor", () => {
  const p = API.criarProgresso(cenario);
  const r = API.escolher(cenario, p, "id-que-nao-existe");
  assert(r.ok === false, "id inexistente devolveu ok=true");
  assert(p.atual === "cena-sintoma", "id inexistente mexeu no progresso");
});
checar("caso fechado recusa novas jogadas ate reiniciar", () => {
  const p = API.criarProgresso(cenario);
  while (!p.completo) {
    API.escolher(cenario, p, cenario.blocos[p.atual].opciones.find((o) => o.correta).id);
  }
  const r = API.escolher(cenario, p, "escutar");
  assert(r.ok === false, "o caso fechado aceitou jogar de novo sem reiniciar");
});
checar("a escada do caso percorre a rota correta e nomeia cada degrau", () => {
  const passos = API.passosDoCaso(cenario);
  assert(passos.length === 5, "escada com " + passos.length + " degraus, esperados 5");
  assert(passos[passos.length - 1].id === "fim", "a escada nao termina no encerramento");
  assert(passos.map((s) => s.atalho).join(",") === "Sintoma,Mangueira,Sensor,Diagnóstico,Encerrado",
    "atalhos inesperados: " + passos.map((s) => s.atalho).join(","));
});
checar("a escada distingue destreza, tropeco, voce-esta-aqui e falta", () => {
  const p = API.criarProgresso(cenario);
  assert(API.estadoPasso(cenario, p, "cena-sintoma") === "atual", "o bloco inicial nao e marcado como atual");
  assert(API.estadoPasso(cenario, p, "cena-mangueira") === "travado", "o segundo bloco nao esta travado");
  assert(API.estadoPasso(cenario, p, "fim") === "travado", "o encerramento abriu antes da hora");
  const errada = cenario.blocos["cena-sintoma"].opciones.find((o) => !o.correta);
  const certa = cenario.blocos["cena-sintoma"].opciones.find((o) => o.correta);
  API.escolher(cenario, p, errada.id);
  API.escolher(cenario, p, certa.id);
  assert(API.estadoPasso(cenario, p, "cena-sintoma") === "tropeco", "tropecar no 1o bloco nao deixou marca");
  assert(API.estadoPasso(cenario, p, "cena-mangueira") === "atual", "o degrau atual nao acompanhou o avanco");
  const certa2 = cenario.blocos["cena-mangueira"].opciones.find((o) => o.correta);
  API.escolher(cenario, p, certa2.id);
  assert(API.estadoPasso(cenario, p, "cena-mangueira") === "destreza", "passagem limpa nao ganhou estrela");
});
checar("o rodape do mapa e desenhado pelo motor com legenda e concordancia", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("renderMapa()"), "renderBancada nao anexa o mapa do caso");
  assert(src.includes("Falta 1 passo") && src.includes("passos para encerrar"),
    "o resumo do mapa nao trata o singular (licao do '1 marco')");
  assert(src.includes('aria-label", s.atalho'), "degrau do mapa sem rotulo acessivel");
  assert(/col\.setAttribute\("aria-current", "step"\)/.test(src), "degrau atual sem aria-current");
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.mapa-passo\.atual \.mapa-no \{[\s\S]*?animation: mapa-pulso/.test(css), "degrau atual sem pulso");
  assert(/@media \(prefers-reduced-motion: reduce\)[\s\S]{0,200}animation: none/.test(css),
    "reduced-motion nao desliga o pulso do mapa");
  const iDest = css.indexOf(".mapa-passo.destreza .mapa-no");
  const iFeito = css.indexOf(".mapa-passo.tropeco .mapa-no");
  assert(iDest > iFeito && iFeito > -1,
    "regra do 'feito' vem depois da estrela e pisa o dourado (ordem no CSS)");
});
checar("persistencia local salva, recupera e descarta progresso estrangeiro", () => {
  const gaveta = {};
  const sto = {
    getItem: (k) => (k in gaveta ? gaveta[k] : null),
    setItem: (k, v) => { gaveta[k] = String(v); }
  };
  const p = API.criarProgresso(cenario);
  API.escolher(cenario, p, "escutar");
  assert(API.salvarProgresso(p, sto) === true, "salvarProgresso falhou");
  const recuperado = API.carregarProgresso(cenario, sto);
  assert(recuperado.atual === "cena-mangueira", "nao recuperou o ponto salvo: " + recuperado.atual);
  gaveta[API.PROGRESSO_KEY] = JSON.stringify({ cenario: "outro", versao: 9, atual: "cena-sensor",
    resolvidos: [], escolhas: [], completo: false });
  assert(API.carregarProgresso(cenario, sto).atual === "cena-sintoma",
    "progresso de outro cenario deveria recomecar");
  gaveta[API.PROGRESSO_KEY] = "{isso nao e json";
  assert(API.carregarProgresso(cenario, sto).atual === "cena-sintoma",
    "lixo no armazenamento deveria recomecar em vez de estourar");
});
checar("nada de segredo: a chave guardada e so o progresso do jogo", () => {
  const chaves = Object.keys(globalThis).filter((k) => /jwt|token|segredo/i.test(k));
  assert(chaves.length === 0, "globals suspeitos: " + chaves.join(","));
  assert(!bruto.toLowerCase().includes("jwt"), "o roteiro menciona jwt");
});

console.log("Grupo 4 — retratos de dialogo (bustos WebP)");
const retratos = ["alex-foco", "alex-alerta", "alex-fechado", "devia-contrato", "devia-objecao", "devia-ok"];
checar("os seis retratos existem, sao WebP reais e cabem no orcamento de peso", () => {
  let totalB = 0;
  retratos.forEach((n) => {
    const p = path.join(base, "icons", "portraits", n + ".webp");
    assert(existsSync(p), "falta " + n + ".webp");
    const buf = readFileSync(p);
    assert(buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP",
      n + ".webp nao e WebP");
    assert(buf.length > 1000 && buf.length < 40960, n + ".webp fora do orcamento: " + buf.length + " B");
    totalB += buf.length;
  });
  assert(totalB < 122880, "conjunto de retratos pesado demais: " + totalB + " B");
});
checar("o precache do service worker lista os seis retratos", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  retratos.forEach((n) => {
    assert(sw.includes('"./icons/portraits/' + n + '.webp"'), "sw.js nao precacheia " + n);
  });
});
checar("o motor mapeia expressao por bloco e mantem fallback textual", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  ["cena-sintoma", "cena-mangueira", "cena-sensor", "cena-diagnostico"].forEach((id) => {
    assert(src.includes('"' + id + '"'), "sem expressoes de retrato para " + id);
  });
  assert(/img\.addEventListener\("error"/.test(src), "retrato sem fallback quando a imagem falha");
  assert(/selo\.hidden = false/.test(src), "selo de letra nao e devolvido no fallback");
});

console.log("Grupo 5 — instalacao no Chrome e camada gotica editorial");
const manifest = JSON.parse(readFileSync(path.join(base, "manifest.webmanifest"), "utf8"));
checar("o manifest e instalavel: id, start_url, scope, standalone e icones no disco", () => {
  assert(manifest.id === "./", "manifest sem id explicito: " + manifest.id);
  assert(manifest.start_url === "./", "start_url inesperada: " + manifest.start_url);
  assert(manifest.scope === "./", "scope inesperada: " + manifest.scope);
  assert(manifest.display === "standalone", "display inesperado: " + manifest.display);
  assert(/^#[0-9a-fA-F]{6}$/.test(manifest.theme_color || ""), "theme_color invalido");
  assert(Array.isArray(manifest.icons) && manifest.icons.length >= 1, "manifest sem icones");
  manifest.icons.forEach((i) => {
    assert(existsSync(path.resolve(base, i.src)), "icone aponta para arquivo ausente: " + i.src);
  });
});
checar("a camada gotica e serifada do sistema e nao puxa nada de fora", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/--serifada:\s*Georgia/.test(css), "sem pilha serifada do sistema");
  assert(!/@font-face/.test(css), "@font-face e dependencia externa");
  assert(!/url\(\s*['"]?https?:/i.test(css), "CSS aponta para URL externa");
  assert(/object-fit:\s*cover/.test(css), "retrato sem object-fit cover");
});
checar("os alvos interativos mantem o piso de 44px no CSS", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  [".aba", ".gaveta", ".botao-linha", ".botao-avancar", ".ficha-reino"].forEach((classe) => {
    const m = css.match(new RegExp("\\" + classe + "\\s*\\{[^}]*\\}"));
    assert(m, "classe " + classe + " sumiu do CSS");
    assert(/min-height:\s*44px/.test(m[0]), classe + " sem piso de 44px");
  });
});

console.log("Grupo 6 — icones multiplataforma, tags Apple e isolamento do service worker");
checar("os quatro PNGs de icone existem com as medidas exatas do despacho", () => {
  const alvos = { "icon-192.png": [192, 192], "icon-512.png": [512, 512],
    "icon-maskable-512.png": [512, 512], "apple-touch-icon.png": [180, 180] };
  Object.keys(alvos).forEach((n) => {
    const buf = readFileSync(path.join(base, "icons", n));
    assert(buf.slice(0, 8).toString("hex") === "89504e470d0a1a0a", n + " nao e PNG");
    assert(buf.readUInt32BE(16) === alvos[n][0] && buf.readUInt32BE(20) === alvos[n][1],
      n + " com medidas erradas: " + buf.readUInt32BE(16) + "x" + buf.readUInt32BE(20));
  });
});
checar("maskable e apple-touch sao opacos (sem canal alfa) e cabem na zona segura", () => {
  ["icon-maskable-512.png", "apple-touch-icon.png"].forEach((n) => {
    const buf = readFileSync(path.join(base, "icons", n));
    assert(buf[25] === 2, n + " nao e PNG RGB opaco (color type " + buf[25] + ")");
  });
});
checar("o manifest lista svg + 192 + 512 + maskable e todo arquivo existe", () => {
  const m = JSON.parse(readFileSync(path.join(base, "manifest.webmanifest"), "utf8"));
  const por = {};
  m.icons.forEach((i) => { por[i.src] = i; });
  assert(por["./icons/icone.svg"], "sem o SVG no manifest");
  assert(por["./icons/icon-192.png"] && por["./icons/icon-512.png"], "faltam os PNGs 192/512");
  const mk = por["./icons/icon-maskable-512.png"];
  assert(mk && /maskable/.test(mk.purpose || ""), "sem icone maskable declarado");
  m.icons.forEach((i) => assert(existsSync(path.resolve(base, i.src)), "icone sem arquivo: " + i.src));
});
checar("o index.html traz as tags Apple e o viewport-fit=cover", () => {
  const html = readFileSync(path.join(base, "index.html"), "utf8");
  assert(/rel="apple-touch-icon"[^>]*href="icons\/apple-touch-icon\.png"/.test(html), "sem apple-touch-icon");
  assert(/name="apple-mobile-web-app-capable" content="yes"/.test(html), "sem apple-mobile-web-app-capable");
  assert(/name="apple-mobile-web-app-title" content="Tres Dedos"/.test(html), "sem apple-mobile-web-app-title");
  assert(/viewport-fit=cover/.test(html), "sem viewport-fit=cover");
});
checar("o service worker so apaga caches da propria cerca e so intercepta o proprio escopo", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  assert(/startsWith\(CACHE_PREFIX\)/.test(sw), "activate nao filtra pelo prefixo da cerca");
  assert(/var CACHE_PREFIX = "mecatronica-tres-dedos-";/.test(sw), "sem a constante de prefixo");
  assert(/self\.registration\.scope/.test(sw), "fetch nao confere o escopo da registracao");
});

console.log("Grupo 7 — desafio visual dentro da gaveta (cena SVG inline)");
const PECAS = ["garra", "mangueira", "sensor", "registro"];
const HABILIDADES = ["Observar", "Relacionar", "Verificar", "Concluir"];
const SELOS = ["Selo da Observação", "Selo da Comparação", "Selo da Prova Direta", "Selo do Registro"];
const MAQUINAS = ["esteira", "empilhadeira", "transelevador", "amr12"];
checar("cada bloco nomeia habilidade, peca, lei, selo e maquina religada, na ordem do metodo", () => {
  Object.keys(cenario.blocos).forEach((id, i) => {
    const d = cenario.blocos[id].desafio;
    assert(d, id + " sem bloco desafio");
    assert(d.habilidade === HABILIDADES[i], id + " com habilidade " + d.habilidade + ", esperada " + HABILIDADES[i]);
    assert(d.peca === PECAS[i], id + " com peca " + d.peca + ", esperada " + PECAS[i]);
    assert(d.selo === SELOS[i], id + " com selo " + d.selo + ", esperada " + SELOS[i]);
    assert(d.maquina === MAQUINAS[i], id + " com maquina " + d.maquina + ", esperada " + MAQUINAS[i]);
    assert(d.frase && d.frase.length >= 30 && d.frase.length <= 90, id + " frase ludica fora da faixa: " + (d.frase || "").length);
    assert(d.lei.length >= 60 && d.lei.length <= 220, id + " lei fora da faixa: " + d.lei.length + " chars");
  });
  assert(cenario.fim.selo === "Selo do Caso Fechado", "fim com coroa inesperada: " + cenario.fim.selo);
  assert(JSON.stringify(API.FROTA_MAGAZZINO) === JSON.stringify(MAQUINAS), "frota exportada fora da ordem");
});
checar("a lei orienta sem nomear a jogada correta (nenhum id de opcao no texto)", () => {
  Object.keys(cenario.blocos).forEach((id) => {
    const d = cenario.blocos[id].desafio;
    cenario.blocos[id].opciones.forEach((o) => {
      assert(!d.lei.includes(o.intencao), id + " lei copia a intencao " + o.id);
    });
  });
});
checar("o motor recusa bloco sem desafio visivel (dente da guarda)", () => {
  const clone = JSON.parse(JSON.stringify(cenario));
  delete clone.blocos["cena-sensor"].desafio;
  const erros = API.validarCenario(clone);
  assert(erros.some((e) => e.includes("cena-sensor") && e.includes("desafio visivel")),
    "validarCenario deixou passar bloco sem desafio: " + JSON.stringify(erros));
  const clone2 = JSON.parse(JSON.stringify(cenario));
  clone2.blocos["cena-sensor"].desafio.peca = "turbina";
  assert(API.validarCenario(clone2).some((e) => e.includes("fora da cena")),
    "peca inventada deveria ser recusada");
  const clone3 = JSON.parse(JSON.stringify(cenario));
  delete clone3.blocos["cena-mangueira"].desafio.selo;
  assert(API.validarCenario(clone3).some((e) => e.includes("cena-mangueira") && e.includes("desafio visivel")),
    "bloco sem selo deveria ser recusado");
  const clone4 = JSON.parse(JSON.stringify(cenario));
  delete clone4.fim.selo;
  assert(API.validarCenario(clone4).some((e) => e.includes("o fim sem o campo selo")),
    "fim sem coroa deveria ser recusado");
  const clone5 = JSON.parse(JSON.stringify(cenario));
  delete clone5.blocos["cena-sintoma"].desafio.maquina;
  delete clone5.blocos["cena-sintoma"].desafio.frase;
  assert(API.validarCenario(clone5).some((e) => e.includes("cena-sintoma") && e.includes("premiacao ludica")),
    "bloco sem mascote/frase deveria ser recusado: " + JSON.stringify(API.validarCenario(clone5)));
  const clone6 = JSON.parse(JSON.stringify(cenario));
  clone6.blocos["cena-diagnostico"].desafio.maquina = "guindaste";
  assert(API.validarCenario(clone6).some((e) => e.includes("fora do magazzino")),
    "maquina inventada deveria ser recusada");
});
checar("o painel do desafio e montado antes da pergunta e a cena e SVG inline", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("createElementNS"), "cena nao desenhada com createElementNS (SVG inline)");
  const iBancada = src.indexOf("function renderBancada()");
  assert(iBancada > -1, "renderBancada sumiu");
  const iDesafio = src.indexOf("renderDesafio(bloco)", iBancada);
  const iPergunta = src.indexOf('el("p", "pergunta"', iBancada);
  assert(iDesafio > -1 && iPergunta > iDesafio, "o painel do desafio nao vem antes da pergunta");
  assert(src.includes("pc-ativa"), "cena sem classe de peca acesa");
  assert(!src.includes("<image"), "SVG convidando imagem externa");
});
checar("a cena apaga as pecas de fora e o reduced-motion desliga o halo", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.pc \{[\s\S]*?opacity:\s*0\.42/.test(css), "pecas de fora nao ficam apagadas");
  assert(/\.pc-ativa \.halo \{[\s\S]*?animation: desafio-brilho/.test(css), "peca acesa sem halo pulsante");
  assert(/@media \(prefers-reduced-motion: reduce\)[\s\S]{0,140}\.pc-ativa \.halo \{ animation: none/.test(css),
    "reduced-motion nao desliga o halo da cena");
  assert(!/url\(\s*['"]?https?:/i.test(css), "CSS aponta para URL externa");
});

console.log("Grupo 8 — visao linear do progresso + premiacao por etapa");
checar("a linha do progresso anda so com acerto e conta cada tropeco na casa certa", () => {
  assert(typeof API.linhaDoProgresso === "function", "linhaDoProgresso nao exportada");
  const p0 = API.criarProgresso(cenario);
  const l0 = API.linhaDoProgresso(cenario, p0);
  assert(l0.total === 4 && l0.feitos === 0 && l0.pct === 0 && l0.tropecoTotal === 0,
    "jornada recem-aberta: " + JSON.stringify(l0));
  const errada = cenario.blocos["cena-sintoma"].opciones.find((o) => !o.correta);
  const certa = cenario.blocos["cena-sintoma"].opciones.find((o) => o.correta);
  API.escolher(cenario, p0, errada.id);
  API.escolher(cenario, p0, errada.id === "desligar" ? "reset-adiantado" : "desligar");
  API.escolher(cenario, p0, certa.id);
  const l1 = API.linhaDoProgresso(cenario, p0);
  assert(l1.feitos === 1 && l1.pct === 25, "barra nao andou 1 de 4: " + JSON.stringify(l1));
  assert(l1.tropecoTotal === 2 && l1.tropecos.length === 1 && l1.tropecos[0].qtd === 2 &&
    l1.tropecos[0].index === 0 && l1.tropecos[0].atalho === "Sintoma",
    "tropecos nao concentrados na casa 1: " + JSON.stringify(l1.tropecos));
  while (!p0.completo) {
    API.escolher(cenario, p0, cenario.blocos[p0.atual].opciones.find((o) => o.correta).id);
  }
  const l4 = API.linhaDoProgresso(cenario, p0);
  assert(l4.feitos === 4 && l4.pct === 100 && l4.tropecoTotal === 2,
    "caso fechado sem barra cheia: " + JSON.stringify(l4));
});
checar("caminho limpo fecha a barra sem nenhum marco de tropeco", () => {
  const p = API.criarProgresso(cenario);
  while (!p.completo) {
    API.escolher(cenario, p, cenario.blocos[p.atual].opciones.find((o) => o.correta).id);
  }
  const l = API.linhaDoProgresso(cenario, p);
  assert(l.pct === 100 && l.tropecos.length === 0, "caminho limpo poluiu a barra: " + JSON.stringify(l));
});
checar("o mapa monta barra linear, marcos de tropeco, pop de degrau e faixa de selo", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  ["linha-progresso", "lp-fill", "lp-tropeco", "progressbar", "premiacao", "selo-icone", "premiado"]
    .forEach((marca) => assert(src.includes(marca), "app.js sem a marca " + marca));
  assert(src.includes('strip.setAttribute("role", "status")'), "faixa de selo sem role=status");
});
checar("a premiacao popa, a barra transiciona e o reduced-motion desliga as duas", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.lp-fill \{[\s\S]*?transition: width 0\.45s ease/.test(css), "barra sem transicao de largura");
  assert(/@keyframes selo-pop/.test(css) && /@keyframes no-pop/.test(css), "faltam os pops da premiacao");
  assert(/\.mapa-passo\.premiado \.mapa-no \{ animation: no-pop/.test(css), "degrau recém-condecorado sem pop");
  assert(/@media \(prefers-reduced-motion: reduce\) \{\s*\.premiacao, \.premiacao \.selo-icone, \.bot, \.mapa-passo\.premiado \.mapa-no \{ animation: none/.test(css),
    "reduced-motion nao desliga selo e pop do degrau");
});

console.log("Grupo 9 — a tela do desafio fecha na largura do celular");
checar("os rotulos da cena tem classe propria para crescer no celular", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes('"class": "rot"'), "rotulos da cena sem a classe rot");
  assert(src.includes('"6,0 bar", "leitura"'), "mostrador do sensor sem a classe leitura");
});
checar("a midia de 460 px alta o rotulo para 10,5 unidades e o mostrador para 9", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/@media \(max-width: 460px\) \{[\s\S]*?\.pc \.rot \{ font-size: 10\.5px; letter-spacing: 0\.02em; \}/.test(css),
    "midia query de 460 px sem alta do rotulo");
  assert(/\.pc \.leitura \{ font-size: 9px; \}/.test(css), "mostrador do sensor sem alta na midia query");
  assert(/\.pc:not\(\.pc-ativa\) \{ opacity: 0\.55; \}/.test(css), "pecas apagadas nao ganham corpo no celular");
  assert(/\.mapa-escada \.mapa-rotulo \{ font-size: 0\.62rem; letter-spacing: 0; padding: 0 2px; \}/.test(css),
    "rotulos da escada sem aperto na midia de 460 px");
});
checar("a faixa de selo entra por translacao e so o glifo escala (sem estouro no pop)", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.premiacao \{[\s\S]*?animation: selo-entra 0\.45s ease;\s*\}/.test(css),
    "faixa ainda escala a propria caixa ou nao usa selo-entra");
  assert(/@keyframes selo-entra \{\s*0% \{ opacity: 0; transform: translateY\(8px\); \}/.test(css),
    "selo-entra sem translacao vertical");
  assert(/\.premiacao \.selo-icone \{ font-size: 1\.3rem; line-height: 1; animation: selo-pop 0\.5s ease; \}/.test(css),
    "glifo do selo sem pop proprio");
});

console.log("Grupo 10 — premiacao ludica com a frota do magazzino");
checar("os quatro mascotes sao desenhados em codigo, com olho aceso e sem arquivo", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("function buildBot"), "buildBot sumiu do app");
  MAQUINAS.forEach((m) => assert(src.includes(m + ":"), "mascote sem partes: " + m));
  assert(src.includes('"data-bot": id'), "mascote sem data-bot");
  assert(src.includes('"class": "bot"'), "mascote sem classe bot");
  assert(!src.includes("<image"), "mascote convidando imagem externa");
  const iStrip = src.indexOf('var strip = el("div", "premiacao"');
  const iBot = src.indexOf("buildBot(selo.maquina)", iStrip);
  const iFrota = src.indexOf('el("div", "bot-frota")', iStrip);
  assert(iBot > -1 && iFrota > iStrip && iFrota < iBot, "faixa comum nao monta mascote; ou fim nao desfila antes");
});
checar("a faixa final troca o mural de selos pelo magazzino acordado", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  assert(src.includes("magazzino acordado"), "faixa final sem o magazzino acordado");
  assert(!src.includes("mural completo"), "faixa final ainda fala em mural de selos");
});
checar("os mascotes popam em escala escalonada e o reduced-motion os desliga", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.bot \{[\s\S]*?animation: bot-pop 0\.5s ease/.test(css), "mascote sem bot-pop");
  assert(/@keyframes bot-pop/.test(css), "faltam os keyframes do pop do mascote");
  [".bot-frota .bot:nth-child(2) { animation-delay: 0.09s; }",
   ".bot-frota .bot:nth-child(3) { animation-delay: 0.18s; }",
   ".bot-frota .bot:nth-child(4) { animation-delay: 0.27s; }"].forEach((p) =>
    assert(css.includes(p), "desfile sem escalonamento: " + p));
  assert(/\.bot \.olho \{ fill: var\(--ouro\)/.test(css), "olho do mascote nao e dourado");
  assert(/@media \(prefers-reduced-motion: reduce\) \{\s*\.premiacao, \.premiacao \.selo-icone, \.bot, \.mapa-passo\.premiado \.mapa-no \{ animation: none/.test(css),
    "reduced-motion nao desliga o pop dos mascotes");
});
checar("no celular a faixa abraa os mascotes sem estourar a borda", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.premiacao \{ flex-wrap: wrap; \}/.test(css), "faixa nao empacota no celular");
  assert(/\.bot \{ width: 44px; height: 44px; \}/.test(css), "mascote nao encolhe no celular");
  assert(/\.bot-frota \.bot \{ width: 38px; height: 38px; \}/.test(css), "desfile nao encolhe no celular");
});

console.log("Grupo 11 — guia de leitura da aba Historia (etapa atual + o que ja se aprendeu)");
const frases = (t) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
checar("cada etapa tem guia em prosa simples e licao de uma linha", () => {
  Object.keys(cenario.blocos).forEach((id) => {
    const d = cenario.blocos[id].desafio;
    assert(d.guia && d.licao, id + " sem guia ou sem licao");
    assert(d.guia.length >= 180 && d.guia.length <= 260, id + " guia fora do orcamento: " + d.guia.length + " chars");
    const f = frases(d.guia);
    assert(f.length <= 3, id + " guia com " + f.length + " frases");
    f.forEach((s) => assert(s.split(/\s+/).length <= 24, id + " frase longa para leitura de leigo: " + s));
    assert(d.licao.length >= 25 && d.licao.length <= 90, id + " licao fora do tamanho: " + d.licao.length);
    assert(frases(d.licao).length === 1, id + " licao nao e de uma frase so");
    cenario.blocos[id].opciones.forEach((o) =>
      assert(!d.guia.includes(o.intencao.slice(0, 20)), id + " guia entrega a jogada: " + o.id));
  });
});
checar("guiaDaEtapa nomeia a etapa de agora e a fila do que ja se atravessou", () => {
  const p = API.criarProgresso(cenario);
  const inicio = API.guiaDaEtapa(cenario, p);
  assert(inicio.numero === 1 && inicio.total === 4 && !inicio.completo, "guia do inicio: " + JSON.stringify(inicio));
  assert(inicio.habilidade === "Observar", "guia do inicio nao e a Observar");
  assert(inicio.guia === cenario.blocos["cena-sintoma"].desafio.guia, "guia do inicio nao e o texto da etapa 1");
  assert(inicio.aprendidos.length === 0, "inicio com aprendizado inventado");
  const ordem = Object.keys(cenario.blocos);
  ordem.slice(0, 2).forEach((id) => {
    API.escolher(cenario, p, cenario.blocos[id].opciones.find((o) => o.correta).id);
  });
  const meio = API.guiaDaEtapa(cenario, p);
  assert(meio.numero === 3 && meio.habilidade === "Verificar", "guia do meio: " + meio.numero + "/" + meio.habilidade);
  assert(meio.aprendidos.length === 2, "fila do aprendido nao anda com o acerto: " + meio.aprendidos.length);
  assert(meio.aprendidos[0].selo === cenario.blocos["cena-sintoma"].desafio.selo, "fila sem o selo da etapa 1");
  assert(meio.aprendidos[1].maquina === MAQUINAS[1], "fila sem a maquina da etapa 2");
  assert(meio.aprendidos[0].licao.length > 10, "fila sem a licao aprendida");
  ordem.slice(2).forEach((id) => {
    API.escolher(cenario, p, cenario.blocos[id].opciones.find((o) => o.correta).id);
  });
  const fim = API.guiaDaEtapa(cenario, p);
  assert(fim.completo && fim.aprendidos.length === 4 && fim.numero === 4, "guia do fim: " + JSON.stringify(fim));
});
checar("o validador recusa etapa sem guia ou sem licao (dente)", () => {
  const c1 = JSON.parse(bruto);
  delete c1.blocos["cena-mangueira"].desafio.guia;
  assert(API.validarCenario(c1).some((e) => e.includes("guia de leitura")), "etapa sem guia passou no validador");
  const c2 = JSON.parse(bruto);
  delete c2.blocos["cena-diagnostico"].desafio.licao;
  assert(API.validarCenario(c2).some((e) => e.includes("guia de leitura")), "etapa sem licao passou no validador");
});
checar("a aba Historia monta o guia antes das fichas e devolve a bancada", () => {
  const src = readFileSync(path.join(base, "js", "app.js"), "utf8");
  const iHist = src.indexOf("function renderHistoria()");
  const iGuia = src.indexOf("guiaDaEtapaNo()", iHist);
  const iDupla = src.indexOf('el("div", "dupla")', iHist);
  assert(iGuia > iHist && iDupla > iGuia, "guia nao entra entre a historia e as fichas");
  ["guia-titulo", "guia-etapa", "guia-texto", "guia-ensina", "aprendido-cab", "aprendido-lista",
   "aprendido-item", "aprendido-vazio", "guia-ir"].forEach((c) =>
    assert(src.includes('"' + c + '"'), "classe do guia ausente do render: " + c));
  assert(src.includes('aria-label", "Guia do desafio atual"'), "guia sem rotulo acessivel");
  assert(src.includes('trocarAba("bancada")'), "botao do guia nao devolve a bancada");
  assert((src.match(/function trocarAba/g) || []).length === 1, "trocarAba definido mais de uma vez");
  assert(!src.includes('a.classList.toggle("ativa", a === aba)'), "troca de aba antiga ainda duplicada");
});
checar("o guia tem moldura propria, botao de 44 px e largura total no celular", () => {
  const css = readFileSync(path.join(base, "styles.css"), "utf8");
  assert(/\.guia \{[\s\S]*?border-left: 4px solid var\(--ouro\)/.test(css), "guia sem filete de ouro");
  assert(/\.guia-ir \{\s*min-height: 44px;/.test(css), "botao do guia abaixo de 44 px");
  assert(/\.guia-ir \{ width: 100%; \}/.test(css), "botao nao ocupa a largura no celular");
  assert(/\.aprendido-item::before \{[\s\S]*?content: "\\2713"/.test(css), "fila do aprendido sem visto");
});

console.log("");
console.log("Resultado: " + (total - falhas) + "/" + total + " verificacoes, " + falhas + " falhas.");
if (falhas > 0) process.exitCode = 1;
