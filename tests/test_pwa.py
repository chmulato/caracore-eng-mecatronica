"""Browser checks for the local-first reader-to-project journey.

Requires the Python Playwright package, its Chromium browser and pypdf.
Run: python -m unittest discover -s tests -v
"""

import functools
import hashlib
import json
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import unittest

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
STATE_KEY = "universo-rebeldia-state-v1"
# Pino do gate: mudar app/** ou docs/app/** exige subir CACHE_NAME no service
# worker e este pino no mesmo commit, ou os clientes ficam com cache velho.
CACHE_VERSION = "v26"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class JourneyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT))
        )
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_port}"
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
        )
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual([], self.errors, "Uncaught browser errors")

    def open(self, route="", published=False):
        path = "/docs/app/" if published else "/app/"
        self.page.goto(f"{self.origin}{path}{route}")

    def complete_connections(self):
        self.open("#/livro?c=01_cascavel_z80")
        self.page.locator("#start-reflection").click()
        expect(self.page.locator("#reflection")).to_be_visible()
        self.page.locator("#reflection").fill(
            "Um controlador pode monitorar a temperatura da minha bancada."
        )
        self.page.reload()
        expect(self.page.locator("#reflection")).to_have_value(
            "Um controlador pode monitorar a temperatura da minha bancada."
        )
        self.page.get_by_role("button", name="Salvar e conectar conceitos").click()
        options = self.page.locator('[name="conceptIds"]')
        options.nth(0).check()
        self.page.locator("#connection").fill("Combinar processamento e memória para registrar medições.")
        self.page.get_by_role("button", name="Salvar e criar projeto").click()
        expect(self.page.locator("#connection-status")).to_contain_text("pelo menos dois")
        options.nth(1).check()
        self.page.reload()
        expect(self.page.locator('[name="conceptIds"]:checked')).to_have_count(2)
        expect(self.page.locator("#connection")).to_have_value(
            "Combinar processamento e memória para registrar medições."
        )
        self.page.get_by_role("button", name="Salvar e criar projeto").click()
        expect(self.page.locator("#project-form")).to_be_visible()

    def test_mobile_journey_persistence_offline_and_backup(self):
        self.complete_connections()
        self.page.locator("#project-name").fill("Monitor de bancada")
        self.page.locator("#project-components").fill("Controlador, memória e sensor")
        self.page.reload()
        expect(self.page.locator("#project-name")).to_have_value("Monitor de bancada")
        self.page.get_by_role("button", name="Criar projeto", exact=True).click()
        expect(self.page.locator("#lab-project-count")).to_have_text("0")
        self.page.locator("#project-test").fill("Simular dez leituras e conferir o registro.")
        self.page.locator("#project-result").fill("Registrar as dez leituras sem perda.")
        self.page.get_by_role("button", name="Criar projeto", exact=True).click()
        expect(self.page.locator("#lab-project-count")).to_have_text("1")
        expect(self.page.locator("#project-form h2")).to_have_text("Monitor de bancada")
        project = self.page.evaluate("async () => (await UniverseDB.getProjects())[0]")
        self.assertEqual("01_cascavel_z80", project["chapterId"])
        self.assertEqual(2, len(project["conceptIds"]))
        self.assertIn("temperatura", project["reflection"])
        self.assertIn("memória", project["connection"])
        self.assertIn("dez leituras", project["firstTest"])
        self.page.locator("#project-test").fill("")
        self.page.get_by_role("button", name="Salvar alterações").click()
        self.assertEqual("Simular dez leituras e conferir o registro.", self.page.evaluate(
            "async () => (await UniverseDB.getProjects())[0].firstTest"
        ))
        self.page.locator("#project-test").fill("Simular dez leituras e conferir o registro.")
        self.page.locator("#project-name").fill("Monitor revisado")
        self.page.get_by_role("button", name="Salvar alterações").click()
        expect(self.page.locator("#toast")).to_have_text("Projeto atualizado.")
        self.page.reload()
        expect(self.page.locator("#project-name")).to_have_value("Monitor revisado")
        expect(self.page.locator("#offline-status")).to_have_text(
            "Pronto para usar offline", timeout=20000
        )
        self.context.set_offline(True)
        self.page.reload()
        expect(self.page.locator("#project-name")).to_have_value("Monitor revisado")
        expect(self.page.locator("#offline-status")).to_contain_text("Offline · conteúdo")
        self.page.evaluate("location.hash = '/livro?c=02_anatomia_z80'")
        expect(self.page.locator("#chapter-body")).to_contain_text("Z80")
        self.assertTrue(self.page.evaluate(
            "() => document.documentElement.scrollWidth <= innerWidth"
        ), "Reader must not overflow on mobile, including code blocks")
        self.page.locator("#start-reflection").click()
        self.page.locator("#reflection").fill("Uma reflexão diferente para outro capítulo.")
        self.page.reload()
        expect(self.page.locator("#reflection")).to_have_value(
            "Uma reflexão diferente para outro capítulo."
        )
        self.page.evaluate("location.hash = '/refletir?c=01_cascavel_z80'")
        expect(self.page.locator("#reflection")).to_contain_text("temperatura")
        self.page.evaluate("location.hash = '/configuracoes'")
        with self.page.expect_download() as download_info:
            self.page.locator("#export-data").click()
        backup = json.loads(Path(download_info.value.path()).read_text(encoding="utf-8"))
        self.assertEqual(1, len(backup["projects"]))
        self.assertEqual(2, len(backup["state"]["journeys"]))
        self.page.evaluate(f"""async () => {{
          await UniverseDB.clearProjects();
          const state = JSON.parse(localStorage.getItem('{STATE_KEY}'));
          state.journeys = {{}};
          localStorage.setItem('{STATE_KEY}', JSON.stringify(state));
        }}""")
        with self.page.expect_navigation():
            self.page.locator("#import-data").set_input_files({
                "name": "backup.json",
                "mimeType": "application/json",
                "buffer": json.dumps(backup).encode(),
            })
        expect(self.page.locator("#export-data")).to_be_visible()
        self.page.evaluate("location.hash = '/laboratorio'")
        expect(self.page.locator("#lab-project-count")).to_have_text("1")
        self.page.get_by_role("button", name="Monitor revisado").click()
        expect(self.page.locator("#project-test")).to_have_value(
            "Simular dez leituras e conferir o registro."
        )
        self.page.on("dialog", lambda dialog: dialog.accept())
        self.page.locator("#delete-project").click()
        expect(self.page.locator("#lab-project-count")).to_have_text("0")
        self.assertEqual(
            "", self.page.evaluate(
                f"JSON.parse(localStorage.getItem('{STATE_KEY}')).journeys['01_cascavel_z80'].projectId"
            )
        )

    def test_gates_whitespace_legacy_data_and_mobile_layout(self):
        self.open("#/conectar")
        expect(self.page.get_by_role("heading", name="Comece por uma leitura")).to_be_visible()
        self.open("#/conectar?c=01_cascavel_z80")
        expect(self.page.get_by_role("heading", name="Antes, registre sua reflexão")).to_be_visible()
        self.open("#/laboratorio")
        self.page.locator("#new-project").click()
        expect(self.page.get_by_role("heading", name="Comece por uma leitura")).to_be_visible()
        self.open("#/refletir?c=01_cascavel_z80")
        self.page.locator("#reflection").fill("   ")
        self.page.get_by_role("button", name="Salvar e conectar conceitos").click()
        expect(self.page.locator("#reflection")).to_be_visible()
        self.page.locator("#reflection").fill("Uma ideia válida.")
        self.page.get_by_role("button", name="Salvar e conectar conceitos").click()
        for width in (320, 390, 768, 1280):
            self.page.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(self.page.evaluate(
                "() => document.documentElement.scrollWidth <= innerWidth"
            ), f"Horizontal overflow at {width}px")
        self.page.locator('[name="conceptIds"]').nth(0).check()
        self.page.locator("#concept-filter").fill("termo inexistente")
        expect(self.page.locator(".concept-option:visible")).to_have_count(0)
        expect(self.page.locator('[name="conceptIds"]:checked')).to_have_count(1)
        self.page.evaluate("""async () => {
          await UniverseDB.saveProject({ id: 'legacy', name: 'Projeto anterior',
            problem: 'Problema antigo', solution: 'Solução antiga', missionId: 'missao-antiga' });
        }""")
        self.open("#/laboratorio?p=legacy")
        expect(self.page.locator("#project-name")).to_have_value("Projeto anterior")
        self.page.get_by_role("button", name="Salvar alterações").click()
        expect(self.page.locator("#toast")).to_have_text("Projeto atualizado.")
        self.assertEqual("missao-antiga", self.page.evaluate(
            "async () => (await UniverseDB.getProject('legacy')).missionId"
        ))
        self.open("#/desafios")
        expect(self.page.locator("#score-rank")).to_be_visible()
        expect(self.page.locator("#challenge-tracks .challenge-track")).to_have_count(5)
        expect(self.page.locator("#badge-list .badge-item")).to_have_count(6)
        expect(self.page.locator(".primary-nav a[href=\"#/desafios\"]")).to_have_count(1)
        expect(self.page.locator("#challenge-list .challenge-item").first).to_be_visible()

    def test_concepts_and_timeline_pages_are_live(self):
        for rel in ("app/pages/timeline.html", "docs/app/pages/timeline.html",
                    "app/pages/desafios.html", "docs/app/pages/desafios.html"):
            self.assertNotIn("FASE", (ROOT / rel).read_text(encoding="utf-8"))
        self.open("#/conceitos")
        expect(self.page.locator("#concept-categories .concept-category")).to_have_count(5)
        expect(self.page.locator("#concepts-count")).to_contain_text("16 conexões")
        expect(self.page.locator("#concept-node-list .concept-node").first).to_be_visible()
        expect(self.page.locator(".primary-nav a[href=\"#/conceitos\"]")).to_have_count(1)
        self.open("#/timeline")
        expect(self.page.locator("#technology-timeline .timeline-event")).to_have_count(10)
        expect(self.page.locator("#timeline-count")).to_have_text("10 marcos")
        expect(self.page.locator("#timeline-filters button")).to_have_count(7)
        expect(self.page.locator(".primary-nav a[href=\"#/timeline\"]")).to_have_count(1)
        self.page.locator('#timeline-filters button[data-timeline-category="robotica"]').click()
        expect(self.page.locator("#technology-timeline .timeline-event")).to_have_count(1)
        expect(self.page.locator("#timeline-count")).to_have_text("1 marco")

    def test_install_cta_is_honest(self):
        self.open("#/dashboard")
        expect(self.page.locator("#install-cta")).to_be_hidden()
        self.page.evaluate("""() => {
          const event = new Event('beforeinstallprompt', { cancelable: true });
          event.prompt = () => {};
          event.userChoice = Promise.resolve({ outcome: 'dismissed' });
          window.dispatchEvent(event);
        }""")
        expect(self.page.locator("#install-cta")).to_be_visible()
        box = self.page.locator("#install-cta").bounding_box()
        self.assertGreaterEqual(box["height"], 44)
        self.page.locator("#menu-toggle").click()
        self.page.locator("#install-cta").click()
        expect(self.page.locator("#install-cta")).to_be_hidden()
        expect(self.page.locator("#install-cta-status")).to_contain_text("Sem problema")
        self.page.evaluate("""() => {
          const event = new Event('beforeinstallprompt', { cancelable: true });
          event.prompt = () => {};
          event.userChoice = Promise.resolve({ outcome: 'accepted' });
          window.dispatchEvent(event);
        }""")
        expect(self.page.locator("#install-cta")).to_be_visible()
        self.page.locator("#install-cta").click()
        expect(self.page.locator("#install-cta-status")).to_contain_text("tela inicial")
        self.page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
        expect(self.page.locator("#install-cta-status")).to_contain_text("instalado neste aparelho")
        expect(self.page.locator("#install-cta")).to_be_hidden()

    def test_kart_telemetry_mvp_contract(self):
        self.open("#/kart")
        expect(self.page.get_by_role("heading", name="Telemetria de kart")).to_be_visible()
        expect(self.page.locator(".primary-nav a[href=\"#/kart\"]")).to_have_count(1)
        self.assertEqual([], self.page.evaluate("() => Kart.selfTest().failures"))
        self.assertTrue(self.page.evaluate("""() => {
          const serial = document.getElementById('kart-serial-btn');
          return ('serial' in navigator) ? !serial.disabled : /indispon/.test(serial.textContent);
        }"""), "O botao serial diz a verdade sobre o navegador")
        self.page.locator("#kart-sim-btn").click()
        expect(self.page.locator("#kart-received")).not_to_have_text("0", timeout=10000)
        expect(self.page.locator('.kart-mission[data-missao="CAP03_RUIDO_IMU"][data-estado="concluida"]')).to_be_visible(timeout=20000)
        expect(self.page.locator(".kart-mission[data-estado=\"concluida\"]")).to_have_count(4, timeout=20000)
        expect(self.page.locator("#kart-crc")).not_to_have_text("0", timeout=20000)
        expect(self.page.locator("#kart-laps")).to_contain_text("Melhor", timeout=20000)
        expect(self.page.locator("#kart-ack")).to_contain_text("Sessão encerrada", timeout=20000)
        stats = self.page.evaluate("async () => await Kart.replaySoak(12000)")
        self.assertEqual(12000, stats["received"] + stats["crcErrors"], "replay nao pode perder frame")
        self.assertGreater(stats["crcErrors"], 0, "frames podres devem ser contados")
        self.assertEqual(stats["received"], stats["stored"], "cada frame bom tem de estar gravado")
        self.assertEqual(120, stats["ringSize"], "ring buffer fica no tamanho de contrato")
        closed = self.page.evaluate("async () => await Kart.closeSession()")
        self.assertEqual("CLOSED", closed["status"])
        bundle = json.loads(self.page.evaluate("async (id) => await Kart.exportSession(id, 'json')", stats["sessionId"]))
        self.assertEqual(stats["stored"], len(bundle["amostras"]))
        self.assertGreaterEqual(len(bundle["avaliacoes"]), 4)
        self.assertTrue(any(a["passed"] for a in bundle["avaliacoes"]), "ao menos uma missao passou offline")
        csv_a = self.page.evaluate("async (id) => await Kart.exportSession(id, 'csv')", stats["sessionId"])
        csv_b = self.page.evaluate("async (id) => await Kart.exportSession(id, 'csv')", stats["sessionId"])
        self.assertEqual(csv_a, csv_b, "exportacao e deterministica para a mesma sessao")
        self.assertEqual(stats["stored"] + 1, len(csv_a.splitlines()))
        self.assertTrue(csv_a.startswith("seq_ms,recorded_at_utc,rpm,temp_decidegc,batt_mv,ax_mg,ay_mg,az_mg,flags"))
        self.page.reload()
        expect(self.page.locator("#kart-sessions")).to_contain_text("SOAK01", timeout=20000)
        for width in (320, 390):
            self.page.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(self.page.evaluate(
                "() => document.documentElement.scrollWidth <= innerWidth"
            ), f"Overflow horizontal no kart em {width}px")

    def test_z80_lab_contract(self):
        self.open("#/z80")
        expect(self.page.get_by_role("heading", name="Assembly do Z80 ao vivo")).to_be_visible()
        expect(self.page.locator('.primary-nav a[href="#/z80"]')).to_have_count(1)
        self.assertEqual([], self.page.evaluate("() => Z80Lab.selfTest().failures"))
        chapters = json.loads((ROOT / "app" / "data" / "capitulos.json").read_text(encoding="utf-8"))
        chapter_ids = {chapter["id"] for chapter in chapters}
        stage_chapters = self.page.evaluate("() => Z80Lab.LAB_STAGES.map((s) => s.chapterId)")
        self.assertEqual(10, len(stage_chapters))
        self.assertTrue(set(stage_chapters) <= chapter_ids, "trilha aponta capítulo que não existe no livro")
        expect(self.page.locator('.z80-stage[data-estagio="S01_ld_a"] .z80-stage-fala')).to_contain_text("gaveta A")
        expect(self.page.locator("#z80-editor")).to_have_value("LD A,60H\nHALT")
        self.page.locator("#z80-mount").click()
        expect(self.page.locator("#z80-bytes")).to_contain_text("3E 60")
        expect(self.page.locator('.z80-stage[data-estagio="S01_ld_a"]')).to_have_attribute("data-estado", "atual")
        self.page.locator("#z80-run").click()
        expect(self.page.locator("#z80-a")).to_have_text("60H")
        expect(self.page.locator('.z80-stage[data-estagio="S01_ld_a"]')).to_have_attribute("data-estado", "concluida")
        expect(self.page.locator("#z80-msg")).to_contain_text("Estágio 1 concluído")
        progress = self.page.evaluate("() => JSON.parse(localStorage.getItem('universo-rebeldia-z80-v1'))")
        self.assertIn("S01_ld_a", progress["done"])
        self.page.locator("#z80-run").click()
        expect(self.page.locator('.z80-stage[data-estagio="S02_soma_carry"]')).to_have_attribute("data-estado", "atual")
        self.assertEqual(1, self.page.locator('.z80-stage[data-estado="concluida"]').count())
        expect(self.page.locator(".z80-dica")).to_have_count(0, timeout=2000)
        self.page.locator('#z80-stages button[data-dica="S02_soma_carry"]').click()
        expect(self.page.locator(".z80-dica")).to_have_count(3)
        self.page.locator("#z80-editor").fill("FROO A\nHALT")
        self.page.locator("#z80-mount").click()
        expect(self.page.locator("#z80-msg")).to_contain_text("linha 1")
        self.page.reload()
        expect(self.page.locator('.z80-stage[data-estagio="S01_ld_a"]')).to_have_attribute("data-estado", "concluida")
        self.page.locator("#z80-editor").fill("LD A,90H\nADD A,90H\nHALT")
        self.page.locator("#z80-mount").click()
        self.page.locator("#z80-run").click()
        expect(self.page.locator("#z80-a")).to_have_text("20H")
        expect(self.page.locator("#z80-flag-C")).to_have_attribute("data-on", "sim")
        expect(self.page.locator('.z80-stage[data-estagio="S02_soma_carry"]')).to_have_attribute("data-estado", "concluida")
        for width in (320, 390):
            self.page.set_viewport_size({"width": width, "height": 844})
            self.assertTrue(self.page.evaluate(
                "() => document.documentElement.scrollWidth <= innerWidth"
            ), f"Overflow horizontal no z80 em {width}px")

    def test_storage_failures_are_explicit(self):
        self.open("#/refletir?c=01_cascavel_z80")
        self.page.evaluate("""() => {
          Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
        }""")
        self.page.locator("#reflection").fill("Uma reflexão que não cabe no armazenamento.")
        expect(self.page.locator("#reflection-status")).to_contain_text("Não foi possível salvar")
        self.page.get_by_role("button", name="Salvar e conectar conceitos").click()
        expect(self.page.locator("#reflection")).to_be_visible()
        self.page.reload()
        self.page.evaluate("""() => {
          UniverseDB.getProjects = async () => { throw new Error('Storage unavailable'); };
          location.hash = '/laboratorio';
        }""")
        expect(self.page.get_by_role("heading", name="Banco local indisponível")).to_be_visible()

    def test_full_project_creation_without_network(self):
        self.open()
        expect(self.page.locator("#offline-status")).to_have_text(
            "Pronto para usar offline", timeout=20000
        )
        self.context.set_offline(True)
        self.complete_connections()
        self.page.locator("#project-name").fill("Criado sem rede")
        self.page.locator("#project-test").fill("Simular uma leitura.")
        self.page.locator("#project-result").fill("Uma leitura registrada.")
        self.page.get_by_role("button", name="Criar projeto", exact=True).click()
        expect(self.page.locator("#lab-project-count")).to_have_text("1")
        self.page.reload()
        expect(self.page.locator("#project-name")).to_have_value("Criado sem rede")

    def test_all_chapters_fit_small_mobile_screen(self):
        self.page.set_viewport_size({"width": 320, "height": 740})
        chapters = json.loads((ROOT / "app" / "data" / "capitulos.json").read_text(encoding="utf-8"))
        for chapter in chapters:
            self.open(f"#/livro?c={chapter['id']}")
            expect(self.page.locator("#start-reflection")).to_have_attribute(
                "href", f"#/refletir?c={chapter['id']}"
            )
            self.assertTrue(self.page.evaluate(
                "() => document.documentElement.scrollWidth <= innerWidth"
            ), f"Horizontal overflow in {chapter['id']} at 320px")

    def test_download_cta_points_to_official_store(self):
        self.open()
        footer_cta = self.page.locator(".footer-download a")
        expect(footer_cta).to_be_visible()
        expect(footer_cta).to_have_attribute(
            "href", "https://download.caracore.com.br/download.html#rebeldia"
        )
        expect(footer_cta).to_have_attribute("rel", "noopener")
        expect(footer_cta).to_contain_text("loja oficial")
        expect(
            self.page.locator("a.sidebar-cta").filter(has_text="loja oficial")
        ).to_have_attribute(
            "href", "https://download.caracore.com.br/download.html#rebeldia"
        )
        expect(self.page.locator(
            '.download-panel a[href="https://download.caracore.com.br/download.html#rebeldia"]'
        )).to_be_visible()
        pdf_cta = self.page.locator(
            '.download-panel a[href="https://eng.caracore.com.br/romance_instrutivo.pdf"]'
        )
        expect(pdf_cta).to_be_visible()
        expect(pdf_cta).to_contain_text("PDF")
        expect(pdf_cta).to_have_attribute("rel", "noopener")
        expect(self.page.locator("#offline-status")).to_have_text(
            "Pronto para usar offline", timeout=20000
        )
        self.context.set_offline(True)
        self.page.reload()
        expect(self.page.locator(".footer-download a")).to_be_visible()
        expect(self.page.locator(
            '.download-panel a[href="https://eng.caracore.com.br/romance_instrutivo.pdf"]'
        )).to_be_visible()

    def test_offline_cache_is_scoped_and_published_copy_works(self):
        self.open()
        expect(self.page.locator("#offline-status")).to_have_text(
            "Pronto para usar offline", timeout=20000
        )
        self.open(published=True)
        expect(self.page.locator("#offline-status")).to_have_text(
            "Pronto para usar offline", timeout=20000
        )
        names = self.page.evaluate("() => caches.keys()")
        self.assertTrue(any(f"/app/:{CACHE_VERSION}" in name and "/docs/" not in name for name in names))
        self.assertTrue(any(f"/docs/app/:{CACHE_VERSION}" in name for name in names))
        self.context.set_offline(True)
        self.open("#/livro?c=01_cascavel_z80", published=True)
        expect(self.page.locator("#chapter-body")).to_contain_text("Z80")
        self.open("#/livro?c=02_anatomia_z80")
        expect(self.page.locator("#chapter-body")).to_contain_text("Z80")
        response = self.page.goto(f"{self.origin}/app/index.html?source=installed#/dashboard")
        self.assertEqual(200, response.status)
        expect(self.page.locator("#journey-resume")).to_be_visible()


class LinkIntegrityTests(unittest.TestCase):
    STORE = "https://download.caracore.com.br/download.html#rebeldia"
    ECOSYSTEM = "https://www.caracore.com.br/ecosistema.html#roadmap"
    BROKEN_ECOSYSTEM = "https://www.caracore.com.br/ecossistema#roadmap"
    PDF = "https://eng.caracore.com.br/romance_instrutivo.pdf"

    def test_links_download_and_published_mirror(self):
        app_index = (ROOT / "app" / "index.html").read_text(encoding="utf-8")
        site = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
        app_pages = "".join(
            path.read_text(encoding="utf-8")
            for path in sorted((ROOT / "app" / "pages").glob("*.html"))
        )
        generator = (ROOT / "compile_html.py").read_text(encoding="utf-8")
        for name, text in (
            ("app/index.html", app_index),
            ("app/pages", app_pages),
            ("docs/index.html", site),
            ("compile_html.py", generator),
        ):
            self.assertNotIn(self.BROKEN_ECOSYSTEM, text, f"{name} aponta para o ecossistema inexistente")
        self.assertIn(self.ECOSYSTEM, app_index)
        self.assertIn(self.ECOSYSTEM, app_pages)
        self.assertEqual(2, site.count(self.ECOSYSTEM))
        self.assertGreaterEqual(app_index.count(self.STORE), 2)
        self.assertGreaterEqual(site.count(self.STORE), 1)
        self.assertIn(self.PDF, (
            ROOT / "app" / "pages" / "dashboard.html"
        ).read_text(encoding="utf-8"))
        self.assertIn('href="romance_instrutivo.pdf"', site)
        mirror = ROOT / "docs" / "app"
        for rel in (
            "index.html", "service-worker.js", "pages/dashboard.html",
            "pages/laboratorio.html", "pages/kart.html", "pages/z80.html",
            "assets/css/app.css", "assets/js/kart.js", "assets/js/z80.js",
        ):
            self.assertEqual((ROOT / "app" / rel).read_bytes(), (mirror / rel).read_bytes(), rel)

    def test_free_pdf_matches_book_manifest(self):
        pdf = (ROOT / "docs" / "romance_instrutivo.pdf").read_bytes()
        self.assertEqual(19258658, len(pdf))
        self.assertEqual(
            "1c078b985d041cc3480a10a157ad8b08ff1d345c4a4a2dedbbe403966c375744",
            hashlib.sha256(pdf).hexdigest(),
        )
        self.assertEqual(b"179", re.findall(rb"/Count\s+(\d+)", pdf)[-1])


class ServiceWorkerVersionTests(unittest.TestCase):
    def test_cache_version_is_pinned_in_both_service_workers(self):
        pattern = re.compile(r"CACHE_NAME = `\$\{CACHE_PREFIX\}(v\d+)`")
        for rel in ("app/service-worker.js", "docs/app/service-worker.js"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            match = pattern.search(text)
            self.assertIsNotNone(match, f"{rel} sem CACHE_NAME versionado")
            self.assertEqual(CACHE_VERSION, match.group(1), rel)

    def test_skip_waiting_contract_is_present_in_both_surfaces(self):
        for rel in ("app/service-worker.js", "docs/app/service-worker.js"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('event.data?.type === "SKIP_WAITING"', text, rel)
            self.assertIn("self.skipWaiting()", text, rel)
        for rel in ("app/assets/js/app.js", "docs/app/assets/js/app.js"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('postMessage({ type: "SKIP_WAITING" })', text, rel)
            self.assertIn("controllerchange", text, rel)


class MecatronicaMirrorTests(unittest.TestCase):
    """Guarda anti-deriva: o espelho publicado da cerca Tres Dedos bate byte a byte
    com a fonte, e os CTAs da vitrine e da barra lateral apontam para ela."""

    SRC = "pwa-mecatronica"
    MIRROR = "docs/pwa-mecatronica"

    def _source_files(self):
        base = ROOT / self.SRC
        out = []
        for path in sorted(base.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(base)
            if "tests" in rel.parts or "__pycache__" in rel.parts:
                continue
            out.append(rel.as_posix())
        return out

    def test_mirror_matches_source_byte_for_byte(self):
        src = ROOT / self.SRC
        mirror = ROOT / self.MIRROR
        rels = self._source_files()
        self.assertEqual(17, len(rels), f"esperado 17 arquivos na cerca, veio {len(rels)}")
        for rel in rels:
            self.assertTrue((mirror / rel).is_file(), f"espelho sem {rel}")
            self.assertEqual(
                (src / rel).read_bytes(), (mirror / rel).read_bytes(), rel
            )

    def test_mirror_has_no_stray_files(self):
        mirror = ROOT / self.MIRROR
        allowed = set(self._source_files())
        for path in sorted(mirror.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(mirror).as_posix()
            self.assertIn(rel, allowed, f"espelho com arquivo fora da fonte: {rel}")

    def test_ctas_point_to_support_app(self):
        site = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="pwa-mecatronica/"', site)
        self.assertIn("Três Dedos", site)
        for rel in ("app/index.html", "docs/app/index.html"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('href="../pwa-mecatronica/"', text, rel)
            self.assertIn("Três Dedos", text, rel)


class CharacterGalleryTests(unittest.TestCase):
    RETRATOS = (
        "alex-2026.jpg",
        "alex-senior-1986.jpg",
        "alex-senior-2001.jpg",
        "bianchi-2026.jpg",
        "moretti-2001.jpg",
    )

    def test_manifest_matches_both_surfaces(self):
        manifest = json.loads((ROOT / "personagens.json").read_text(encoding="utf-8"))
        self.assertEqual(list(self.RETRATOS), [r["arquivo"] for r in manifest["retratos"]])
        for nome in self.RETRATOS:
            source = ROOT / "imagens" / "personagens" / nome
            mirrored = ROOT / "docs" / "imagens" / "personagens" / nome
            self.assertTrue(source.is_file(), nome)
            self.assertEqual(source.read_bytes(), mirrored.read_bytes(), nome)

    def test_site_gallery_uses_the_five_portraits(self):
        site = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="personagens"', site)
        self.assertEqual(5, site.count('class="character-card"'))
        for nome in self.RETRATOS:
            self.assertIn(f'src="imagens/personagens/{nome}"', site)

    def test_pdf_embeds_the_gallery(self):
        from pypdf import PdfReader
        reader = PdfReader(str(ROOT / "docs" / "romance_instrutivo.pdf"))
        gallery = reader.pages[3:6]
        portraits = [
            image for page in gallery for image in page.images
            if image.image.size == (1024, 1536)
        ]
        self.assertEqual(5, len(portraits))
        self.assertIn("Personagens", gallery[0].extract_text())


class ChapterFigureTests(unittest.TestCase):
    FIGURAS = ("cap2.jpg", "cap13.jpg", "cap13_doca4.jpg")

    def test_new_figures_are_mirrored(self):
        for nome in self.FIGURAS:
            source = ROOT / "imagens" / nome
            mirrored = ROOT / "docs" / "imagens" / nome
            self.assertTrue(source.is_file(), nome)
            self.assertEqual(source.read_bytes(), mirrored.read_bytes(), nome)

    def test_site_uses_new_figures(self):
        site = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
        for nome in self.FIGURAS:
            self.assertIn(f'src="imagens/{nome}"', site)
        self.assertIn('class="chapter-figure"', site)
        self.assertNotIn('src="imagens/cap2.png"', site)
        self.assertNotIn('src="imagens/cap13.png"', site)

    def test_pdf_embeds_new_chapter_figures(self):
        from pypdf import PdfReader
        reader = PdfReader(str(ROOT / "docs" / "romance_instrutivo.pdf"))
        embedded = [len(image.data) for page in reader.pages for image in page.images]
        for nome in self.FIGURAS:
            size = (ROOT / "imagens" / nome).stat().st_size
            self.assertTrue(
                any(abs(candidate - size) < 16384 for candidate in embedded), nome
            )


if __name__ == "__main__":
    unittest.main()
