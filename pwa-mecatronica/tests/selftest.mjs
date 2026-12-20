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
["criarProgresso", "escolher", "validarCenario", "carregarProgresso", "salvarProgresso"]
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
  assert(entradas.length >= 7, "precache com poucas entradas: " + entradas.length);
  entradas.forEach((e) => {
    assert(existsSync(path.resolve(base, e)), "precache promete " + e + ", que nao existe");
  });
});
checar("o cache do service worker comeca em v1", () => {
  const sw = readFileSync(path.join(base, "sw.js"), "utf8");
  assert(/var CACHE_VERSION = "v1";/.test(sw), "CACHE_VERSION explicito v1 nao encontrado");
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

console.log("");
console.log("Resultado: " + (total - falhas) + "/" + total + " verificacoes, " + falhas + " falhas.");
if (falhas > 0) process.exitCode = 1;
