"""Testes do MVP de telemetria $CCK + SQLite WAL (so stdlib).

Rodar da raiz do repositorio:
  python -m unittest discover -s kart-telemetry/tests -v
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kart_telemetry import parser, simulator, store  # noqa: E402


class TestParser(unittest.TestCase):
    def test_vetores_xor_do_contrato(self):
        corpo, crc = parser.VETOR_XOR_CONTRATO
        self.assertEqual(parser.para_hex(parser.xor_checksum(corpo)), crc)
        corpo_p, crc_p = parser.VETOR_XOR_PONG
        self.assertEqual(parser.xor_checksum(corpo_p), int(crc_p, 16))

    def test_frame_valido_do_contrato(self):
        linha = "$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*43\n"
        q = parser.parse_frame(linha)
        self.assertEqual(q["seq_ms"], 1000)
        self.assertEqual(q["session_tag"], "TREINO01")
        self.assertEqual(q["rpm"], 4500)
        self.assertEqual(q["temp_c"], 945)
        self.assertEqual(q["batt_mv"], 12480)
        self.assertEqual((q["ax_mg"], q["ay_mg"], q["az_mg"]), (120, -340, 1010))
        self.assertEqual(q["flags"], 0)
        self.assertEqual(q["raw"], linha.rstrip("\n"))

    def test_ida_e_volta_montar_parse(self):
        linha = parser.montar_frame(91500, "CORRIDA2", 7300, 1013, 11990, -250, 640, 987, 0x1A)
        q = parser.parse_frame(linha)
        self.assertEqual(q["seq_ms"], 91500)
        self.assertEqual(q["flags"], 0x1A)
        self.assertEqual(q["batt_mv"], 11990)

    def test_xor_errado_descartado(self):
        with self.assertRaises(parser.FrameError) as ctx:
            parser.parse_frame("$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*44\n")
        self.assertEqual(ctx.exception.motivo, "crc")

    def test_frame_truncado_descartado(self):
        corpo = "CCK,1000,TREINO01,4500,945,12480,120,-340,1010"  # sem o campo flags
        linha = "$" + corpo + "*" + parser.para_hex(parser.xor_checksum(corpo)) + "\n"
        with self.assertRaises(parser.FrameError) as ctx:
            parser.parse_frame(linha)
        self.assertEqual(ctx.exception.motivo, "campos")

    def test_seq_nao_numerico_prefixo_e_sem_checksum(self):
        corpo = "CCK,abc,TREINO01,4500,945,12480,120,-340,1010,00"
        ruim = "$" + corpo + "*" + parser.para_hex(parser.xor_checksum(corpo)) + "\n"
        with self.assertRaises(parser.FrameError) as ctx:
            parser.parse_frame(ruim)
        self.assertEqual(ctx.exception.motivo, "numeros")
        sem_estrela = "$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00\n"
        with self.assertRaises(parser.FrameError) as ctx2:
            parser.parse_frame(sem_estrela)
        self.assertEqual(ctx2.exception.motivo, "checksum")
        corpo_x = "XCK,1000,TREINO01,4500,945,12480,120,-340,1010,00"
        com_x = "$" + corpo_x + "*" + parser.para_hex(parser.xor_checksum(corpo_x)) + "\n"
        with self.assertRaises(parser.FrameError) as ctx3:
            parser.parse_frame(com_x)
        self.assertEqual(ctx3.exception.motivo, "prefixo")

    def test_pong_e_ack_sao_aceitos_como_no_motor_js(self):
        pong = parser.parse_frame("$CCK,PONG*71\n")
        self.assertEqual(pong["tipo"], "PONG")
        self.assertEqual(pong["raw"], "$CCK,PONG*71")
        ack = parser.parse_frame("> MARK,VOLTA1 OK\n")
        self.assertEqual(ack["tipo"], "ACK")
        self.assertEqual(ack["texto"], "MARK,VOLTA1 OK")

    def test_motivos_de_rejeicao_batem_com_o_motor_js(self):
        def linha_de(corpo):
            return "$" + corpo + "*" + parser.para_hex(parser.xor_checksum(corpo)) + "\n"
        casos = [
            ("CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*43", "prefixo"),
            ("$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00", "checksum"),
            ("$CCK,1000,TRE!NO,4500,945,12480,120,-340,1010,00*2A", "campos"),
            ("$CCK,1000,TRE!NO,4500,945,12480,120,-340,1010,00*2a", "crc"),
            (linha_de("CCK,123456789012,TREINO01,4500,945,12480,120,-340,1010,00"), "numeros"),
            (linha_de("CCK,1000,TREINO01,1234567890,945,12480,120,-340,1010,00"), "numeros"),
            (linha_de("CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00000"), "numeros"),
            (linha_de("CCK,1000,TREINO01,4500,945,12480,120,-340,1010,0a"), "numeros"),
            ("1783920183452,4123.5,13.9,0.0", "prefixo"),
        ]
        for linha, motivo in casos:
            with self.assertRaises(parser.FrameError, msg=linha) as ctx:
                parser.parse_frame(linha)
            self.assertEqual(ctx.exception.motivo, motivo, linha)


class TestStore(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.db = os.path.join(self.dir.name, "telemetria.sqlite")
        self.conn = store.abrir(self.db)

    def tearDown(self):
        self.conn.close()
        self.dir.cleanup()

    def test_wal_ligado_e_indice_presente(self):
        self.assertEqual(store.modo_diario(self.conn).lower(), "wal")
        nomes = {r["name"] for r in self.conn.execute(
            "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='telemetry_samples'")}
        self.assertIn("idx_samples_session_seq", nomes)

    def test_foreign_keys_apitam(self):
        quadro = parser.parse_frame(parser.montar_frame(50, "X", 100, 900, 12000, 0, 0, 1000))
        with self.assertRaises(Exception):
            store.gravar_lote(self.conn, 999, [quadro])  # sessao inexistente

    def test_lote_e_crc_errors(self):
        sid = store.iniciar_sessao(self.conn, "TREINO01", sample_rate_hz=20)
        quadros = [parser.parse_frame(l) for l in simulator.gerar_fluxo(seed=7, passos=250, podre_a_cada=0)]
        self.assertEqual(store.gravar_lote(self.conn, sid, quadros), 250)
        store.incrementar_crc(self.conn, sid, 3)
        sessao = dict(self.conn.execute("SELECT * FROM kart_sessions WHERE id=?", (sid,)).fetchone())
        self.assertEqual(sessao["crc_errors"], 3)
        contagem = self.conn.execute(
            "SELECT COUNT(*) FROM telemetry_samples WHERE session_id=?", (sid,)).fetchone()[0]
        self.assertEqual(contagem, 250)

    def test_resiliencia_fluxo_podre_nao_aborta_sessao(self):
        sid = store.iniciar_sessao(self.conn, "TREINO01")
        linhas = simulator.gerar_fluxo(seed=7, passos=520, podre_a_cada=97)
        gravadas, podres = simulator.colher(self.conn, sid, linhas)
        self.assertEqual(gravadas, 520 - podres)
        self.assertGreaterEqual(podres, 5)
        sessao = dict(self.conn.execute("SELECT crc_errors FROM kart_sessions WHERE id=?", (sid,)).fetchone())
        self.assertEqual(sessao["crc_errors"], podres)


class TestMissao(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conn = store.abrir(os.path.join(self.dir.name, "m.sqlite"))
        self.sid = store.iniciar_sessao(self.conn, "TREINO01")

    def tearDown(self):
        self.conn.close()
        self.dir.cleanup()

    def _encher(self, linhas):
        gravadas, podres = simulator.colher(self.conn, self.sid, linhas)
        return gravadas, podres

    def test_missao_queda_tensao_aprova(self):
        self._encher(simulator.gerar_fluxo(seed=7, passos=520, podre_a_cada=97))
        mid = store.registrar_missao(
            self.conn, "CAP05_QUEDA_TENSAO",
            {"kind": "queda_tensao", "batt_mv_abaixo_de": 11800, "rpm_acima_de": 0,
             "ou_flags": True, "min_eventos": 1}, chapter_ref="05_sistemas_raiz")
        veredito = store.avaliar_missao(self.conn, self.sid, mid)
        self.assertTrue(veredito["passed"])
        linha = dict(self.conn.execute(
            "SELECT * FROM mission_evaluations WHERE session_id=? AND mission_id=?",
            (self.sid, mid)).fetchone())
        self.assertEqual(linha["passed"], 1)
        resumo = json.loads(linha["summary"])
        self.assertGreaterEqual(resumo["eventos"], 1)

    def test_sessao_limpa_reprova_a_mesma_regra(self):
        limpas = [parser.montar_frame(1000 + i * 50, "TREINO01", 3000, 900, 12400, 0, 0, 1000, 0)
                  for i in range(60)]
        self._encher(limpas)
        mid = store.registrar_missao(
            self.conn, "CAP05_QUEDA_TENSAO",
            {"kind": "queda_tensao", "batt_mv_abaixo_de": 11800, "rpm_acima_de": 0, "min_eventos": 1})
        veredito = store.avaliar_missao(self.conn, self.sid, mid)
        self.assertFalse(veredito["passed"])


class TestExport(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conn = store.abrir(os.path.join(self.dir.name, "e.sqlite"))
        self.sid = store.iniciar_sessao(self.conn, "TREINO01")
        simulator.colher(self.conn, self.sid, simulator.gerar_fluxo(seed=7, passos=300, podre_a_cada=0))
        store.adicionar_marcador(self.conn, self.sid, 11000, "volta", "Volta rapida")

    def tearDown(self):
        self.conn.close()
        self.dir.cleanup()

    def test_snapshot_json_e_csv(self):
        caminho_json = os.path.join(self.dir.name, "snapshot.json")
        caminho_csv = os.path.join(self.dir.name, "amostras.csv")
        saida = store.exportar_snapshot(self.conn, self.sid, caminho_json, caminho_csv)
        with open(caminho_json, encoding="utf-8") as f:
            doc = json.load(f)
        self.assertEqual(len(doc["amostras"]), 300)
        self.assertEqual(len(doc["marcadores"]), 1)
        self.assertEqual(doc["sessao"]["session_tag"], "TREINO01")
        with open(caminho_csv, encoding="utf-8", newline="") as f:
            linhas = f.read().splitlines()
        self.assertEqual(linhas[0], "id,seq_ms,recorded_at_utc,rpm,temp_decidegc,batt_mv,"
                                    "ax_mg,ay_mg,az_mg,flags,raw_frame")
        self.assertEqual(len(linhas), 1 + 300)
        self.assertEqual(saida["csv_linhas"], 300)


class TestSimuladorDeterminismo(unittest.TestCase):
    def test_mesma_seed_mesmo_fluxo(self):
        self.assertEqual(simulator.gerar_fluxo(seed=7, passos=120),
                         simulator.gerar_fluxo(seed=7, passos=120))
        self.assertNotEqual(simulator.gerar_fluxo(seed=7, passos=120),
                            simulator.gerar_fluxo(seed=8, passos=120))

    def test_cli_principal_grava_e_aprova(self):
        with tempfile.TemporaryDirectory() as d:
            db = os.path.join(d, "cli.sqlite")
            rc = simulator.principal(["--frames", "300", "--db", db])
            self.assertEqual(rc, 0)
            conn = store.abrir(db)
            sessao = dict(conn.execute("SELECT * FROM kart_sessions").fetchone())
            self.assertEqual(sessao["status"], "encerrada")
            self.assertGreater(sessao["crc_errors"], 0)
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
