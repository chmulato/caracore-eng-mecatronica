/* Telemetria de kart — Modo Rebeldia.
   Contrato CCK (frames ASCII + XOR), simulador determinístico, sessões em
   IndexedDB com o mesmo formato lógico do esquema SQLite da bancada, motor de
   missões avaliadas offline e exportação JSON/CSV. Sem dependências externas. */
((global) => {
  "use strict";

  const DB_NAME = "universo-rebeldia-kart";
  const DB_VERSION = 1;
  const BATCH_SAMPLES = 100;
  const BATCH_MS = 250;
  const RING_SIZE = 120;

  const MISSION_SEEDS = [
    {
      id: "CAP03_RUIDO_IMU", chapterId: "03_logica_do_bit", chapterLabel: "Cap. 3 — A Lógica do Bit",
      title: "Ruído no eixo lateral", missao: "Identificar pico de ruído no IMU em curva e correlacionar com falha de leitura do encoder.",
      hint: "12 amostras seguidas com |aceleração lateral| acima de 1,6 g.",
      rule: { mode: "window", count: 12, all: [{ field: "ayMg", op: "abs>", value: 1600 }] }
    },
    {
      id: "CAP05_QUEDA_TENSAO", chapterId: "05_sistemas_raiz", chapterLabel: "Cap. 5 — Sistemas Operacionais Raiz",
      title: "Queda de tensão sob carga", missao: "Flagar brownout: rotação alta com bateria abaixo de 11,6 V pode resetar o micro por falta de energia.",
      hint: "8 amostras seguidas com RPM acima de 2.500 e bateria abaixo de 11,6 V.",
      rule: { mode: "window", count: 8, all: [{ field: "rpm", op: ">", value: 2500 }, { field: "battMv", op: "<", value: 11600 }] }
    },
    {
      id: "CAP08_SUPERAQUECIMENTO", chapterId: "08_cerebro_do_robo", chapterLabel: "Cap. 8 — O Cérebro do Robô",
      title: "Superaquecimento em volta", missao: "Registrar thermal throttling: temperatura sustentada da cabeça do motor acima de 102 °C.",
      hint: "25 amostras seguidas com temperatura acima de 102,0 °C.",
      rule: { mode: "window", count: 25, all: [{ field: "tempDecidegc", op: ">", value: 1020 }] }
    },
    {
      id: "CAP13_PONTE_H", chapterId: "13_rebeldia_mecatronica", chapterLabel: "Cap. 13 — A Rebeldia da Mecatrônica",
      title: "Saturação na inversão", missao: "Capturar a leitura inválida da IMU logo após a inversão da ponte H na marcha a ré.",
      hint: "Pelo menos 1 amostra com o bit 0x04 (saturação da IMU) armado.",
      rule: { mode: "any", count: 1, all: [{ field: "flags", op: "bit", value: 4 }] }
    }
  ];

  function xorChecksum(body) {
    let checksum = 0;
    for (let index = 0; index < body.length; index += 1) checksum ^= body.charCodeAt(index) & 0x7f;
    return checksum;
  }

  function toHex(byte) {
    return byte.toString(16).toUpperCase().padStart(2, "0");
  }

  function formatFrame(body) {
    return `$${body}*${toHex(xorChecksum(body))}`;
  }

  function parseFrame(line) {
    const text = String(line).replace(/[\r\n]+$/, "");
    if (text.startsWith(">")) return { ok: true, frame: { type: "ACK", text: text.slice(1).trim() } };
    if (!text.startsWith("$")) return { ok: false, error: "prefixo" };
    const star = text.lastIndexOf("*");
    if (star <= 1) return { ok: false, error: "checksum" };
    const body = text.slice(1, star);
    const crc = text.slice(star + 1);
    if (!/^[0-9A-F]{2}$/.test(crc) || toHex(xorChecksum(body)) !== crc) return { ok: false, error: "crc" };
    const fields = body.split(",");
    if (fields[0] !== "CCK") return { ok: false, error: "prefixo" };
    if (fields.length === 2 && fields[1] === "PONG") return { ok: true, frame: { type: "PONG" } };
    if (fields.length !== 10) return { ok: false, error: "campos" };
    const [, seqRaw, tag, rpm, temp, batt, ax, ay, az, flags] = fields;
    if (!/^\d{1,10}$/.test(seqRaw)) return { ok: false, error: "numeros" };
    if (!/^[A-Za-z0-9_-]{1,16}$/.test(tag)) return { ok: false, error: "campos" };
    const numbers = [rpm, temp, batt, ax, ay, az].map((value) => (/^-?\d{1,9}$/.test(value) ? Number(value) : NaN));
    if (numbers.some(Number.isNaN)) return { ok: false, error: "numeros" };
    if (!/^[0-9A-F]{1,4}$/.test(flags)) return { ok: false, error: "numeros" };
    return {
      ok: true,
      frame: {
        type: "TELEMETRIA", seqMs: Number(seqRaw), tag, rpm: numbers[0], tempDecidegc: numbers[1],
        battMv: numbers[2], axMg: numbers[3], ayMg: numbers[4], azMg: numbers[5], flags: parseInt(flags, 16)
      }
    };
  }

  function testCond(sample, cond) {
    if (cond.op === "bit") return (sample.flags & cond.value) === cond.value;
    const value = sample[cond.field];
    if (typeof value !== "number") return false;
    switch (cond.op) {
      case ">": return value > cond.value;
      case ">=": return value >= cond.value;
      case "<": return value < cond.value;
      case "<=": return value <= cond.value;
      case "abs>": return Math.abs(value) > cond.value;
      case "abs>=": return Math.abs(value) >= cond.value;
      default: return false;
    }
  }

  function evalMission(mission, samples) {
    const rule = typeof mission.rule === "string" ? JSON.parse(mission.rule) : mission.rule;
    const matches = (sample) => rule.all.every((cond) => testCond(sample, cond));
    let streak = 0;
    let streakStart = null;
    for (const sample of samples) {
      if (matches(sample)) {
        if (streak === 0) streakStart = sample.seqMs;
        streak += 1;
        if (rule.mode === "any" && streak >= rule.count) {
          return { passed: true, summary: `${mission.title}: gatilho em seq ${sample.seqMs} ms.` };
        }
        if (rule.mode === "window" && streak >= rule.count) {
          return { passed: true, summary: `${mission.title}: ${rule.count} amostras seguidas a partir de seq ${streakStart} ms.` };
        }
      } else {
        streak = 0;
      }
    }
    return { passed: false, summary: `${mission.title}: gatilho não completado (${samples.length} amostras analisadas).` };
  }

  function telemetryBody(seqMs, tag, values) {
    return `CCK,${seqMs},${tag},${values.rpm},${values.tempDecidegc},${values.battMv},`
      + `${values.axMg},${values.ayMg},${values.azMg},${toHex(values.flags).padStart(2, "0")}`;
  }

  function createSimulator(seed = 7) {
    let state = seed >>> 0 || 1;
    let index = 0;
    const rng = () => {
      state ^= state << 13; state >>>= 0;
      state ^= state >>> 17;
      state ^= state << 5; state >>>= 0;
      return state / 0xffffffff;
    };
    const noise = (span) => Math.round((rng() - 0.5) * 2 * span);
    return {
      totalSteps: 520,
      step() {
        if (index >= this.totalSteps) return null;
        const i = index;
        index += 1;
        let rpm = 3200 + Math.round(2200 * Math.sin(i / 40)) + noise(120);
        let tempDecidegc = 900 + Math.min(i, 280) + noise(6);
        let battMv = 12420 - Math.round(i / 8) + noise(40);
        let axMg = Math.round(200 * Math.sin(i / 25)) + noise(80);
        let ayMg = noise(140);
        let azMg = 1000 + noise(60);
        let flags = 0;
        if (i >= 100 && i <= 132) { rpm = 3400; battMv = 11450 + noise(30); }
        if (i >= 200 && i <= 262) tempDecidegc = 1030 + noise(8);
        if (i >= 300 && i <= 316) ayMg = 2000 + noise(60);
        if (i === 400) { axMg = -2100; flags = 4; }
        const seqMs = i * 50;
        const body = telemetryBody(seqMs, "TREINO01", { rpm, tempDecidegc, battMv, axMg, ayMg, azMg, flags });
        let line = formatFrame(body);
        if (i % 97 === 50) line = `${line.slice(0, -2)}FF`;
        return { line, marker: i % 120 === 119 ? `Volta ${Math.floor(i / 120) + 1}` : null, seqMs };
      },
      reset() { index = 0; }
    };
  }

  function createReplay(count = 12000) {
    let index = 0;
    return {
      step() {
        if (index >= count) return null;
        const i = index;
        index += 1;
        const values = {
          rpm: 4000 + (i % 100) * 10 + (i % 7) - 3,
          tempDecidegc: 900 + (i % 140),
          battMv: 12400 - (i % 60),
          axMg: (i % 50) - 25,
          ayMg: (i % 80) - 40,
          azMg: 1000 + (i % 9) - 4,
          flags: i % 1009 === 7 ? 4 : 0
        };
        let line = formatFrame(telemetryBody(i * 50, "SOAK01", values));
        if (i % 97 === 50) line = `${line.slice(0, -2)}EE`;
        return { line, seqMs: i * 50 };
      }
    };
  }

  /* ------- IndexedDB: mesmo formato lógico do esquema SQLite da bancada ------- */

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("sessions")) db.createObjectStore("sessions", { keyPath: "id", autoIncrement: true });
        if (!db.objectStoreNames.contains("samples")) {
          const samples = db.createObjectStore("samples", { keyPath: "id", autoIncrement: true });
          samples.createIndex("by-session-seq", ["sessionId", "seqMs"], { unique: false });
        }
        if (!db.objectStoreNames.contains("markers")) {
          db.createObjectStore("markers", { keyPath: "id", autoIncrement: true }).createIndex("by-session", "sessionId", { unique: false });
        }
        if (!db.objectStoreNames.contains("missions")) db.createObjectStore("missions", { keyPath: "id" });
        if (!db.objectStoreNames.contains("evaluations")) {
          db.createObjectStore("evaluations", { keyPath: "id", autoIncrement: true }).createIndex("by-session", "sessionId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function putAll(db, storeName, rows) {
    return new Promise((resolve, reject) => {
      if (!rows.length) { resolve(); return; }
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      for (const row of rows) store.put(row);
    });
  }

  function addRow(db, storeName, row) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const request = transaction.objectStore(storeName).add(row);
      request.onsuccess = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function getOne(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function listByIndex(db, storeName, indexName, query) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName);
      const results = [];
      const cursorRequest = transaction.objectStore(storeName).index(indexName).openCursor(query);
      cursorRequest.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) { results.push(cursor.value); cursor.continue(); }
      };
      transaction.oncomplete = () => resolve(results);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function listAll(db, storeName) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName);
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function sessionRange(sessionId) {
    return IDBKeyRange.bound([sessionId, -Infinity], [sessionId, Infinity]);
  }

  async function seedMissions(db) {
    for (const mission of MISSION_SEEDS) {
      const existing = await getOne(db, "missions", mission.id);
      if (!existing) {
        await putAll(db, "missions", [{
          id: mission.id, chapterId: mission.chapterId, chapterRef: mission.chapterLabel,
          title: mission.title, description: mission.missao, ruleJson: JSON.stringify(mission.rule), completedAtUtc: null
        }]);
      }
    }
  }

  function toCsv(rows, header) {
    return [header, ...rows].join("\r\n");
  }

  function samplesCsv(samples) {
    return toCsv(
      samples.map((row) => [row.seqMs, row.recordedAtUtc, row.rpm, row.tempDecidegc, row.battMv,
        row.axMg, row.ayMg, row.azMg, row.flags].join(",")),
      "seq_ms,recorded_at_utc,rpm,temp_decidegc,batt_mv,ax_mg,ay_mg,az_mg,flags"
    );
  }

  function bundleJson(session, samples, markers, evaluations, missions) {
    return JSON.stringify({
      formato: "universo-rebeldia-kart", versao: 1, exportadoEmUtc: new Date().toISOString(),
      sessao: session, amostras: samples, marcadores: markers, avaliacoes: evaluations,
      missoes: missions.map((mission) => ({
        id: mission.id, titulo: mission.title, concluida: Boolean(mission.completedAtUtc)
      }))
    }, null, 2);
  }

  async function readBundle(db, sessionId) {
    const session = await getOne(db, "sessions", sessionId);
    const samples = await listByIndex(db, "samples", "by-session-seq", sessionRange(sessionId));
    const markers = await listByIndex(db, "markers", "by-session", sessionId);
    const evaluations = await listByIndex(db, "evaluations", "by-session", sessionId);
    const missions = await listAll(db, "missions");
    return { session, samples, markers, evaluations, missions };
  }

  /* ------------------------------- painel ------------------------------- */

  const ui = {
    db: null, session: null, pending: [], flushTimer: 0, tickTimer: 0, mode: "ocioso",
    simulator: null, replay: null, ring: [], crcErrors: 0, received: 0, laps: [],
    streaks: new Map(), completed: new Set(), port: null, streamReader: null,
    lastPaintMs: 0, lastSeq: null, painting: true, acks: []
  };

  const $ = (id) => document.getElementById(id);
  const setText = (id, value) => { const el = $(id); if (el) el.textContent = value; };

  function paintGauges(frame) {
    setText("kart-rpm", String(frame.rpm));
    setText("kart-temp", (frame.tempDecidegc / 10).toFixed(1));
    setText("kart-batt", (frame.battMv / 1000).toFixed(2));
    setText("kart-ax", String(frame.axMg));
    setText("kart-ay", String(frame.ayMg));
    setText("kart-az", String(frame.azMg));
    bar("kart-rpm-bar", frame.rpm, 0, 9500);
    bar("kart-temp-bar", frame.tempDecidegc, 600, 1200);
    bar("kart-batt-bar", frame.battMv, 11000, 12800);
  }

  function bar(id, value, min, max) {
    const fill = $(id);
    if (!fill) return;
    fill.style.width = `${Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)).toFixed(1)}%`;
  }

  function paintCounters() {
    setText("kart-received", String(ui.received));
    setText("kart-crc", String(ui.crcErrors));
    setText("kart-seq", ui.lastSeq === null ? "—" : String(ui.lastSeq));
    setText("kart-mode", { ocioso: "ocioso", simulador: "simulador", serial: "porta serial", replay: "replay" }[ui.mode]);
    const elapsedMs = (Date.now() - ui.startedAtMs) || 0;
    setText("kart-hz", elapsedMs > 800 ? (ui.received / (elapsedMs / 1000)).toFixed(1) : "—");
  }

  function paintLaps() {
    if (ui.laps.length < 2) {
      setText("kart-laps", ui.laps.length ? "1 volta marcada — falte uma segunda para sair o delta." : "Nenhuma volta marcada.");
      return;
    }
    const durations = [];
    for (let i = 1; i < ui.laps.length; i += 1) durations.push(ui.laps[i] - ui.laps[i - 1]);
    const last = durations[durations.length - 1];
    const best = Math.min(...durations);
    setText("kart-laps", `Última volta: ${(last / 1000).toFixed(2)} s · Melhor: ${(best / 1000).toFixed(2)} s · Delta: ${((last - best) / 1000).toFixed(2)} s`);
  }

  function paintMissions() {
    const list = $("kart-missions");
    if (!list) return;
    list.innerHTML = MISSION_SEEDS.map((mission) => `
      <li class="kart-mission" data-missao="${mission.id}" data-estado="${ui.completed.has(mission.id) ? "concluida" : "aguardando"}">
        <div><strong>${mission.title}</strong><p>${mission.hint}</p><p class="kart-mission-liga">${mission.chapterLabel}</p></div>
        <div class="kart-mission-side">
          <span class="kart-mission-estado">${ui.completed.has(mission.id) ? "Concluída" : "Aguardando"}</span>
          <a class="text-link" href="#/livro?c=${mission.chapterId}">abrir capítulo</a>
        </div>
      </li>`).join("");
  }

  async function paintSessions() {
    const list = $("kart-sessions");
    if (!list || !ui.db) return;
    const sessions = (await listAll(ui.db, "sessions")).slice(-6).reverse();
    const rows = [];
    for (const row of sessions) {
      const stored = await listByIndex(ui.db, "samples", "by-session-seq", sessionRange(row.id));
      rows.push(`<li><strong>${row.sessionTag}</strong> · ${row.status === "CLOSED" ? "encerrada" : "aberta"} · ${stored.length} amostras · ${row.crcErrors} descartes por CRC</li>`);
    }
    list.innerHTML = rows.length ? rows.join("") : "<li>Nenhuma sessão gravada ainda.</li>";
  }

  function ingest(line, options = {}) {
    const parsed = parseFrame(line);
    if (!parsed.ok) {
      ui.crcErrors += 1;
      if (ui.session) ui.session.crcErrors = ui.crcErrors;
      paintCounters();
      return null;
    }
    if (parsed.frame.type !== "TELEMETRIA") {
      if (parsed.frame.type === "PONG") setText("kart-ack", "O micro respondeu PING com PONG.");
      if (parsed.frame.type === "ACK") { ui.acks.push(parsed.frame.text); setText("kart-ack", parsed.frame.text); }
      return parsed.frame;
    }
    const frame = parsed.frame;
    const recordedAtUtc = new Date().toISOString();
    ui.received += 1;
    ui.lastSeq = frame.seqMs;
    if (ui.session) ui.session.received = ui.received;
    ui.ring.push({ ...frame, seqMs: frame.seqMs, recordedAtUtc });
    if (ui.ring.length > RING_SIZE) ui.ring.shift();
    ui.pending.push({
      sessionId: ui.session.id, seqMs: frame.seqMs, recordedAtUtc,
      rpm: frame.rpm, tempDecidegc: frame.tempDecidegc, battMv: frame.battMv,
      axMg: frame.axMg, ayMg: frame.ayMg, azMg: frame.azMg, flags: frame.flags, rawFrame: line
    });
    advanceMissions(frame);
    if (ui.painting && !options.quiet) {
      const now = Date.now();
      if (now - ui.lastPaintMs >= 50) { ui.lastPaintMs = now; paintGauges(frame); paintCounters(); }
    }
    if (ui.pending.length >= BATCH_SAMPLES) flushPending();
    return frame;
  }

  function flushPending() {
    if (!ui.pending.length || !ui.db) return Promise.resolve();
    const rows = ui.pending;
    ui.pending = [];
    return putAll(ui.db, "samples", rows).catch(() => { ui.pending = rows.concat(ui.pending); });
  }

  async function persistSession() {
    if (!ui.session || !ui.db) return;
    await putAll(ui.db, "sessions", [ui.session]);
  }

  function advanceMissions(frame) {
    for (const mission of MISSION_SEEDS) {
      if (ui.completed.has(mission.id)) continue;
      const ok = mission.rule.all.every((cond) => testCond(frame, cond));
      const streak = ok ? (ui.streaks.get(mission.id) || 0) + 1 : 0;
      ui.streaks.set(mission.id, streak);
      if (ok && (mission.rule.mode === "any" || streak >= mission.rule.count)) completeMission(mission, frame.seqMs);
    }
  }

  function completeMission(mission, seqMs) {
    ui.completed.add(mission.id);
    const evaluatedAtUtc = new Date().toISOString();
    putAll(ui.db, "missions", [{
      id: mission.id, chapterId: mission.chapterId, chapterRef: mission.chapterLabel, title: mission.title,
      description: mission.missao, ruleJson: JSON.stringify(mission.rule), completedAtUtc: evaluatedAtUtc
    }]);
    putAll(ui.db, "evaluations", [{
      sessionId: ui.session.id, missionId: mission.id, passed: true,
      summary: `${mission.title}: gatilho ao vivo em seq ${seqMs} ms.`,
      evaluatedAtUtc
    }]);
    paintMissions();
  }

  async function addMarker(kind, label, seqMs) {
    if (!ui.db) return;
    await putAll(ui.db, "markers", [{
      sessionId: ui.session ? ui.session.id : null, seqMs, kind, label, createdAtUtc: new Date().toISOString()
    }]);
    if (kind === "LAP") { ui.laps.push(seqMs); paintLaps(); }
  }

  async function ensureSession(tag, sourcePort) {
    if (ui.session) return ui.session;
    ui.session = {
      sessionTag: tag, startedAtUtc: new Date().toISOString(), endedAtUtc: null,
      sourcePort, sampleRateHz: 20, notes: "", crcErrors: 0, received: 0, status: "ACTIVE"
    };
    ui.session.id = await addRow(ui.db, "sessions", ui.session);
    ui.crcErrors = 0;
    ui.received = 0;
    ui.lastSeq = null;
    ui.ring = [];
    ui.laps = [];
    ui.pending = [];
    ui.streaks = new Map();
    ui.completed = new Set();
    ui.startedAtMs = Date.now();
    paintMissions();
    paintLaps();
    return ui.session;
  }

  function stopLoops() {
    if (ui.tickTimer) { clearInterval(ui.tickTimer); ui.tickTimer = 0; }
    if (ui.flushTimer) { clearInterval(ui.flushTimer); ui.flushTimer = 0; }
    if (ui.streamReader) { try { ui.streamReader.cancel(); } catch (error) { void error; } ui.streamReader = null; }
  }

  async function closeSession(note) {
    if (!ui.session) return;
    stopLoops();
    await flushPending();
    await persistSession();
    const bundle = await readBundle(ui.db, ui.session.id);
    const evaluations = [];
    for (const mission of MISSION_SEEDS) {
      const verdict = evalMission(mission, bundle.samples);
      evaluations.push({
        sessionId: ui.session.id, missionId: mission.id, passed: verdict.passed,
        summary: verdict.summary, evaluatedAtUtc: new Date().toISOString()
      });
      if (verdict.passed) ui.completed.add(mission.id);
    }
    await putAll(ui.db, "evaluations", evaluations);
    ui.session.status = "CLOSED";
    ui.session.endedAtUtc = new Date().toISOString();
    if (note) ui.session.notes = note;
    await persistSession();
    paintMissions();
    paintSessions();
    setText("kart-ack", "Sessão encerrada e gravada neste dispositivo. Exporte o snapshot para a bancada.");
    const closed = ui.session;
    ui.session = null;
    ui.mode = "ocioso";
    paintCounters();
    return closed;
  }

  function startSimulator() {
    ui.mode = "simulador";
    ui.simulator = createSimulator();
    ui.painting = true;
    ensureSession(($("kart-tag") && $("kart-tag").value.trim()) || "TREINO01", "simulador").then(() => {
      stopLoops();
      ui.tickTimer = setInterval(() => {
        if (!$("kart-live")) { stopLoops(); return; }
        const tick = ui.simulator.step();
        if (!tick) { closeSession("Cenário completo do simulador"); return; }
        ingest(tick.line);
        if (tick.marker) addMarker("LAP", tick.marker, tick.seqMs);
      }, 12);
      ui.flushTimer = setInterval(flushPending, BATCH_MS);
      paintCounters();
    });
  }

  async function sendCommand(text) {
    if (!ui.port) { setText("kart-ack", `Sem porta aberta: ${text.trim()}`); return; }
    const writer = ui.port.writable.getWriter();
    await writer.write(new TextEncoder().encode(text));
    writer.releaseLock();
  }

  async function startSerial() {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    ui.port = port;
    ui.mode = "serial";
    await ensureSession(($("kart-tag") && $("kart-tag").value.trim()) || "TREINO01", "serial@115200");
    setText("kart-ack", "Porta aberta a 115200 bps. Aguardando frames CCK.");
    const reader = port.readable.getReader();
    ui.streamReader = reader;
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done || !$("kart-live")) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) if (line.trim()) ingest(line);
    }
    reader.releaseLock();
  }

  function downloadText(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function exportSession(sessionId, kind) {
    await flushPending();
    const bundle = await readBundle(ui.db, sessionId);
    return kind === "csv" ? samplesCsv(bundle.samples) : bundleJson(bundle.session, bundle.samples, bundle.markers, bundle.evaluations, bundle.missions);
  }

  async function attachPage() {
    stopLoops();
    ui.db = ui.db || await openDb();
    await seedMissions(ui.db);
    ui.painting = true;
    const done = await listAll(ui.db, "missions");
    ui.completed = new Set(done.filter((mission) => mission.completedAtUtc).map((mission) => mission.id));
    paintMissions();
    paintCounters();
    paintLaps();
    paintSessions();
    const serialButton = $("kart-serial-btn");
    if (serialButton) {
      if (!("serial" in navigator)) {
        serialButton.disabled = true;
        serialButton.textContent = "Porta serial indisponível neste navegador";
      } else {
        serialButton.disabled = false;
        serialButton.textContent = "Conectar porta serial";
      }
    }
    $("kart-sim-btn").addEventListener("click", startSimulator);
    $("kart-serial-btn").addEventListener("click", () => {
      startSerial().catch((error) => setText("kart-ack", `A porta não abriu: ${error.message || "permissão negada"}`));
    });
    $("kart-ping-btn").addEventListener("click", () => sendCommand("PING\n"));
    $("kart-rate-btn").addEventListener("click", () => sendCommand(`RATE,${$("kart-rate").value}\n`));
    $("kart-mark-btn").addEventListener("click", () => {
      const label = ($("kart-mark-label") && $("kart-mark-label").value.trim()) || "VOLTA";
      if (ui.mode === "serial") sendCommand(`MARK,${label}\n`);
      addMarker("LAP", label, ui.lastSeq || 0);
    });
    $("kart-close-btn").addEventListener("click", () => closeSession(""));
    $("kart-export-json").addEventListener("click", async () => {
      const id = ui.session ? ui.session.id : await lastStoredSessionId();
      if (id === null) { setText("kart-ack", "Nada para exportar ainda."); return; }
      downloadText(`kart-${id}.json`, await exportSession(id, "json"), "application/json");
      setText("kart-ack", "Snapshot JSON gerado.");
    });
    $("kart-export-csv").addEventListener("click", async () => {
      const id = ui.session ? ui.session.id : await lastStoredSessionId();
      if (id === null) { setText("kart-ack", "Nada para exportar ainda."); return; }
      downloadText(`kart-${id}.csv`, await exportSession(id, "csv"), "text/csv");
      setText("kart-ack", "Tabela CSV gerada.");
    });
  }

  async function lastStoredSessionId() {
    const sessions = await listAll(ui.db, "sessions");
    return sessions.length ? sessions[sessions.length - 1].id : null;
  }

  async function replaySoak(count = 12000) {
    ui.db = ui.db || await openDb();
    ui.painting = false;
    ui.mode = "replay";
    await ensureSession("SOAK01", "replay");
    const replay = createReplay(count);
    let tick = replay.step();
    while (tick) { ingest(tick.line, { quiet: true }); tick = replay.step(); }
    await flushPending();
    ui.mode = "ocioso";
    ui.painting = true;
    const bundle = await readBundle(ui.db, ui.session.id);
    return {
      sessionId: ui.session.id, received: ui.received, crcErrors: ui.crcErrors,
      stored: bundle.samples.length, ringSize: ui.ring.length,
      countersInDom: { received: Number(($("kart-received") || {}).textContent || -1) }
    };
  }

  function selfTest() {
    const failures = [];
    const expect = (condition, name) => { if (!condition) failures.push(name); };
    const body = "CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00";
    expect(formatFrame(body) === "$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*43", "XOR do frame do contrato");
    expect(xorChecksum("CCK,PONG") === 0x71, "XOR do PONG");
    const parsed = parseFrame(formatFrame(body));
    expect(parsed.ok && parsed.frame.seqMs === 1000 && parsed.frame.rpm === 4500 && parsed.frame.ayMg === -340 && parsed.frame.azMg === 1010,
      "frame válido extrai os dez campos");
    expect(parseFrame("$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*44").error === "crc", "XOR errado é descartado como crc");
    expect(parseFrame(formatFrame("CCK,1000,TREINO01,4500,945,12480,120,-340,1010")).error === "campos", "frame truncado é descartado como campos");
    expect(parseFrame("1783920183452,4123.5,13.9,0.0").error === "prefixo", "linha NMEA antiga é descartada como prefixo");
    expect(parseFrame(formatFrame("CCK,abc,TREINO01,4500,945,12480,120,-340,1010,00")).error === "numeros", "seq não numérico é descartado");
    expect(parseFrame(`${formatFrame(body)}\r\n`).ok, "final de linha tolerado");
    expect(parseFrame("$CCK,PONG*71\n").frame.type === "PONG", "PONG reconhecido");
    expect(parseFrame("> MARK,VOLTA1 OK\n").frame.type === "ACK", "eco de marcação é ACK, não dado");
    const one = createSimulator(7);
    const two = createSimulator(7);
    let identical = true;
    for (let i = 0; i < 60; i += 1) if (one.step().line !== two.step().line) identical = false;
    expect(identical, "simulador é determinístico pela seed");
    const sim = createSimulator(7);
    const samples = [];
    let spoiled = 0;
    for (let i = 0; i < sim.totalSteps; i += 1) {
      const result = parseFrame(sim.step().line);
      if (result.ok) samples.push({ ...result.frame, seqMs: result.frame.seqMs }); else spoiled += 1;
    }
    expect(spoiled === Math.floor((sim.totalSteps - 50 + 96) / 97), "frames podres do simulador são contáveis");
    expect(MISSION_SEEDS.every((mission) => evalMission(mission, samples).passed), "as quatro missões disparam no cenário do simulador");
    const calm = Array.from({ length: 40 }, () => ({ seqMs: 0, rpm: 900, tempDecidegc: 850, battMv: 12400, axMg: 0, ayMg: 0, azMg: 1000, flags: 0 }));
    expect(MISSION_SEEDS.every((mission) => !evalMission(mission, calm).passed), "missão nenhuma dispara em regime estável");
    const broken = calm.slice();
    broken[5].ayMg = 1700;
    broken[6].ayMg = 1700;
    broken[20].ayMg = 1700;
    expect(!evalMission(MISSION_SEEDS[0], broken).passed, "streak quebrado não conta para a janela");
    return { passed: failures.length === 0, failures };
  }

  const Kart = {
    DB_NAME, MISSION_SEEDS, BATCH_SAMPLES, BATCH_MS, RING_SIZE,
    xorChecksum, toHex, formatFrame, parseFrame, evalMission, testCond,
    createSimulator, createReplay, selfTest
  };

  if (typeof document !== "undefined") {
    Object.assign(Kart, {
      attachPage, replaySoak, exportSession, closeSession: () => closeSession(""),
      readBundle, samplesCsv, bundleJson
    });
  }

  global.Kart = Kart;
})(typeof window !== "undefined" ? window : globalThis);
