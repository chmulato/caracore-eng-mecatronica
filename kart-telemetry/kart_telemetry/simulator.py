"""Simulador deterministico de bancada: fluxo $CCK valido + anomalias, sem hardware.

Politica de resiliencia (a mesma da PWA): linha podre fora, sessao inteira intacta.
Modo de uso:
  python kart-telemetry/kart_telemetry/simulator.py --frames 520 --db saida.sqlite
"""
import argparse
import random
import sys
from pathlib import Path

if __package__ in (None, ""):  # executado como arquivo solto, de qualquer pasta
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kart_telemetry import parser, store


def gerar_fluxo(seed=7, passos=520, podre_a_cada=97):
    """Lista de linhas com \\n: frames validos + uma linha com XOR podre a cada
    `podre_a_cada`, janela de queda de tensao e rajada de flags. Mesma seed,
    mesmo fluxo — teste reprodutivel nao depende do relogio."""
    rng = random.Random(seed)
    linhas = []
    for i in range(passos):
        seq_ms = 1000 + i * 50  # 20 Hz
        rpm = 4200 + rng.randint(-150, 150) + (600 if 250 <= i < 320 else 0)
        temp_c = 880 + i + rng.randint(-5, 5)          # decimos de grau
        batt = 12450 - i * 2 + rng.randint(-15, 15)
        if 200 <= i < 212:                              # anomalia: queda de tensao
            batt = 11500 + rng.randint(0, 240)
        flags = 0x04 if 300 <= i < 303 else 0           # rajada: luz de alarme
        linha = parser.montar_frame(
            seq_ms, "TREINO01", rpm, temp_c, batt,
            rng.randint(-300, 300), rng.randint(-800, 800), 1000 + rng.randint(-40, 40), flags)
        if podre_a_cada and (i + 1) % podre_a_cada == 0:
            fim = linha.rstrip("\n")
            ultimo = fim[-1]
            trocado = "0" if ultimo != "0" else "1"     # XOR deslocado por 1 bit
            linha = fim[:-1] + trocado + "\n"
        linhas.append(linha)
    return linhas


def colher(conn, session_id, linhas):
    """Empurra o fluxo pelo parser com a politica de resiliencia do contrato."""
    lote, gravadas, podres = [], 0, 0
    for linha in linhas:
        try:
            lote.append(parser.parse_frame(linha))
        except parser.FrameError:
            podres += 1
            store.incrementar_crc(conn, session_id)
        if len(lote) >= 100:
            gravadas += store.gravar_lote(conn, session_id, lote)
            lote = []
    if lote:
        gravadas += store.gravar_lote(conn, session_id, lote)
    return gravadas, podres


def principal(argv=None):
    ap = argparse.ArgumentParser(description="Fluxo local de frames $CCK para bancada.")
    ap.add_argument("--frames", type=int, default=520)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--db", default="simulacao-telemetria.sqlite")
    args = ap.parse_args(argv)

    linhas = gerar_fluxo(seed=args.seed, passos=args.frames)
    conn = store.abrir(args.db)
    sid = store.iniciar_sessao(conn, "TREINO01", source_port="simulador", sample_rate_hz=20,
                               notes="fluxo deterministico sem hardware")
    gravadas, podres = colher(conn, sid, linhas)
    missao = store.registrar_missao(
        conn, "CAP05_QUEDA_TENSAO",
        {"kind": "queda_tensao", "batt_mv_abaixo_de": 11800, "rpm_acima_de": 0,
         "ou_flags": True, "min_eventos": 1}, chapter_ref="05_sistemas_raiz")
    veredito = store.avaliar_missao(conn, sid, missao)
    store.encerrar_sessao(conn, sid)
    sessao = dict(conn.execute("SELECT crc_errors FROM kart_sessions WHERE id = ?", (sid,)).fetchone())
    conn.close()
    print("frames=%d gravadas=%d podres=%d crc_errors=%d missao=%s passed=%s" % (
        len(linhas), gravadas, podres, sessao["crc_errors"], veredito["missao"], veredito["passed"]))
    return 0 if gravadas and veredito["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(principal())
