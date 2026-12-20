# -*- coding: utf-8 -*-
"""Smoke test da PWA 'Tres Dedos: o Vazamento' (pwa-mecatronica/).

Testado com playwright==1.48.0 — a versao realmente instalada na maquina da
bancada (verificada com importlib.metadata em 20/12/2026); na duvida, confira
com `python -c "from importlib.metadata import version; print(version('playwright'))"`.

Cobre o roteiro do dono como portoes medidos:
  1. servidor HTTP estatico temporario (stdlib, sem npx) e abertura da cerca;
  2. manifest instalavel (id, start_url, scope, standalone, icones 192/512/
     maskable) e Service Worker v5 com os 17 itens do precache (7 nucleos +
     6 retratos + 4 icones);
  3. offline real com recarga;
  4. fluxo Alex x Devia COM CLIKES: 1 erro propositado (contradicao sem
     avancar), os 4 blocos corretos ate 'Caso encerrado', alternancia de abas
     e reinicio; os retratos decodificam e o selo de letra volta como
     fallback textual se um retrato falhar;
  4b. responsividade real: 390x844, 768x1024 e 1280x800 sem overflow
     horizontal, com alvos de toque >= 44 px medidos no celular;
  5. importador local de snapshot (aba Kart): CSV valido resume anomalia e
     arquivo malformado e rejeitado sem quebrar a UI;
  6. localStorage conferido DEPOIS da interacao: so a chave do jogo, sem
     segredo e intacta quanto ao importador.

Rodar da raiz do repositorio:  python pwa-mecatronica/tests/smoke_pwa.py
"""
import json
import os
import tempfile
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
CACHE_ESPERADO = "mecatronica-tres-dedos-v5"

CSV_SNAPSHOT = "\n".join([
    "id,seq_ms,recorded_at_utc,rpm,temp_decidegc,batt_mv,ax_mg,ay_mg,az_mg,flags,raw_frame",
    '1,1000,2026-12-19T00:00:00Z,4500,945,12480,120,-340,1010,0,"$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*43"',
    '2,1050,2026-12-19T00:00:01Z,4300,950,11500,100,-300,1005,0,"$CCK,1050,TREINO01,4300,950,11500,100,-300,1005,00*7E"',
    '3,1100,2026-12-19T00:00:02Z,4310,950,12300,90,-290,1002,4,"$CCK,1100,TREINO01,4310,950,12300,90,-290,1002,04*9B"',
]) + "\n"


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

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "request",
                lambda req: external_requests.append(req.url)
                if not req.url.startswith(f"http://localhost:{PORT}") and not req.url.startswith("data:")
                else None,
            )

            # 1. Abertura e higiene de rede/console
            page.goto(BASE_URL, wait_until="networkidle")
            assert not external_requests, f"Requisicoes externas detectadas: {external_requests}"
            page.wait_for_selector(".gaveta", timeout=8000)
            page.wait_for_function(
                "() => Array.from(document.querySelectorAll('img.retrato'))"
                ".every(i => i.complete && i.naturalWidth >= 64)", timeout=8000)
            assert page.locator("img.retrato").count() == 2, \
                f"esperado 2 retratos na bancada, achado {page.locator('img.retrato').count()}"
            selo_escondido = page.evaluate(
                "() => getComputedStyle(document.querySelector('.retrato-caixa .selo')).display === 'none'")
            assert selo_escondido, "o selo de letra deveria ficar oculto enquanto o retrato carrega"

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

            # 3. Service Worker e Cache Storage v5 (17 itens: 7 nucleos + 6 retratos + 4 icones)
            page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.ready")
            sw_info = page.evaluate("""async () => {
                const reg = await navigator.serviceWorker.ready;
                const keys = await caches.keys();
                const v5Key = keys.find(k => k.includes('v5'));
                const cachedUrls = v5Key ? (await (await caches.open(v5Key)).keys()).map(r => r.url) : [];
                return {
                    active: Boolean(reg.active),
                    cacheKeys: keys,
                    v5Key,
                    cachedCount: cachedUrls.length,
                    scope: reg.scope,
                };
            }""")
            assert sw_info["active"], "Service Worker nao esta ativo"
            assert sw_info["v5Key"] == CACHE_ESPERADO, \
                f"Cache v5 nao encontrado. Chaves: {sw_info['cacheKeys']}"
            assert sw_info["cachedCount"] == 17, \
                f"Esperado 17 itens no precache v5, achado {sw_info['cachedCount']}"
            assert sw_info["scope"].endswith("/pwa-mecatronica/"), \
                f"escopo do SW fora da cerca: {sw_info['scope']}"

            # 4. Offline real
            context.set_offline(True)
            page.reload(wait_until="domcontentloaded")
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

            # 5b. os 4 blocos corretos ate 'Caso encerrado'
            for bloco_id, bloco in blocos.items():
                correta = next(o for o in bloco["opciones"] if o.get("correta"))
                alvo = page.locator(".gaveta").filter(has_text=correta["intencao"][:24]).first
                alvo.click(timeout=5000)
                page.wait_for_selector(".feedback-ok", timeout=5000)
                avancar = page.locator(".botao-avancar")
                if avancar.count() > 0:
                    avancar.click()
            page.wait_for_selector(".morais", timeout=6000)
            assert page.locator(".cartao-titulo").inner_text() == "Caso encerrado"
            assert page.locator(".gaveta").count() == 0, "caso fechado ainda oferece jogadas"
            assert page.locator(".morais li").count() == 3, "numero de morais inesperado"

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

            # 5c. localStorage CONFERIDO DEPOIS da interacao: so a chave do jogo
            ls_keys = page.evaluate("() => Object.keys(localStorage)")
            assert ls_keys == [STORAGE_KEY], f"Chaves inesperadas no localStorage: {ls_keys}"
            progresso = json.loads(page.evaluate("(k) => localStorage.getItem(k)", STORAGE_KEY))
            assert progresso["completo"] is True and len(progresso["resolvidos"]) == 4, \
                f"progresso salvo incorreto: {progresso}"

            # 5d. abas e reinicio
            aba_historia = page.get_by_role("button", name="História")
            aba_historia.click()
            page.wait_for_selector(".dupla", timeout=5000)
            fichas = page.locator(".ficha").all_inner_texts()
            assert len(fichas) == 2 and "Alex moderno" in fichas[0] and "Devia" in fichas[1]
            page.get_by_role("button", name="Bancada").click()
            page.get_by_role("button", name="Reiniciar o cenario").click()
            page.wait_for_selector(".gaveta", timeout=5000)
            assert page.locator(".trilha-ponto").inner_text() == "Gaveta 1 de 4"
            progresso2 = json.loads(page.evaluate("(k) => localStorage.getItem(k)", STORAGE_KEY))
            assert progresso2["atual"] == "cena-sintoma" and progresso2["completo"] is False

            # 5e. responsividade real: tres viewports sem overflow horizontal
            for largura, altura in ((390, 844), (768, 1024), (1280, 800)):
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
                if largura == 390:
                    pequenos = page.evaluate("""() => Array.from(document.querySelectorAll('.aba, .gaveta, .botao-linha'))
                        .filter(b => b.getBoundingClientRect().height < 44)
                        .map(b => (b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().height))""")
                    assert not pequenos, f"alvos de toque abaixo de 44 px a 390x844: {pequenos}"

            # 6. importador de snapshot (aba Kart), somente leitura
            page.get_by_role("button", name="Kart").click()
            page.wait_for_selector("#kart-arquivo", timeout=5000)
            with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False,
                                            encoding="utf-8", newline="") as f:
                f.write(CSV_SNAPSHOT)
                csv_path = f.name
            try:
                page.set_input_files("#kart-arquivo", csv_path)
                page.wait_for_selector(".snapshot-resumo", timeout=5000)
                resumo = page.locator(".snapshot-resumo").inner_text()
                assert "Amostras: 3" in resumo, f"contagem de amostras errada: {resumo}"
                assert "11500" in resumo and "12480" in resumo, f"faixa de bateria errada: {resumo}"
                assert "queda" in resumo.lower(), f"anomalia de tensao nao destacada: {resumo}"
                assert "nao foi enviado" in resumo, "aviso de leitura local ausente"

                # malformado: rejeicao com mensagem, UI viva
                with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False,
                                                 encoding="utf-8") as f2:
                    f2.write("{isso nao e json")
                    ruim_path = f2.name
                try:
                    page.set_input_files("#kart-arquivo", ruim_path)
                    page.wait_for_selector(".feedback-erro.snapshot-resumo", timeout=5000)
                    assert "malformado" in page.locator(".snapshot-resumo").inner_text().lower()
                    assert page.locator("#kart-arquivo").count() == 1, "UI quebrou apos arquivo ruim"
                finally:
                    os.unlink(ruim_path)
            finally:
                os.unlink(csv_path)

            # o importador nao poluiu a chave do jogo nem a rede
            assert page.evaluate("() => Object.keys(localStorage)") == [STORAGE_KEY]
            assert not external_requests, f"importador fez rede: {external_requests}"

            assert not console_errors, f"Erros no console: {console_errors}"
            assert not page_errors, f"Erros nao tratados na pagina: {page_errors}"

            print("OK — Manifest instalavel (id/scope/standalone + icones 192/512/maskable), SW v5 ativo "
                  "(17 itens: 7 nucleos + 6 retratos + 4 icones) e escopo dentro da cerca, offline "
                  "funcional, fluxo Alex x Devia clicado de ponta a ponta (erro + 4 blocos + retrato do "
                  "encerramento + fallback textual + reinicio), 390x844/768x1024/1280x800 sem overflow "
                  "horizontal com alvos >= 44 px, importador de snapshot resume anomalia e rejeita "
                  "malformado sem quebrar, localStorage so com o progresso do jogo e zero erros de console.")
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
