# -*- coding: utf-8 -*-
"""Smoke test da PWA 'Tres Dedos: o Vazamento' (pwa-mecatronica/).

Testado com playwright==1.48.0 — a versao realmente instalada na maquina da
bancada (verificada com importlib.metadata em 20/12/2026); na duvida, confira
com `python -c "from importlib.metadata import version; print(version('playwright'))"`.

Cobre o roteiro do dono como portoes medidos:
  1. servidor HTTP estatico temporario (stdlib, sem npx) e abertura da cerca;
  2. manifest instalavel (id, start_url, scope, standalone, icones 192/512/
     maskable) e Service Worker v20 com os 18 itens do precache (7 nucleos +
     6 retratos + 4 icones + 1 loader de anuncio);
  3. offline real com recarga; o motor do anuncio liga online (pagead2) e nao
     faz pedido nenhum novo depois de cortar a rede;
  4. fluxo Alex x Devia COM CLIKES: 1 erro propositado (contradicao sem
     avancar), os 4 blocos corretos ate 'Caso encerrado', alternancia de abas
     e reinicio; o mapa grafico do caso e conferido em tres momentos (atual
     com 4 apagados, estrelas/tropeco no encerramento, tudo zerado no
     reinicio); os retratos decodificam e o selo de letra volta como
     fallback textual se um retrato falhar;
  4b. responsividade real: 320x568, 390x844, 640x360 (paisagem de celular),
     768x1024 e 1280x800 sem overflow horizontal, com alvos de toque >= 44 px
     medidos no celular, os rotulos da cena SVG altos e sem choque a 320 px e
     o pop da faixa de selo dentro da borda a 640x360;
  4c. guia de leitura na aba Historia: a prosa simples da etapa de agora e a
     fila do que ja se atravessou, conferidas no nascimento (1 de 4, caminho
     vazio), no meio (2 de 4, 1 selo na fila) e no caso fechado (4 licoes, sem
     desafio aberto), com botao que devolve a bancada e o painel cabendo nos
     cinco viewports;
  5. localStorage conferido DEPOIS da interacao: a chave do jogo e, como unica excecao
     declarada e medida em 24/12/2026, o ajuste que o motor do anuncio escreve; nada de
     segredo e nenhuma outra chave entra.

Rodar da raiz do repositorio:  python pwa-mecatronica/tests/smoke_pwa.py
"""
import json
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parents[2]
PWA_DIR = ROOT_DIR / "pwa-mecatronica"
PORT = 4173
BASE_URL = f"http://localhost:{PORT}/pwa-mecatronica/"
STORAGE_KEY = "mecatronica-tres-dedos:progresso-v1"
CACHE_ESPERADO = "mecatronica-tres-dedos-v20"
FONTES_DE_ANUNCIO = ("googlesyndication.com", "doubleclick.net", "googleadservices",
                     "adservice.google", "googletagservices", "adtrafficquality.google",
                     "www.google.com/recaptcha/api2/aframe")
de_anuncio = lambda url: any(d in url for d in FONTES_DE_ANUNCIO)
CHAVES_DO_MOTOR = ("google_adsense_settings",)   # medida 24/12/2026 com a unidade real colada

HABILIDADES = ["Observar", "Relacionar", "Verificar", "Concluir"]
PECAS_CENA = ["garra", "mangueira", "sensor", "registro"]
SELOS = ["Selo da Observação", "Selo da Comparação", "Selo da Prova Direta", "Selo do Registro"]
MAQUINAS = ["esteira", "empilhadeira", "transelevador", "amr12"]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = partial(QuietHandler, directory=str(ROOT_DIR))
    server = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def main():
    cenario = json.loads((PWA_DIR / "data" / "cenario-tres-dedos.json").read_text(encoding="utf-8"))
    blocos = cenario["blocos"] if "blocos" in cenario else cenario.get("stages", [])
    assert len(blocos) == 4, f"Esperado 4 blocos no roteiro, encontrado {len(blocos)}"

    server = start_server()
    console_errors = []
    page_errors = []
    external_requests = []
    ad_requests = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            def registrar_pedido(req):
                if req.url.startswith(f"http://localhost:{PORT}") or req.url.startswith("data:"):
                    return
                (ad_requests if de_anuncio(req.url) else external_requests).append(req.url)

            page.on("request", registrar_pedido)

            # 1. Abertura e higiene de rede/console
            page.goto(BASE_URL, wait_until="networkidle")
            assert not external_requests, f"Requisicoes externas detectadas: {external_requests}"
            assert any("pagead2.googlesyndication.com" in u for u in ad_requests), \
                f"o espaco de anuncio nao ligou o motor: {ad_requests}"
            page.wait_for_selector(".gaveta", timeout=8000)
            page.wait_for_function(
                "() => Array.from(document.querySelectorAll('img.retrato'))"
                ".every(i => i.complete && i.naturalWidth >= 64)", timeout=8000)
            assert page.locator("img.retrato").count() == 2, \
                f"esperado 2 retratos na bancada, achado {page.locator('img.retrato').count()}"
            selo_escondido = page.evaluate(
                "() => getComputedStyle(document.querySelector('.retrato-caixa .selo')).display === 'none'")
            assert selo_escondido, "o selo de letra deveria ficar oculto enquanto o retrato carrega"

            # barra linear no zero antes de qualquer jogada
            assert page.locator(".linha-progresso").count() == 1, "a barra linear nao abriu na bancada"
            assert page.locator(".lp-fill").evaluate("e => e.style.width") == "0%", "a barra nao comeca em 0%"
            assert "Progresso: 0 de 4 gavetas" in page.locator(".lp-legenda").inner_text(), \
                f"legenda da barra no nascimento: {page.locator('.lp-legenda').inner_text()}"
            assert page.locator(".lp-tropeco").count() == 0, "barra com tropeco antes da primeira jogada"
            assert page.locator(".premiacao").count() == 0, "selo concedido antes de qualquer acerto"

            # 1b. guia de leitura na aba Historia: existe antes da primeira jogada
            page.get_by_role("button", name="História").click()
            page.wait_for_selector(".guia", timeout=5000)
            assert "O desafio de agora: Observar" in page.locator(".guia-titulo").inner_text(), \
                f"titulo do guia no nascimento: {page.locator('.guia-titulo').inner_text()}"
            assert "Etapa 1 de 4" in page.locator(".guia-etapa").inner_text(), \
                f"etapa anunciada no guia: {page.locator('.guia-etapa').inner_text()}"
            assert page.locator(".guia-texto").inner_text() == blocos["cena-sintoma"]["desafio"]["guia"], \
                "o guia da aba Historia nao e a prosa simples da etapa 1"
            assert blocos["cena-sintoma"]["desafio"]["licao"] in page.locator(".guia-ensina").inner_text(), \
                "o guia nao diz o que a etapa ensina"
            assert page.locator(".aprendido-vazio").count() == 1, "nascimento sem o aviso de caminho ainda vazio"
            assert page.locator(".aprendido-item").count() == 0, "nascimento com aprendizado inventado"
            page.locator(".guia-ir").click()
            page.wait_for_selector(".gaveta", timeout=5000)
            assert page.locator(".aba.ativa").inner_text() == "Bancada", "o botao do guia nao devolveu a bancada"

            # 2. Manifest
            manifest_href = page.locator('link[rel="manifest"]').get_attribute("href")
            assert manifest_href, "Tag <link rel='manifest'> ausente"
            manifest_resp = page.request.get(BASE_URL + manifest_href.lstrip("./"))
            assert manifest_resp.ok, f"Falha ao carregar manifest: {manifest_resp.status}"
            manifest = manifest_resp.json()
            for campo in ("name", "short_name", "start_url", "display", "icons"):
                assert manifest.get(campo), f"Campo '{campo}' ausente no manifest"
            assert manifest["display"] == "standalone", f"display inesperado: {manifest['display']}"
            assert manifest.get("id"), "manifest sem id explicito"
            assert manifest.get("scope") == "./", f"scope inesperada: {manifest.get('scope')}"
            icon_srcs = [i.get("src", "") for i in manifest.get("icons", [])]
            for esperado in ("icon-192.png", "icon-512.png", "icon-maskable-512.png"):
                assert any(esperado in s for s in icon_srcs), f"manifest sem icone {esperado}: {icon_srcs}"
            assert any("maskable" in i.get("purpose", "") for i in manifest.get("icons", [])), \
                "manifest sem purpose maskable"

            # 3. Service Worker e Cache Storage v20 (18 itens: 7 nucleos + 6 retratos + 4 icones + 1 loader)
            page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.ready")
            sw_info = page.evaluate("""async () => {
                const reg = await navigator.serviceWorker.ready;
                const keys = await caches.keys();
                const chaveCache = keys.find(k => k.includes('v20'));
                const cachedUrls = chaveCache ? (await (await caches.open(chaveCache)).keys()).map(r => r.url) : [];
                return {
                    active: Boolean(reg.active),
                    cacheKeys: keys,
                    chaveCache,
                    cachedCount: cachedUrls.length,
                    scope: reg.scope,
                };
            }""")
            assert sw_info["active"], "Service Worker nao esta ativo"
            assert sw_info["chaveCache"] == CACHE_ESPERADO, \
                f"Cache v20 nao encontrado. Chaves: {sw_info['cacheKeys']}"
            assert sw_info["cachedCount"] == 18, \
                f"Esperado 18 itens no precache v20, achado {sw_info['cachedCount']}"
            assert sw_info["scope"].endswith("/pwa-mecatronica/"), \
                f"escopo do SW fora da cerca: {sw_info['scope']}"

            # 4. Offline real
            pedidos_antes_do_offline = len(ad_requests)
            context.set_offline(True)
            page.reload(wait_until="domcontentloaded")
            assert len(ad_requests) == pedidos_antes_do_offline, \
                f"offline pediu anuncio de novo: {ad_requests[pedidos_antes_do_offline:]}"
            assert page.locator("body").inner_text().strip(), "Pagina vazia em modo offline"
            context.set_offline(False)
            page.wait_for_selector(".gaveta", timeout=8000)

            # 5. Fluxo Alex x Devia com cliques de verdade
            engine = page.evaluate("() => Boolean(globalThis.MecatronicaMissao)")
            assert engine, "MecatronicaMissao nao exposto"

            # 5a. erro proposital: contradicao, sem avancar
            page.locator(".gaveta").nth(1).click()
            page.wait_for_selector(".feedback-erro", timeout=5000)
            texto_erro = page.locator(".feedback-erro").inner_text()
            assert "apagou a cena antes de registrar o crime" in texto_erro, \
                f"contradicao inesperada: {texto_erro}"
            assert page.locator(".trilha-ponto").inner_text() == "Gaveta 1 de 4", \
                "a escolha errada moveu o contador"

            # escada do caso no mapa: 5 degraus, um atual, quatro apagados, erro nao acende nada
            degraus = page.locator(".mapa-passo")
            assert degraus.count() == 5, f"escada do caso com {degraus.count()} degraus, esperados 5"
            assert page.locator(".mapa-passo.atual").count() == 1, "mais de um degrau marcado como atual"
            assert "Sintoma" in degraus.nth(0).inner_text(), "o primeiro degrau nao se nomeia Sintoma"
            assert page.locator(".mapa-passo.travado").count() == 4, \
                "antes do primeiro acerto, 4 degraus deveriam estar apagados"
            assert "Faltam 4 passos" in page.locator(".mapa-resumo").inner_text(), \
                "o resumo do mapa nao conta os degraus que faltam"

            # painel do desafio no bloco 1: chip Observar, exatamente uma peca acesa (garra), cena SVG inline
            assert page.locator(".desafio").count() == 1, "o painel do desafio nao abriu na bancada"
            assert page.locator(".chip-hab").inner_text() == "Observar", \
                f"chip de habilidade no bloco 1: {page.locator('.chip-hab').inner_text()}"
            assert page.locator("svg.cena").count() == 1, "a cena nao e um SVG inline unico"
            assert page.locator(".pc-ativa").count() == 1, "mais de uma peca acesa na cena"
            assert page.locator(".pc-ativa").get_attribute("data-peca") == "garra", \
                f"peca acesa no bloco 1: {page.locator('.pc-ativa').get_attribute('data-peca')}"
            assert page.locator(".desafio img").count() == 0, "a cena do desafio carregou imagem"
            lei_1 = page.locator(".desafio-lei").inner_text().lower()
            assert "anotar" in lei_1 or "regist" in lei_1, f"a lei do bloco 1 nao orienta o registro: {lei_1}"

            # erro nao move a barra, mas deixa o losango de tropeco na casa 1
            assert page.locator(".lp-fill").evaluate("e => e.style.width") == "0%", "o erro moveu a barra"
            assert page.locator(".lp-tropeco").count() == 1, "o erro nao deixou marco na barra"
            assert "1 tropeco registrado" in page.locator(".lp-legenda").inner_text().replace("ç", "c"), \
                f"legenda apos o erro: {page.locator('.lp-legenda').inner_text()}"

            # 5b. os 4 blocos corretos ate 'Caso encerrado'
            for idx, (bloco_id, bloco) in enumerate(blocos.items()):
                assert page.locator(".chip-hab").inner_text() == HABILIDADES[idx], \
                    f"habilidade no bloco {idx + 1}: {page.locator('.chip-hab').inner_text()}"
                assert page.locator(".pc-ativa").get_attribute("data-peca") == PECAS_CENA[idx], \
                    f"peca acesa no bloco {idx + 1}: {page.locator('.pc-ativa').get_attribute('data-peca')}"
                correta = next(o for o in bloco["opciones"] if o.get("correta"))
                alvo = page.locator(".gaveta").filter(has_text=correta["intencao"][:24]).first
                alvo.click(timeout=5000)
                page.wait_for_selector(".feedback-ok", timeout=5000)

                # premiacao da etapa: faixa de selo nomeado + mascote da maquina + pop no degrau
                assert page.locator(".premiacao").count() == 1, f"bloco {idx + 1} sem faixa de condecoracao"
                txt_premio = page.locator(".premiacao").inner_text()
                esperado = SELOS[idx] if idx < 3 else "Selo do Caso Fechado"
                assert esperado in txt_premio, f"premiacao do bloco {idx + 1}: {txt_premio}"
                assert page.locator(f'.premiacao .bot[data-bot="{MAQUINAS[idx]}"]').count() == 1, \
                    f"bloco {idx + 1} sem o mascote {MAQUINAS[idx]} na faixa"
                assert page.locator(".mapa-passo.premiado").count() >= 1, \
                    f"degrau do bloco {idx + 1} sem pop de condecorado"
                if idx == 0:
                    assert "tropeco ficou marcado" in txt_premio.replace("ç", "c"), \
                        f"selo com tropeco sem aviso na faixa: {txt_premio}"
                    assert page.locator(".premiacao .selo-icone").inner_text() == "✓", \
                        "gaveta com tropeco nao ganhou o visto"
                elif idx < 3:
                    assert "de primeira, sem um risco" in txt_premio, \
                        f"selo limpo sem a frase de destreza: {txt_premio}"
                    assert page.locator(".premiacao .selo-icone").inner_text() == "★", \
                        "gaveta limpa nao ganhou a estrela"
                else:
                    assert page.locator(".premiacao.fim").count() == 1, "coroa do caso fechado sem faixa fim"
                    assert page.locator(".premiacao.fim .bot-frota .bot").count() == 4, \
                        "caso fechado sem as 4 maquinas desfilando"
                    assert "magazzino acordado" in txt_premio, f"faixa fim sem o magazzino acordado: {txt_premio}"

                avancar = page.locator(".botao-avancar")
                if avancar.count() > 0:
                    avancar.click()
                if idx == 0:
                    # o guia acompanha a etapa: agora e a Relacionar, com 1 selo na fila
                    page.get_by_role("button", name="História").click()
                    page.wait_for_selector(".guia", timeout=5000)
                    assert "Etapa 2 de 4" in page.locator(".guia-etapa").inner_text(), \
                        f"guia atrasado na etapa: {page.locator('.guia-etapa').inner_text()}"
                    assert "Relacionar" in page.locator(".guia-titulo").inner_text(), \
                        f"habilidade do guia: {page.locator('.guia-titulo').inner_text()}"
                    assert page.locator(".guia-texto").inner_text() == blocos["cena-mangueira"]["desafio"]["guia"], \
                        "o guia nao trocou junto com a etapa"
                    fila = page.locator(".aprendido-item").all_inner_texts()
                    assert len(fila) == 1, f"fila do aprendido com {len(fila)} itens apos 1 acerto"
                    assert "Selo da Observação" in fila[0] and "esteira religada" in fila[0], \
                        f"fila do aprendido sem selo e maquina: {fila[0]}"
                    assert page.locator(".aprendido-vazio").count() == 0, "guia ainda vazio com uma etapa atravessada"
                    page.locator(".guia-ir").click()
                    page.wait_for_selector(".gaveta", timeout=5000)
            page.wait_for_selector(".morais", timeout=6000)
            assert page.locator(".cartao-titulo").inner_text() == "Caso encerrado"
            assert page.locator(".gaveta").count() == 0, "caso fechado ainda oferece jogadas"
            assert page.locator(".morais li").count() == 3, "numero de morais inesperado"

            # mapa no encerramento: bloco 1 marca o tropeco, blocos 2-4 ganham estrela, nada fica atual
            assert page.locator(".mapa-passo.feito").count() == 5, "mapa nao marcou os 4 blocos + encerramento"
            assert page.locator(".mapa-passo.destreza").count() == 3, "passagens limpas nao ganharam estrela"
            assert page.locator(".mapa-passo.tropeco").count() == 1, "o tropeco do bloco 1 sumiu do mapa"
            assert page.locator(".mapa-passo.atual").count() == 0, "caso encerrado ainda tem degrau atual"
            assert "Caso encerrado: 4 de 4" in page.locator(".mapa-resumo").inner_text(), \
                "o resumo do mapa nao celebrou o caso fechado"
            assert page.locator(".mapa-legenda").inner_text().strip(), "legenda do mapa vazia"
            assert page.locator(".desafio").count() == 0, "caso encerrado ainda oferece painel de desafio"
            assert page.locator(".lp-fill").evaluate("e => e.style.width") == "100%", \
                "a barra nao encheu no encerramento"
            assert "4 de 4 gavetas" in page.locator(".lp-legenda").inner_text(), \
                f"legenda no encerramento: {page.locator('.lp-legenda').inner_text()}"
            assert page.locator(".lp-tropeco").count() == 1, "o losango do tropeco sumiu da barra cheia"

            # retratos do encerramento: alex fechado + devia ok, decodificados
            srcs_fim = page.evaluate("() => Array.from(document.querySelectorAll('img.retrato')).map(i => i.getAttribute('src'))")
            assert len(srcs_fim) == 2 and any("alex-fechado" in s for s in srcs_fim) \
                and any("devia-ok" in s for s in srcs_fim), f"retratos do caso encerrado errados: {srcs_fim}"
            page.wait_for_function(
                "() => Array.from(document.querySelectorAll('img.retrato'))"
                ".every(i => i.complete && i.naturalWidth >= 64)", timeout=8000)

            # fallback textual: retrato quebrado devolve o selo de letra (display real)
            fallback_ok = page.evaluate("""() => {
                const caixa = document.querySelector('.retrato-caixa');
                const img = caixa.querySelector('img.retrato');
                img.dispatchEvent(new Event('error'));
                return getComputedStyle(caixa.querySelector('.selo')).display !== 'none'
                    && getComputedStyle(img).display === 'none';
            }""")
            assert fallback_ok, "o selo de letra nao voltou quando o retrato falhou"

            ls_keys = page.evaluate("() => Object.keys(localStorage)")
            # 5c. localStorage CONFERIDO DEPOIS da interacao: a chave do jogo e nada
            #     de dado pessoal. A unica excecao declarada e o ajuste que o proprio
            #     motor do anuncio escreve, medido em 24/12/2026 com a unidade real
            #     colada (google_adsense_settings, 61 B, sem texto do jogador).
            estranhas = [k for k in ls_keys if k != STORAGE_KEY and k not in CHAVES_DO_MOTOR]
            assert not estranhas, f"Chaves inesperadas no localStorage: {estranhas}"
            assert STORAGE_KEY in ls_keys, f"a chave do jogo sumiu do localStorage: {ls_keys}"
            progresso = json.loads(page.evaluate("(k) => localStorage.getItem(k)", STORAGE_KEY))
            assert progresso["completo"] is True and len(progresso["resolvidos"]) == 4, \
                f"progresso salvo incorreto: {progresso}"

            # 5d. abas e reinicio
            aba_historia = page.get_by_role("button", name="História")
            aba_historia.click()
            page.wait_for_selector(".dupla", timeout=5000)

            # guia no caso fechado: nenhum desafio aberto e as quatro licoes na fila
            assert "Percurso cumprido" in page.locator(".guia-titulo").inner_text(), \
                f"guia no caso fechado: {page.locator('.guia-titulo').inner_text()}"
            assert "as 4 gavetas estão seladas" in page.locator(".guia-texto").inner_text(), \
                f"texto do guia no fim: {page.locator('.guia-texto').inner_text()}"
            assert page.locator(".guia-ensina").count() == 0, "caso fechado ainda promete a licao da etapa"
            fila_fim = page.locator(".aprendido-item").all_inner_texts()
            assert len(fila_fim) == 4, f"fila de licoes do caso fechado com {len(fila_fim)} itens"
            NOME_BOT = {"esteira": "esteira religada", "empilhadeira": "empilhadeira religada",
                        "transelevador": "transelevador religado", "amr12": "AMR 12 religado"}
            for i, selo_esperado in enumerate(SELOS):
                assert selo_esperado in fila_fim[i], f"fila na ordem errada ({i}): {fila_fim[i]}"
                assert NOME_BOT[MAQUINAS[i]] in fila_fim[i], f"fila sem a maquina religada ({i}): {fila_fim[i]}"
                assert blocos[list(blocos)[i]]["desafio"]["licao"] in fila_fim[i], \
                    f"fila sem a licao aprendida ({i}): {fila_fim[i]}"
            assert page.locator(".aprendido-vazio").count() == 0, "caso fechado com o aviso de caminho vazio"
            assert "Rever o caso na bancada" in page.locator(".guia-ir").inner_text(), \
                f"botao do guia no fim: {page.locator('.guia-ir').inner_text()}"
            fichas = page.locator(".ficha").all_inner_texts()
            assert len(fichas) == 2 and "Alex moderno" in fichas[0] and "Devia" in fichas[1]

            # convite ao Reino OIDC na ficha da Devia: link real, noopener, sem trafego externo
            reino = page.locator(".ficha-devia a.ficha-reino")
            assert reino.count() == 1, f"convite do reino ausente na ficha da Devia ({reino.count()} links)"
            assert reino.get_attribute("href") == "https://oidc.caracore.com.br/", \
                f"href do reino inesperado: {reino.get_attribute('href')}"
            assert "noopener" in (reino.get_attribute("rel") or ""), "link do reino sem noopener"
            assert "entidades federadas" in page.locator(".ficha-devia .reino-convite").inner_text().lower(), \
                "o convite renderizado nao nomeia as entidades federadas"
            altura_reino = reino.evaluate("e => e.getBoundingClientRect().height")
            assert altura_reino >= 44, f"alvo do convite com {round(altura_reino)} px de altura"
            assert not external_requests, f"o convite gerou trafego externo so de existir: {external_requests}"
            page.locator('[data-abar="bancada"]').click()
            page.get_by_role("button", name="Reiniciar o cenario").click()
            page.wait_for_selector(".gaveta", timeout=5000)
            assert page.locator(".trilha-ponto").inner_text() == "Gaveta 1 de 4"
            progresso2 = json.loads(page.evaluate("(k) => localStorage.getItem(k)", STORAGE_KEY))
            assert progresso2["atual"] == "cena-sintoma" and progresso2["completo"] is False
            assert page.locator(".mapa-passo.atual").count() == 1, "reinicio sem degrau atual no mapa"
            assert page.locator(".mapa-passo.feito").count() == 0, "reinicio deixou estrelas no mapa"
            assert "Faltam 4 passos" in page.locator(".mapa-resumo").inner_text(), \
                "o mapa nao zerou a contagem apos reiniciar"
            assert page.locator(".chip-hab").inner_text() == "Observar", \
                "apos reiniciar o desafio nao voltou para Observar"
            assert page.locator(".pc-ativa").get_attribute("data-peca") == "garra", \
                "apos reiniciar a peca acesa nao e a garra"
            assert page.locator(".lp-fill").evaluate("e => e.style.width") == "0%", "reinicio nao zerou a barra"
            assert page.locator(".lp-tropeco").count() == 0, "reinicio deixou losango de tropeco"
            assert page.locator(".premiacao").count() == 0, "reinicio deixou faixa de selo"

            # 5e. responsividade real: cinco viewports sem overflow horizontal
            for largura, altura in ((320, 568), (390, 844), (640, 360), (768, 1024), (1280, 800)):
                page.set_viewport_size({"width": largura, "height": altura})
                page.wait_for_timeout(200)
                med = page.evaluate("""() => {
                    const de = document.scrollingElement || document.documentElement;
                    const ofensores = Array.from(document.querySelectorAll('main *, .topo *, .abas *, .rodape *'))
                        .filter(e => e.getBoundingClientRect().right > window.innerWidth + 1)
                        .map(e => e.className || e.tagName);
                    return {sw: de.scrollWidth, cw: de.clientWidth, ofensores};
                }""")
                assert med["sw"] <= med["cw"], \
                    f"overflow horizontal em {largura}x{altura}: scrollWidth {med['sw']} > clientWidth {med['cw']}"
                assert not med["ofensores"], f"elementos fora da tela em {largura}x{altura}: {med['ofensores'][:5]}"
                if largura in (320, 390, 640):
                    pequenos = page.evaluate("""() => Array.from(document.querySelectorAll('.aba, .gaveta, .botao-linha'))
                        .filter(b => b.getBoundingClientRect().height < 44)
                        .map(b => (b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().height))""")
                    assert not pequenos, f"alvos de toque abaixo de 44 px a {largura}x{altura}: {pequenos}"
                cena = page.evaluate("""() => {
                    const rots = Array.from(document.querySelectorAll('.pc .rot'));
                    if (!rots.length) return null;
                    const rects = rots.map(r => r.getBoundingClientRect());
                    const choques = [];
                    for (let i = 0; i < rects.length - 1; i++) {
                        if (rects[i].right > rects[i + 1].left + 0.5) choques.push(i + 'x' + (i + 1));
                    }
                    const leitura = document.querySelector('.pc .leitura');
                    const esc = Array.from(document.querySelectorAll('.mapa-rotulo')).map(e => {
                        const r = document.createRange();
                        r.selectNodeContents(e);
                        return r.getBoundingClientRect();
                    });
                    const choquesEscada = [];
                    for (let i = 0; i < esc.length - 1; i++) {
                        if (esc[i].right > esc[i + 1].left + 0.5) choquesEscada.push(i + 'x' + (i + 1));
                    }
                    return {
                        n: rots.length,
                        rot: parseFloat(getComputedStyle(rots[0]).fontSize),
                        leitura: leitura ? parseFloat(getComputedStyle(leitura).fontSize) : 0,
                        choques, choquesEscada,
                    };
                }""")
                assert cena, f"cena SVG sumiu a {largura}x{altura}"
                assert not cena["choques"], f"rotulos da cena chocando a {largura}x{altura}: {cena['choques']}"
                assert not cena["choquesEscada"], f"rotulos da escada se tocando a {largura}x{altura}: {cena['choquesEscada']}"
                if largura == 320:
                    assert cena["rot"] >= 10 and cena["leitura"] >= 8.5, \
                        f"rotulos da cena nao cresceram a 320 px: {cena}"
                if largura == 1280:
                    assert cena["rot"] == 8 and cena["leitura"] == 8, \
                        f"midia de celular vazou para o desktop: {cena}"

                # 5e-bis. o guia do desafio também cabe na tela e o botao e alcancavel
                page.get_by_role("button", name="História").click()
                page.wait_for_selector(".guia", timeout=5000)
                gu = page.evaluate("""() => {
                    const de = document.scrollingElement || document.documentElement;
                    const painel = document.querySelector('.guia');
                    const ir = document.querySelector('.guia-ir');
                    const r = ir.getBoundingClientRect();
                    return {sw: de.scrollWidth, cw: de.clientWidth, vw: window.innerWidth,
                            right: Math.round(painel.getBoundingClientRect().right * 10) / 10,
                            h: Math.round(r.height), cheio: Math.abs(r.width - (painel.clientWidth - 28)) < 1};
                }""")
                assert gu["sw"] <= gu["cw"], \
                    f"overflow com o guia aberto a {largura}x{altura}: {gu['sw']} > {gu['cw']}"
                assert gu["right"] <= gu["vw"] + 1, f"guia fora da borda a {largura}x{altura}: {gu}"
                assert gu["h"] >= 44, f"botao do guia com {gu['h']} px a {largura}x{altura}"
                if largura <= 460:
                    assert gu["cheio"], f"botao do guia nao ocupa a largura no celular: {gu}"
                page.locator('[data-abar="bancada"]').click()
                page.wait_for_selector(".gaveta", timeout=5000)

            # 5f. o pop da faixa de selo nao pode empurrar a borda em celular deitado
            page.evaluate("() => localStorage.clear()")
            page.set_viewport_size({"width": 640, "height": 360})
            page.reload(wait_until="networkidle")
            page.wait_for_selector(".gaveta", timeout=8000)
            page.locator(".gaveta").filter(has_text="Ouvir a garra").first.click()
            page.wait_for_selector(".premiacao", timeout=5000)
            pop = page.evaluate("""async () => {
                const s = document.querySelector('.premiacao');
                const vw = window.innerWidth;
                let maxRight = 0;
                for (let i = 0; i < 8; i++) {
                    maxRight = Math.max(maxRight, s.getBoundingClientRect().right);
                    await new Promise(r => setTimeout(r, 60));
                }
                return {maxRight: Math.round(maxRight * 10) / 10, vw};
            }""")
            assert pop["maxRight"] <= pop["vw"], \
                f"faixa de selo estoura a borda durante o pop a 640x360: {pop}"

            # 6. rede e console limpos depois de tudo
            assert not external_requests, f"requisicoes externas durante a sessao: {external_requests}"
            print("Pedidos ao AdSense na sessao:", len(ad_requests))
            assert not console_errors, f"Erros no console: {console_errors}"
            assert not page_errors, f"Erros nao tratados na pagina: {page_errors}"

            print("OK — Manifest instalavel (id/scope/standalone + icones 192/512/maskable), SW v20 ativo "
                  "(18 itens: 7 nucleos + 6 retratos + 4 icones + 1 loader) e escopo dentro da cerca, offline "
                  "funcional, fluxo Alex x Devia clicado de ponta a ponta (erro + 4 blocos + retrato do "
                  "encerramento + fallback textual + reinicio), mapa grafico do caso conferido no inicio, "
                  "no encerramento (estrelas e tropeco) e apos reinicio, painel de desafio com cena SVG "
                  "inline e peca acesa conferido nos 4 blocos, faixa de selo com mascote da maquina religada "
                  "em cada etapa e desfile dos 4 na coroa final, guia de leitura na aba Historia com a etapa "
                  "de agora e a fila do que ja se atravessou (nascimento, meio e caso fechado), "
                  "320x568/390x844/640x360/768x1024/1280x800 "
                  "sem overflow horizontal com alvos >= 44 px e rotulos da cena altos e sem choque a 320 px, "
                  "localStorage so com o progresso do jogo e zero erros de console.")
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
