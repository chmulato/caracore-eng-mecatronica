"""Camada SQLite do MVP de telemetria: WAL, foreign keys, lotes e regras.

Tudo local: o arquivo .sqlite e do dono, na maquina do dono. Nenhuma tabela
guarda segredo; raw_frame guarda apenas a linha ASCII do enlace.
"""
import csv
import json
import sqlite3
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS kart_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_tag TEXT NOT NULL,
  started_at_utc TEXT NOT NULL,
  ended_at_utc TEXT,
  source_port TEXT,
  sample_rate_hz INTEGER,
  notes TEXT,
  crc_errors INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'aberta'
);
CREATE TABLE IF NOT EXISTS telemetry_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES kart_sessions(id),
  seq_ms INTEGER NOT NULL,
  recorded_at_utc TEXT NOT NULL,
  rpm INTEGER NOT NULL,
  temp_decidegc INTEGER NOT NULL,
  batt_mv INTEGER NOT NULL,
  ax_mg INTEGER NOT NULL,
  ay_mg INTEGER NOT NULL,
  az_mg INTEGER NOT NULL,
  flags INTEGER NOT NULL,
  raw_frame TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_samples_session_seq
  ON telemetry_samples (session_id, seq_ms);
CREATE TABLE IF NOT EXISTS session_markers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES kart_sessions(id),
  seq_ms INTEGER NOT NULL,
  kind TEXT NOT NULL,
  label TEXT,
  created_at_utc TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rebellion_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_ref TEXT,
  title TEXT NOT NULL,
  rule_json TEXT NOT NULL,
  completed_at_utc TEXT
);
CREATE TABLE IF NOT EXISTS mission_evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES kart_sessions(id),
  mission_id INTEGER NOT NULL REFERENCES rebellion_missions(id),
  passed INTEGER NOT NULL,
  summary TEXT,
  evaluated_at_utc TEXT NOT NULL
);
"""


def agora_utc():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def abrir(caminho):
    """Conecta, liga WAL + foreign keys e garante o esquema. Retorna sqlite3.Connection."""
    conn = sqlite3.connect(caminho)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(SCHEMA)
    return conn


def modo_diario(conn):
    return conn.execute("PRAGMA journal_mode").fetchone()[0]


def iniciar_sessao(conn, session_tag, source_port="", sample_rate_hz=20, notes=""):
    cur = conn.execute(
        "INSERT INTO kart_sessions (session_tag, started_at_utc, source_port, sample_rate_hz, notes) "
        "VALUES (?, ?, ?, ?, ?)",
        (session_tag, agora_utc(), source_port, int(sample_rate_hz), notes))
    conn.commit()
    return cur.lastrowid


def encerrar_sessao(conn, session_id, status="encerrada"):
    conn.execute(
        "UPDATE kart_sessions SET ended_at_utc = ?, status = ? WHERE id = ?",
        (agora_utc(), status, session_id))
    conn.commit()


def gravar_lote(conn, session_id, quadros, recorded_at_utc=None):
    """Batch insert de quadros vindos do parser; devolve quantos entraram."""
    carimbo = recorded_at_utc or agora_utc()
    linhas = [
        (session_id, q["seq_ms"], carimbo, q["rpm"], q["temp_c"], q["batt_mv"],
         q["ax_mg"], q["ay_mg"], q["az_mg"], q["flags"], q["raw"])
        for q in quadros
    ]
    conn.executemany(
        "INSERT INTO telemetry_samples (session_id, seq_ms, recorded_at_utc, rpm, temp_decidegc, "
        "batt_mv, ax_mg, ay_mg, az_mg, flags, raw_frame) VALUES (?,?,?,?,?,?,?,?,?,?,?)", linhas)
    conn.commit()
    return len(linhas)


def incrementar_crc(conn, session_id, n=1):
    conn.execute("UPDATE kart_sessions SET crc_errors = crc_errors + ? WHERE id = ?", (int(n), session_id))
    conn.commit()


def adicionar_marcador(conn, session_id, seq_ms, kind, label=""):
    cur = conn.execute(
        "INSERT INTO session_markers (session_id, seq_ms, kind, label, created_at_utc) VALUES (?,?,?,?,?)",
        (session_id, int(seq_ms), kind, label, agora_utc()))
    conn.commit()
    return cur.lastrowid


def registrar_missao(conn, title, rule, chapter_ref=""):
    cur = conn.execute(
        "INSERT INTO rebellion_missions (chapter_ref, title, rule_json) VALUES (?,?,?)",
        (chapter_ref, title, json.dumps(rule, ensure_ascii=False, sort_keys=True)))
    conn.commit()
    return cur.lastrowid


def avaliar_regra(regra, amostras):
    """Avaliacao deterministica de UMA regra sobre as amostras da sessao.

    Tipos:
      'queda_tensao' — evento quando batt_mv < batt_mv_abaixo_de E rpm > rpm_acima_de;
                       com ou_flags=True, flags != 0 tambem conta como evento.
      'flags_evento' — evento quando flags != 0.
    Passa se o numero de eventos >= min_eventos.
    """
    tipo = regra.get("kind")
    min_eventos = int(regra.get("min_eventos", 1))
    eventos = []
    for a in amostras:
        if tipo == "queda_tensao":
            queda = a["batt_mv"] < int(regra.get("batt_mv_abaixo_de", 11800)) and a["rpm"] > int(regra.get("rpm_acima_de", 0))
            hit = queda or (bool(regra.get("ou_flags")) and a["flags"] != 0)
        elif tipo == "flags_evento":
            hit = a["flags"] != 0
        else:
            raise ValueError("regra sem tipo conhecido: " + repr(tipo))
        if hit:
            eventos.append(a["seq_ms"])
    passed = len(eventos) >= min_eventos
    resumo = {
        "regra": tipo,
        "amostras": len(amostras),
        "eventos": len(eventos),
        "min_eventos": min_eventos,
        "primeiros_seq_ms": eventos[:5],
    }
    return passed, resumo


def avaliar_missao(conn, session_id, mission_id, concluir=True):
    amostras = [dict(r) for r in conn.execute(
        "SELECT seq_ms, rpm, temp_decidegc, batt_mv, ax_mg, ay_mg, az_mg, flags "
        "FROM telemetry_samples WHERE session_id = ? ORDER BY seq_ms", (session_id,))]
    missao = conn.execute("SELECT * FROM rebellion_missions WHERE id = ?", (mission_id,)).fetchone()
    if missao is None:
        raise ValueError("missao inexistente: " + str(mission_id))
    regra = json.loads(missao["rule_json"])
    passed, resumo = avaliar_regra(regra, amostras)
    conn.execute(
        "INSERT INTO mission_evaluations (session_id, mission_id, passed, summary, evaluated_at_utc) "
        "VALUES (?,?,?,?,?)",
        (session_id, mission_id, 1 if passed else 0, json.dumps(resumo, ensure_ascii=False), agora_utc()))
    if passed and concluir and missao["completed_at_utc"] is None:
        conn.execute("UPDATE rebellion_missions SET completed_at_utc = ? WHERE id = ?", (agora_utc(), mission_id))
    conn.commit()
    return {"passed": passed, "resumo": resumo, "missao": missao["title"]}


def exportar_snapshot(conn, session_id, caminho_json, caminho_csv):
    """Snapshot local da sessao em JSON (tudo) e CSV (so as amostras)."""
    sessao = dict(conn.execute("SELECT * FROM kart_sessions WHERE id = ?", (session_id,)).fetchone())
    amostras = [dict(r) for r in conn.execute(
        "SELECT * FROM telemetry_samples WHERE session_id = ? ORDER BY seq_ms", (session_id,))]
    marcadores = [dict(r) for r in conn.execute(
        "SELECT * FROM session_markers WHERE session_id = ? ORDER BY seq_ms", (session_id,))]
    avaliacoes = [dict(r) for r in conn.execute(
        "SELECT * FROM mission_evaluations WHERE session_id = ?", (session_id,))]
    snapshot = {
        "sessao": sessao,
        "amostras": amostras,
        "marcadores": marcadores,
        "avaliacoes": avaliacoes,
        "exportado_em_utc": agora_utc(),
    }
    with open(caminho_json, "w", encoding="utf-8", newline="\n") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=1)
    colunas = ("id", "seq_ms", "recorded_at_utc", "rpm", "temp_decidegc", "batt_mv",
               "ax_mg", "ay_mg", "az_mg", "flags", "raw_frame")
    with open(caminho_csv, "w", encoding="utf-8", newline="") as f:
        escritor = csv.DictWriter(f, fieldnames=colunas, extrasaction="ignore", lineterminator="\n")
        escritor.writeheader()
        for a in amostras:
            escritor.writerow(a)
    return {"json": snapshot, "csv_linhas": len(amostras)}
