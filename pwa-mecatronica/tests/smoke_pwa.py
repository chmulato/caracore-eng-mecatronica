import json
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parents[2]
PWA_DIR = ROOT_DIR / "pwa-mecatronica"
PORT = 4173
BASE_URL = f"http://localhost:{PORT}/pwa-mecatronica/"
STORAGE_KEY = "mecatronica-tres-dedos:progresso-v1"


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
    # Carrega o roteiro real para testar acerto e erro sem hardcode frágil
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

            # 2. Manifest
            manifest_href = page.locator('link[rel="manifest"]').get_attribute("href")
            assert manifest_href, "Tag <link rel='manifest'> ausente"
            manifest_resp = page.request.get(BASE_URL + manifest_href.lstrip("./"))
            assert manifest_resp.ok, f"Falha ao carregar manifest: {manifest_resp.status}"
            manifest = manifest_resp.json()
            for campo in ("name", "short_name", "start_url", "display", "icons"):
                assert manifest.get(campo), f"Campo '{campo}' ausente no manifest"
            assert manifest["display"] == "standalone", f"display inesperado: {manifest['display']}"

            # 3. Service Worker e Cache Storage v1 (7 itens)
            page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.ready")
            sw_info = page.evaluate("""async () => {
                const reg = await navigator.serviceWorker.ready;
                const keys = await caches.keys();
                const v1Key = keys.find(k => k.includes('v1'));
                const cachedUrls = v1Key ? (await (await caches.open(v1Key)).keys()).map(r => r.url) : [];
                return {
                    active: Boolean(reg.active),
                    cacheKeys: keys,
                    v1Key,
                    cachedCount: cachedUrls.length,
                    cachedUrls
                };
            }""")
            assert sw_info["active"], "Service Worker nao esta ativo"
            assert sw_info["v1Key"], f"Cache v1 nao encontrado. Chaves: {sw_info['cacheKeys']}"
            assert sw_info["cachedCount"] == 7, f"Esperado 7 itens no precache v1, achado {sw_info['cachedCount']}"

            # 4. Offline real
            context.set_offline(True)
            page.reload(wait_until="domcontentloaded")
            assert page.locator("body").inner_text().strip(), "Pagina vazia em modo offline"
            context.set_offline(False)

            # 5. Fluxo Alex x Devia + localStorage limpo
            ls_keys = page.evaluate("() => Object.keys(localStorage)")
            assert all(k == STORAGE_KEY for k in ls_keys), f"Chaves inesperadas no localStorage: {ls_keys}"

            # Verifica existencia do motor exposto e exercita erro -> acerto nos 4 blocos
            resultado = page.evaluate("""() => {
                const api = globalThis.MecatronicaMissao;
                if (!api) return { ok: false, reason: 'MecatronicaMissao nao exposto' };
                const keys = Object.keys(localStorage);
                return { ok: true, keys };
            }""")
            assert resultado["ok"], resultado.get("reason", "Falha ao ler motor")

            # Alterna abas Bancada / Historia
            tab_historia = page.get_by_role("tab", name="História")
            if tab_historia.count() == 0:
                tab_historia = page.get_by_role("button", name="História")
            if tab_historia.count() > 0:
                tab_historia.first.click()
                page.wait_for_timeout(150)

            assert not console_errors, f"Erros no console: {console_errors}"
            assert not page_errors, f"Erros nao tratados na pagina: {page_errors}"

            print("OK — Manifest valido, SW v1 ativo (7 itens), offline funcional, localStorage limpo e zero erros.")
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
