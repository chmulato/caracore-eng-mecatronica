/* Laboratório Z80 — Modo Rebeldia.
   CPU de bolso (subconjunto abaixo), montador de mnemônicos com etiquetas,
   trilha gamificada de 10 estágios amarrada aos capítulos do livro.
   Subconjunto: LD (8/16/indireto), ADD/ADC/SUB/SBC/AND/XOR/OR/CP, INC/DEC,
   JP/JR/DJNZ condicionais, CALL/RET condicionais, PUSH/POP, RST,
   CB (rotação/BIT/SET/RES), NOP/HALT/EI/DI/SCF/CCF/CPL/NEG,
   EX AF,AF' / EX DE,HL / EXX / RLA / RRA / RLCA / RRCA / ADD HL,rr / LD SP,HL.
   Fora: IX/IY, DAA, blocos, IN/OUT, interrupções. Zero dependências externas. */
((global) => {
  "use strict";

  const ORG = 0x8000;
  const SP_START = 0xFFFE;
  const STEP_CAP = 200000;
  const PROGRESS_KEY = "universo-rebeldia-z80-v1";
  const F_C = 0x01, F_H = 0x02, F_PV = 0x04, F_N = 0x08, F_Z = 0x40, F_S = 0x80;
  const FLAG_BIT = { C: F_C, Z: F_Z, H: F_H, PV: F_PV, N: F_N, S: F_S };
  const CCNAMES = { NZ: 0, Z: 1, NC: 2, C: 3, PO: 4, PE: 5, P: 6, M: 7 };
  const toByte = (v) => `${(v & 0xFF).toString(16).toUpperCase().padStart(2, "0")}H`;
  const toWord = (v) => `${(v & 0xFFFF).toString(16).toUpperCase().padStart(4, "0")}H`;

  function createCpu() {
    const mem = new Uint8Array(65536);
    const r = {
      a: 0, f: 0, b: 0, c: 0, d: 0, e: 0, h: 0, l: 0,
      af2: 0, bc2: 0, de2: 0, hl2: 0,
      sp: SP_START, pc: ORG, ix: 0, iy: 0
    };
    const cpu = { mem, r, halted: false, steps: 0, trace: [] };

    const pair = {
      BC: () => (r.b << 8) | r.c, DE: () => (r.d << 8) | r.e,
      HL: () => (r.h << 8) | r.l, SP: () => r.sp, AF: () => (r.a << 8) | r.f,
      IX: () => r.ix, IY: () => r.iy
    };
    const setPair = {
      BC: (v) => { r.b = (v >> 8) & 0xFF; r.c = v & 0xFF; },
      DE: (v) => { r.d = (v >> 8) & 0xFF; r.e = v & 0xFF; },
      HL: (v) => { r.h = (v >> 8) & 0xFF; r.l = v & 0xFF; },
      SP: (v) => { r.sp = v & 0xFFFF; },
      AF: (v) => { r.a = (v >> 8) & 0xFF; r.f = v & 0xFF; }
    };
    const readIdx = (i) => (i === 6 ? mem[(r.h << 8) | r.l]
      : i === 7 ? r.a : i === 0 ? r.b : i === 1 ? r.c : i === 2 ? r.d : i === 3 ? r.e : i === 4 ? r.h : r.l);
    const writeIdx = (i, v) => {
      v &= 0xFF;
      if (i === 6) mem[(r.h << 8) | r.l] = v;
      else if (i === 7) r.a = v;
      else if (i === 0) r.b = v; else if (i === 1) r.c = v; else if (i === 2) r.d = v;
      else if (i === 3) r.e = v; else if (i === 4) r.h = v; else r.l = v;
    };
    const fetch8 = () => mem[r.pc++];
    const fetch16 = () => { const lo = mem[r.pc]; const hi = mem[r.pc + 1]; r.pc += 2; return (hi << 8) | lo; };
    const read16 = (addr) => mem[addr] | (mem[(addr + 1) & 0xFFFF] << 8);
    const push16 = (v) => {
      r.sp = (r.sp - 1) & 0xFFFF; mem[r.sp] = (v >> 8) & 0xFF;
      r.sp = (r.sp - 1) & 0xFFFF; mem[r.sp] = v & 0xFF;
    };
    const pop16 = () => {
      const lo = mem[r.sp]; r.sp = (r.sp + 1) & 0xFFFF;
      const hi = mem[r.sp]; r.sp = (r.sp + 1) & 0xFFFF;
      return (hi << 8) | lo;
    };
    const rel = () => { const d = fetch8(); return (r.pc + (d < 128 ? d : d - 256)) & 0xFFFF; };
    const parity = (v) => { let bits = 0; for (let i = 0; i < 8; i += 1) bits += (v >> i) & 1; return bits % 2 === 0 ? F_PV : 0; };
    const testCc = (cc) => {
      const on = (name) => (r.f & FLAG_BIT[name]) !== 0;
      return [!on("Z"), on("Z"), !on("C"), on("C"), !on("PV"), on("PV"), !on("S"), on("S")][cc & 7];
    };

    // kind: add/adc/sub/sbc/cp/and/or/xor. cp calcula flags sem tocar em A.
    function alu(kind, operand) {
      const a = r.a;
      let res;
      let f = 0;
      if (kind === "add" || kind === "adc") {
        const cin = kind === "adc" && (r.f & F_C) ? 1 : 0;
        res = a + operand + cin;
        if (((a & 0xF) + (operand & 0xF) + cin) > 0x0F) f |= F_H;
        if (res > 0xFF) f |= F_C;
        if (((a ^ res) & (operand ^ res) & 0x80) !== 0) f |= F_PV;
      } else if (kind === "sub" || kind === "sbc" || kind === "cp") {
        const bin = ((kind === "sbc" || kind === "cp") && (r.f & F_C)) ? 1 : 0;
        res = a - operand - bin;
        if (((a & 0xF) - (operand & 0xF) - bin) < 0) f |= F_H;
        if (res < 0) f |= F_C;
        if (((a ^ operand) & (a ^ res) & 0x80) !== 0) f |= F_PV;
        f |= F_N;
      } else if (kind === "and") {
        res = a & operand;
        f |= F_H | parity(res & 0xFF);
      } else if (kind === "or") {
        res = a | operand;
        f |= parity(res & 0xFF);
      } else {
        res = a ^ operand;
        f |= parity(res & 0xFF);
      }
      res &= 0xFF;
      if (kind !== "cp") r.a = res;
      r.f = f | (res & 0x80 ? F_S : 0) | (res === 0 ? F_Z : 0);
      return res;
    }

    // NEG: res = 0 - A.
    function negate() {
      const a = r.a;
      const res = (0 - a) & 0xFF;
      let f = F_N;
      if ((0 - (a & 0xF)) < 0) f |= F_H;
      if (a !== 0) f |= F_C;
      if (a === 0x80) f |= F_PV;
      r.a = res;
      r.f = f | (res & 0x80 ? F_S : 0) | (res === 0 ? F_Z : 0);
    }

    function inc8(v) {
      const res = (v + 1) & 0xFF;
      let f = r.f & F_C;
      if ((v & 0x0F) === 0x0F) f |= F_H;
      if (v === 0x7F) f |= F_PV;
      f |= (res & 0x80 ? F_S : 0) | (res === 0 ? F_Z : 0);
      r.f = f;
      return res;
    }

    function dec8(v) {
      const res = (v - 1) & 0xFF;
      let f = (r.f & F_C) | F_N;
      if ((v & 0x0F) === 0x00) f |= F_H;
      if (v === 0x80) f |= F_PV;
      f |= (res & 0x80 ? F_S : 0) | (res === 0 ? F_Z : 0);
      r.f = f;
      return res;
    }

    function add16(srcValue) {
      const dst = pair.HL();
      const res = dst + srcValue;
      let f = r.f & (F_S | F_Z | F_PV);
      if (((dst & 0x0FFF) + (srcValue & 0x0FFF)) > 0x0FFF) f |= F_H;
      if (res > 0xFFFF) f |= F_C;
      r.f = f;
      setPair.HL(res & 0xFFFF);
    }

    // sub 0..7 = RLC RRC RL RR SLA SRA SLL SRL — flags H/N limpos, P/V por paridade.
    function rotate8(value, sub) {
      const c = (r.f & F_C) ? 1 : 0;
      let result = value;
      let newC = 0;
      if (sub === 0) { result = ((value << 1) | (value >> 7)) & 0xFF; newC = (value >> 7) & 1; }
      else if (sub === 1) { result = ((value >> 1) | (value << 7)) & 0xFF; newC = value & 1; }
      else if (sub === 2) { result = ((value << 1) | c) & 0xFF; newC = (value >> 7) & 1; }
      else if (sub === 3) { result = ((value >> 1) | (c << 7)) & 0xFF; newC = value & 1; }
      else if (sub === 4) { result = (value << 1) & 0xFF; newC = (value >> 7) & 1; }
      else if (sub === 5) { result = ((value >> 1) | (value & 0x80)) & 0xFF; newC = value & 1; }
      else if (sub === 6) { result = ((value << 1) | 0x01) & 0xFF; newC = (value >> 7) & 1; }
      else { result = (value >> 1) & 0xFF; newC = value & 1; }
      r.f = (newC ? F_C : 0) | parity(result) | (result === 0 ? F_Z : 0) | (result & 0x80 ? F_S : 0);
      return result;
    }

    function cbOp(byte) {
      const kind = byte >> 6;
      const sub = (byte >> 3) & 7;
      const idx = byte & 7;
      const value = readIdx(idx);
      if (kind === 0) { writeIdx(idx, rotate8(value, sub)); return; }
      const bit = (value >> sub) & 1;
      if (kind === 1) {
        r.f = (r.f & F_C) | F_H | (bit ? 0 : F_Z) | (sub === 7 && bit ? F_S : 0);
        return;
      }
      writeIdx(idx, kind === 2 ? (value & ~(1 << sub)) & 0xFF : (value | (1 << sub)) & 0xFF);
    }

    function step() {
      if (cpu.halted) return false;
      const pcBefore = r.pc;
      const op = fetch8();
      cpu.steps += 1;
      let note = "";
      if (op === 0x76) { cpu.halted = true; note = "HALT"; }
      else if (op >= 0x40 && op <= 0x7F) {
        writeIdx((op >> 3) & 7, readIdx(op & 7));
      } else if (op >= 0x80 && op <= 0xBF) {
        const kinds = ["add", "adc", "sub", "sbc", "and", "xor", "or", "cp"];
        alu(kinds[(op >> 3) & 7], readIdx(op & 7));
      } else {
        switch (op) {
          case 0x00: note = "NOP"; break;
          case 0x08: { const ta = r.a, tf = r.f; r.a = (r.af2 >> 8) & 0xFF; r.f = r.af2 & 0xFF; r.af2 = (ta << 8) | tf; note = "EX AF,AF'"; break; }
          case 0xD9: {
            const b = (r.b << 8) | r.c, d = (r.d << 8) | r.e, h = (r.h << 8) | r.l;
            setPair.BC(r.bc2); setPair.DE(r.de2); setPair.HL(r.hl2);
            r.bc2 = b; r.de2 = d; r.hl2 = h; note = "EXX"; break;
          }
          case 0xEB: { const d = pair.DE(); setPair.DE(pair.HL()); setPair.HL(d); note = "EX DE,HL"; break; }
          case 0x01: setPair.BC(fetch16()); break;
          case 0x11: setPair.DE(fetch16()); break;
          case 0x21: setPair.HL(fetch16()); break;
          case 0x31: r.sp = fetch16(); break;
          case 0x0A: r.a = mem[pair.BC()]; break;
          case 0x1A: r.a = mem[pair.DE()]; break;
          case 0x3A: r.a = mem[fetch16()]; break;
          case 0x2A: setPair.HL(read16(fetch16())); break;
          case 0x22: { const addr = fetch16(); mem[addr] = r.l; mem[(addr + 1) & 0xFFFF] = r.h; break; }
          case 0x32: { const addr = fetch16(); mem[addr] = r.a; break; }
          case 0x02: mem[pair.BC()] = r.a; break;
          case 0x12: mem[pair.DE()] = r.a; break;
          case 0x06: case 0x0E: case 0x16: case 0x1E: case 0x26: case 0x2E: case 0x36: case 0x3E:
            writeIdx((op >> 3) & 7, fetch8()); break;
          case 0x09: case 0x19: case 0x29: case 0x39: add16(pair[["BC", "DE", "HL", "SP"][(op >> 4) & 3]]()); break;
          case 0x03: setPair.BC((pair.BC() + 1) & 0xFFFF); break;
          case 0x13: setPair.DE((pair.DE() + 1) & 0xFFFF); break;
          case 0x23: setPair.HL((pair.HL() + 1) & 0xFFFF); break;
          case 0x33: r.sp = (r.sp + 1) & 0xFFFF; break;
          case 0x0B: setPair.BC((pair.BC() - 1) & 0xFFFF); break;
          case 0x1B: setPair.DE((pair.DE() - 1) & 0xFFFF); break;
          case 0x2B: setPair.HL((pair.HL() - 1) & 0xFFFF); break;
          case 0x3B: r.sp = (r.sp - 1) & 0xFFFF; break;
          case 0x04: case 0x0C: case 0x14: case 0x1C: case 0x24: case 0x2C: case 0x34: case 0x3C: {
            const i = (op >> 3) & 7; writeIdx(i, inc8(readIdx(i))); break;
          }
          case 0x05: case 0x0D: case 0x15: case 0x1D: case 0x25: case 0x2D: case 0x35: case 0x3D: {
            const i = (op >> 3) & 7; writeIdx(i, dec8(readIdx(i))); break;
          }
          case 0xC6: alu("add", fetch8()); break;
          case 0xCE: alu("adc", fetch8()); break;
          case 0xD6: alu("sub", fetch8()); break;
          case 0xDE: alu("sbc", fetch8()); break;
          case 0xE6: alu("and", fetch8()); break;
          case 0xEE: alu("xor", fetch8()); break;
          case 0xF6: alu("or", fetch8()); break;
          case 0xFE: alu("cp", fetch8()); break;
          case 0xC3: r.pc = fetch16(); break;
          case 0xC2: case 0xCA: case 0xD2: case 0xDA: case 0xE2: case 0xEA: case 0xF2: case 0xFA: {
            const target = fetch16();
            if (testCc((op >> 3) & 7)) r.pc = target;
            break;
          }
          case 0x18: r.pc = rel(); break;
          case 0x20: case 0x28: case 0x30: case 0x38: {
            const target = rel();
            if (testCc(((op >> 3) & 7) - 4)) r.pc = target;
            break;
          }
          case 0x10: { const target = rel(); r.b = (r.b - 1) & 0xFF; if (r.b !== 0) r.pc = target; break; }
          case 0xCD: { const target = fetch16(); push16(r.pc); r.pc = target; break; }
          case 0xC4: case 0xCC: case 0xD4: case 0xDC: case 0xE4: case 0xEC: case 0xF4: case 0xFC: {
            const target = fetch16();
            if (testCc((op >> 3) & 7)) { push16(r.pc); r.pc = target; }
            break;
          }
          case 0xC9: r.pc = pop16(); break;
          case 0xC0: case 0xC8: case 0xD0: case 0xD8: case 0xE0: case 0xE8: case 0xF0: case 0xF8:
            if (testCc((op >> 3) & 7)) r.pc = pop16();
            break;
          case 0xC5: case 0xD5: case 0xE5: case 0xF5: push16(pair[["BC", "DE", "HL", "AF"][(op >> 4) & 3]]()); break;
          case 0xC1: case 0xD1: case 0xE1: case 0xF1: setPair[["BC", "DE", "HL", "AF"][(op >> 4) & 3]](pop16()); break;
          case 0xFB: note = "EI"; break;
          case 0xF3: note = "DI"; break;
          case 0x37: r.f = (r.f & ~(F_H | F_N)) | F_C; break;
          case 0x3F: { const c = (r.f & F_C) !== 0; r.f = (r.f & ~(F_H | F_N | F_C)) | (c ? F_H : 0) | (c ? 0 : F_C); break; }
          case 0x2F: r.a = (~r.a) & 0xFF; r.f = (r.f & ~(F_H | F_N | F_C)) | F_H | F_N | F_C; break;
          case 0x07: { r.a = ((r.a << 1) | (r.a >> 7)) & 0xFF; r.f = (r.f & ~(F_H | F_N)) | (r.a & 1 ? F_C : 0); break; }
          case 0x0F: { r.a = ((r.a >> 1) | (r.a << 7)) & 0xFF; r.f = (r.f & ~(F_H | F_N)) | (r.a & 0x80 ? F_C : 0); break; }
          case 0x17: { const c = (r.f & F_C) ? 1 : 0; const nc = (r.a & 0x80) ? 1 : 0; r.a = ((r.a << 1) | c) & 0xFF; r.f = (r.f & ~(F_H | F_N)) | (nc ? F_C : 0); break; }
          case 0x1F: { const c = (r.f & F_C) ? 1 : 0; const nc = r.a & 1; r.a = ((r.a >> 1) | (c << 7)) & 0xFF; r.f = (r.f & ~(F_H | F_N)) | (nc ? F_C : 0); break; }
          case 0xE9: r.pc = pair.HL(); break;
          case 0xF9: r.sp = pair.HL(); break;
          case 0xCB: cbOp(fetch8()); break;
          case 0xED: {
            const sub = fetch8();
            if (sub !== 0x44) throw new Error(`ED ${sub.toString(16).toUpperCase()} fora do subconjunto em ${toWord(pcBefore)}`);
            negate();
            break;
          }
          case 0xC7: case 0xCF: case 0xD7: case 0xDF: case 0xE7: case 0xEF: case 0xF7:
            push16(r.pc); r.pc = op & 0x38; break;
          case 0xFF: push16(r.pc); r.pc = 0x38; break;
          default:
            throw new Error(`opcode ${toByte(op)} fora do subconjunto em ${toWord(pcBefore)}`);
        }
      }
      cpu.trace.push({ pc: pcBefore, op, note });
      if (cpu.trace.length > 60) cpu.trace.shift();
      return !cpu.halted;
    }

    cpu.step = step;
    cpu.run = (cap = STEP_CAP) => { let n = 0; while (!cpu.halted && n < cap) { step(); n += 1; } return n; };
    cpu.pair = pair;
    cpu.setPair = setPair;
    cpu.readIdx = readIdx;
    cpu.writeIdx = writeIdx;
    cpu.flag = (name) => (r.f & FLAG_BIT[name]) !== 0;
    cpu.testCc = testCc;
    return cpu;
  }

  /* ------------------------------ montador ------------------------------ */

  const LIT_RE = /^('[ -~]'|\$[0-9A-F]+|0X[0-9A-F]+|[%@][01]+|[0-9A-F]+H|\d[\d+\-\s]*[+\-]?\d*|\d+)$/i;
  const isIdent = (t) => /^[A-Za-z_.][A-Za-z0-9_$.]*$/.test(String(t).trim());

  function parseNumber(token) {
    const t = String(token).trim().toUpperCase();
    if (t === "") throw new Error("número vazio");
    if (/^'[ -~]'$/.test(t)) return t.charCodeAt(1);
    if (/^[0-9A-F]+H$/.test(t)) return parseInt(t.slice(0, -1), 16);
    if (/^0X[0-9A-F]+$/.test(t)) return parseInt(t.slice(2), 16);
    if (/^\$[0-9A-F]+$/.test(t)) return parseInt(t.slice(1), 16);
    if (/^(%|@)[01]+$/.test(t)) return parseInt(t.slice(1), 2);
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    throw new Error(`"${token}" não é um número`);
  }

  function evalExpr(text) {
    const expr = String(text).trim();
    let total = 0;
    for (const chunk of expr.split(/(?=[+-])/)) {
      const piece = chunk.trim();
      if (!piece) continue;
      if (piece.startsWith("+")) total += parseNumber(piece.slice(1));
      else if (piece.startsWith("-")) total -= parseNumber(piece.slice(1));
      else total += parseNumber(piece);
    }
    return total;
  }

  const ALU8 = { ADD: "add", ADC: "adc", SUB: "sub", SBC: "sbc", AND: "and", XOR: "xor", OR: "or", CP: "cp" };
  const ALU_BASE = { add: 0x80, adc: 0x88, sub: 0x90, sbc: 0x98, and: 0xA0, xor: 0xA8, or: 0xB0, cp: 0xB8 };
  const ALU_IMM = { add: 0xC6, adc: 0xCE, sub: 0xD6, sbc: 0xDE, and: 0xE6, xor: 0xEE, or: 0xF6, cp: 0xFE };
  const R8IDX = { B: 0, C: 1, D: 2, E: 3, H: 4, L: 5, "(HL)": 6, A: 7 };
  const W16 = { BC: 0x01, DE: 0x11, HL: 0x21, SP: 0x31 };
  const INC16 = { BC: [0x03, 0x0B], DE: [0x13, 0x1B], HL: [0x23, 0x2B], SP: [0x33, 0x3B] };
  const INC8 = { B: 0x04, C: 0x0C, D: 0x14, E: 0x1C, H: 0x24, L: 0x2C, A: 0x3C };
  const DEC8 = { B: 0x05, C: 0x0D, D: 0x15, E: 0x1D, H: 0x25, L: 0x2D, A: 0x3D };

  function assemble(source) {
    const lines = String(source).split(/\r?\n/);
    const bytes = [];
    const placed = [];
    const errors = [];
    const labels = {};
    const fixups = [];
    const indirect = (t) => {
      const m = /^\((.*)\)$/.exec(String(t).trim().toUpperCase());
      return m ? m[1].trim() : null;
    };
    const looksNumeric = (t) => LIT_RE.test(String(t).trim());

    for (let li = 0; li < lines.length; li += 1) {
      let text = lines[li].replace(/;.*$/, "").replace(/\/\/.*$/, "").trim();
      const line = li + 1;
      const addr = ORG + bytes.length;
      if (!text) continue;
      const labelMatch = /^([A-Za-z_.][A-Za-z0-9_$.]*):(.*)$/.exec(text);
      if (labelMatch) {
        labels[labelMatch[1].toUpperCase()] = addr;
        text = labelMatch[2].trim();
        if (!text) continue;
      }
      const parts = text.split(/\s+/);
      const mnem = parts[0].toUpperCase();
      const rest = text.slice(parts[0].length).trim();
      const ops = rest ? rest.split(",").map((op) => op.trim().toUpperCase()) : [];

      const value = (token) => {
        const up = String(token).toUpperCase();
        if (Object.prototype.hasOwnProperty.call(labels, up)) return labels[up];
        try { return evalExpr(up); } catch (error) { errors.push({ line, message: error.message }); return 0; }
      };
      const range = (n, bits, what = "valor") => {
        if (bits === 8 && (n < 0 || n > 0xFF)) { errors.push({ line, message: `${what} ${n} fora de 8 bits` }); return 0; }
        if (bits === 16 && (n < 0 || n > 0xFFFF)) { errors.push({ line, message: `${what} ${n} fora de 16 bits` }); return 0; }
        return n;
      };
      // operandos de endereço: etiqueta desconhecida vira fixup; número sai direto
      const absWord = (token) => {
        const up = String(token).toUpperCase();
        if (isIdent(up) && !Object.prototype.hasOwnProperty.call(labels, up)) return { fix: "abs16", label: up };
        const n = range(value(up), 16, "endereço");
        return [n & 0xFF, (n >> 8) & 0xFF];
      };
      const relByte = (token) => {
        const up = String(token).toUpperCase();
        if (isIdent(up) && !Object.prototype.hasOwnProperty.call(labels, up)) return { fix: "rel8", label: up };
        return { fix: "rel8", target: value(up) };
      };
      const emit = (len, ...vals) => {
        for (const v of vals.flat(Infinity)) {
          if (v && typeof v === "object" && v.fix) {
            fixups.push({ index: bytes.length, line, label: v.label, target: v.target, kind: v.fix, instrEnd: addr + len });
            bytes.push(0);
            if (v.fix === "abs16") bytes.push(0);
          } else bytes.push(v & 0xFF);
        }
        placed.push({ line, addr, len });
      };

      if (mnem === "ORG") {
        if (ops.length !== 1 || value(ops[0]) !== ORG) errors.push({ line, message: "neste MVP a ORG é fixa em 8000H" });
        continue;
      }
      if (mnem === "END" || mnem === ".END") continue;

      if (mnem === "NOP") emit(1, 0x00);
      else if (mnem === "HALT") emit(1, 0x76);
      else if (mnem === "EI") emit(1, 0xFB);
      else if (mnem === "DI") emit(1, 0xF3);
      else if (mnem === "SCF") emit(1, 0x37);
      else if (mnem === "CCF") emit(1, 0x3F);
      else if (mnem === "CPL") emit(1, 0x2F);
      else if (mnem === "NEG") emit(2, 0xED, 0x44);
      else if (mnem === "EXX") emit(1, 0xD9);
      else if (mnem === "RLA") emit(1, 0x17);
      else if (mnem === "RRA") emit(1, 0x1F);
      else if (mnem === "RLCA") emit(1, 0x07);
      else if (mnem === "RRCA") emit(1, 0x0F);
      else if (mnem === "EX") {
        const combo = ops.join(" ").toUpperCase();
        if (combo === "AF,AF'") emit(1, 0x08);
        else if (combo === "DE,HL") emit(1, 0xEB);
        else errors.push({ line, message: "EX aceita apenas AF,AF' e DE,HL neste MVP" });
      } else if (mnem === "LD") {
        const dU = String(ops[0] || "").toUpperCase();
        const sU = String(ops[1] || "").toUpperCase();
        const dRaw = indirect(dU);
        const sRaw = indirect(sU);
        const dInd = dRaw === null ? null : (dRaw === "HL" ? "(HL)" : dRaw);
        const sInd = sRaw === null ? null : (sRaw === "HL" ? "(HL)" : sRaw);
        const dst8 = dInd === "(HL)" ? 6 : R8IDX[dU];
        const src8 = sInd === "(HL)" ? 6 : R8IDX[sU];
        if (!ops[1]) errors.push({ line, message: "LD precisa de destino e origem" });
        else if (dst8 !== undefined && src8 !== undefined) emit(1, 0x40 | (dst8 << 3) | src8);
        else if (dU === "A" && sInd === "BC") emit(1, 0x0A);
        else if (dU === "A" && sInd === "DE") emit(1, 0x1A);
        else if (dU === "HL" && sInd && sInd !== "BC" && sInd !== "DE" && sInd !== "(HL)") emit(3, 0x2A, absWord(sInd));
        else if (dU === "A" && sInd && sInd !== "(HL)" && sInd !== "BC" && sInd !== "DE") emit(3, 0x3A, absWord(sInd));
        else if (dInd === "BC" && sU === "A") emit(1, 0x02);
        else if (dInd === "DE" && sU === "A") emit(1, 0x12);
        else if (dInd && dInd !== "(HL)" && sU === "A") emit(3, 0x32, absWord(dInd));
        else if (dInd === "(HL)" && looksNumeric(sU)) emit(2, 0x36, range(value(sU), 8));
        else if (dst8 !== undefined && looksNumeric(sU)) emit(2, 0x06 | (dst8 << 3), range(value(sU), 8));
        else if (dU === "HL" && looksNumeric(sU)) { const n = range(value(sU), 16); emit(3, 0x21, n & 0xFF, (n >> 8) & 0xFF); }
        else if (W16[dU] && W16[dU] !== 0x21 && looksNumeric(sU)) { const n = range(value(sU), 16); emit(3, W16[dU], n & 0xFF, (n >> 8) & 0xFF); }
        else if (dU === "SP" && (sU === "HL" || sInd === "HL")) emit(1, 0xF9);
        else errors.push({ line, message: `LD ${ops.join(",")} não faz parte do subconjunto` });
      } else if ((mnem === "ADD" || mnem === "ADC") && String(ops[0]).toUpperCase() === "HL") {
        const src = String(ops[1] || "").toUpperCase();
        const map = { BC: 0x09, DE: 0x19, HL: 0x29, SP: 0x39 };
        if (map[src] !== undefined && mnem === "ADD") emit(1, map[src]);
        else errors.push({ line, message: `${mnem} HL,${src} fora do subconjunto` });
      } else if (ALU8[mnem]) {
        const kind = ALU8[mnem];
        const src = String((ops.length === 2 ? ops[1] : ops[0]) || "").toUpperCase();
        const key = src === "HL" ? "(HL)" : src;
        const idx = R8IDX[key];
        if (idx !== undefined) emit(1, ALU_BASE[kind] | idx);
        else if (looksNumeric(src)) emit(2, ALU_IMM[kind], range(value(src), 8));
        else errors.push({ line, message: `${mnem} ${src} fora do subconjunto` });
      } else if (mnem === "INC" || mnem === "DEC") {
        const target = String(ops[0] || "").toUpperCase();
        if (target === "(HL)") emit(1, mnem === "INC" ? 0x34 : 0x35);
        else if (INC16[target]) emit(1, INC16[target][mnem === "INC" ? 0 : 1]);
        else if (mnem === "INC" && INC8[target] !== undefined) emit(1, INC8[target]);
        else if (mnem === "DEC" && DEC8[target] !== undefined) emit(1, DEC8[target]);
        else errors.push({ line, message: `${mnem} ${target} fora do subconjunto` });
      } else if (mnem === "JP") {
        const first = String(ops[0]).toUpperCase();
        if (ops.length === 2 && CCNAMES[first] !== undefined) emit(3, 0xC2 + (CCNAMES[first] << 3), absWord(ops[1]));
        else if (first === "(HL)") emit(1, 0xE9);
        else emit(3, 0xC3, absWord(ops[0]));
      } else if (mnem === "JR") {
        const first = String(ops[0]).toUpperCase();
        if (ops.length === 2 && CCNAMES[first] !== undefined && CCNAMES[first] <= 3) emit(2, 0x20 + (CCNAMES[first] << 3), relByte(ops[1]));
        else if (ops.length === 1) emit(2, 0x18, relByte(ops[0]));
        else errors.push({ line, message: "JR aceita NZ, Z, NC, C — para PO/PE/P/M use JP cc" });
      } else if (mnem === "DJNZ") {
        emit(2, 0x10, relByte(ops[0]));
      } else if (mnem === "CALL") {
        const first = String(ops[0]).toUpperCase();
        if (ops.length === 2 && CCNAMES[first] !== undefined) emit(3, 0xC4 + (CCNAMES[first] << 3), absWord(ops[1]));
        else emit(3, 0xCD, absWord(ops[0]));
      } else if (mnem === "RET") {
        const first = String(ops[0] || "").toUpperCase();
        if (ops.length === 0) emit(1, 0xC9);
        else if (CCNAMES[first] !== undefined) emit(1, 0xC0 + (CCNAMES[first] << 3));
        else errors.push({ line, message: `RET ${first} não é uma condição` });
      } else if (mnem === "PUSH" || mnem === "POP") {
        const target = String(ops[0] || "").toUpperCase();
        const map = mnem === "PUSH" ? { BC: 0xC5, DE: 0xD5, HL: 0xE5, AF: 0xF5 } : { BC: 0xC1, DE: 0xD1, HL: 0xE1, AF: 0xF1 };
        if (map[target]) emit(1, map[target]);
        else errors.push({ line, message: `${mnem} ${target} fora do subconjunto` });
      } else if (mnem === "RST") {
        const n = value(ops[0]);
        if ([0x00, 0x08, 0x10, 0x18, 0x20, 0x28, 0x30, 0x38].includes(n)) emit(1, 0xC7 | n);
        else errors.push({ line, message: "RST aceita 00H, 08H, ..., 38H" });
      } else if (["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SRL"].includes(mnem)) {
        const subs = { RLC: 0, RRC: 1, RL: 2, RR: 3, SLA: 4, SRA: 5, SRL: 7 };
        const target = String(ops[0] || "").toUpperCase();
        const key = target === "HL" ? "(HL)" : target;
        const idx = R8IDX[key];
        if (idx === undefined) errors.push({ line, message: `${mnem} ${target} fora do subconjunto` });
        else emit(2, 0xCB, (subs[mnem] << 3) | idx);
      } else if (mnem === "BIT" || mnem === "SET" || mnem === "RES") {
        const bit = value(ops[0]);
        const target = String(ops[1] || "").toUpperCase();
        const key = target === "HL" ? "(HL)" : target;
        const idx = R8IDX[key];
        if (bit < 0 || bit > 7) errors.push({ line, message: `${mnem} aceita bit 0..7` });
        else if (idx === undefined) errors.push({ line, message: `${mnem} ${target} fora do subconjunto` });
        else emit(2, 0xCB, ((mnem === "BIT" ? 1 : mnem === "RES" ? 2 : 3) << 6) | (bit << 3) | idx);
      } else {
        errors.push({ line, message: `${mnem} não faz parte do subconjunto` });
      }
    }

    for (const fix of fixups) {
      let target;
      if (fix.label !== undefined && Object.prototype.hasOwnProperty.call(labels, fix.label)) target = labels[fix.label];
      else if (fix.label !== undefined) { errors.push({ line: fix.line, message: `a etiqueta ${fix.label} não existe` }); continue; }
      else target = fix.target;
      if (fix.kind === "rel8") {
        const offset = target - fix.instrEnd;
        if (offset < -128 || offset > 127) { errors.push({ line: fix.line, message: "salto relativo fora de -128..127" }); continue; }
        bytes[fix.index] = offset & 0xFF;
      } else {
        bytes[fix.index] = target & 0xFF;
        bytes[fix.index + 1] = (target >> 8) & 0xFF;
      }
    }

    const listing = placed.map((entry) => ({
      line: entry.line, addr: entry.addr, len: entry.len,
      text: bytes.slice(entry.addr - ORG, entry.addr - ORG + entry.len)
        .map((v) => v.toString(16).toUpperCase().padStart(2, "0"))
    }));
    return { bytes, listing, errors, origin: ORG };
  }

  /* ------------------------------- trilha ------------------------------- */

  const VOICES = {
    diario: "Alex Senior, no diário de 1986",
    devia: "Devia, aprendiz do Reino OIDC",
    alex: "Alex moderno, no galpão de 2026",
  };

  const LAB_STAGES = [
    { id: "S01_ld_a", chapterId: "02_anatomia_z80", chapterLabel: "Cap. 2 — A Anatomia do Z80", voz: "diario",
      objetivo: "Ponha 60H na gaveta A do escriturário e pare.",
      fala: "O computador não tem alma. Passe um número para a gaveta A e ele obedece.",
      dicas: ["O escriturário guarda o número do momento na gaveta A, o acumulador.", "A ordem de carregar se escreve LD, de colocar.", "Digite LD A,60H e feche com HALT."],
      checks: [{ kind: "reg", name: "A", eq: 0x60 }] },
    { id: "S02_soma_carry", chapterId: "02_anatomia_z80", chapterLabel: "Cap. 2 — A Anatomia do Z80", voz: "diario",
      objetivo: "Some 90H com 90H e acenda a luz do estouro.",
      fala: "A gaveta só comporta 255. O que passa dela cai no chão e o escriturário avisa na luzinha.",
      dicas: ["A gaveta A soma com ADD A,x.", "90H + 90H passa de 255: a sobra é descartada.", "Depois do HALT, veja se a luzinha C acendeu."],
      checks: [{ kind: "reg", name: "A", eq: 0x20 }, { kind: "flag", name: "C", on: true }] },
    { id: "S03_cp_z", chapterId: "02_anatomia_z80", chapterLabel: "Cap. 2 — A Anatomia do Z80", voz: "diario",
      objetivo: "Descubra se A já guarda 62H sem mexer nele.",
      fala: "Quem compara com cuidado não bagunça a gaveta: só acende a luz da igualdade.",
      dicas: ["CP compara e joga o resultado fora — só as luzes mudam.", "Se os dois lados são iguais, a luzinha Z acende.", "Comece com LD A,62H e feche com CP 62H."],
      checks: [{ kind: "reg", name: "A", eq: 0x62 }, { kind: "flag", name: "Z", on: true }] },
    { id: "S04_ld16", chapterId: "02_anatomia_z80", chapterLabel: "Cap. 2 — A Anatomia do Z80", voz: "diario",
      objetivo: "Guarde 1234H no par de gavetas que trabalha junto.",
      fala: "Duas gavetas de mão dada carregam um número grande de uma vez só.",
      dicas: ["BC é o par de gavetas que divide um número de 16 bits.", "O verbo continua LD, de colocar.", "Escreva LD BC,1234H."],
      checks: [{ kind: "pair", name: "BC", eq: 0x1234 }] },
    { id: "S05_mem", chapterId: "06_matematica_do_espaco", chapterLabel: "Cap. 6 — A Matemática do Espaço", voz: "diario",
      objetivo: "Deixe 42H escrito no nicho de endereço 8000H.",
      fala: "O armazém inteiro é uma cômoda: cada nicho tem endereço fixo como gaveta.",
      dicas: ["HL é a mão do escriturário apontando o nicho do armazém.", "Destino entre parênteses quer dizer endereço, não gaveta.", "LD HL,8000H e depois LD (HL),42H."],
      checks: [{ kind: "mem", addr: 0x8000, eq: 0x42 }] },
    { id: "S06_pulo", chapterId: "04_saudacao_tres_dedos", chapterLabel: "Cap. 4 — A Saudação de Três Dedos", voz: "diario",
      objetivo: "Faça A valer FFH pulando a linha que o zeraria.",
      fala: "A setinha que guia os olhos do escriturário obedece ao JP, não à ordem da página.",
      dicas: ["Comece enchendo a gaveta: LD A,0FFH.", "JP PULA manda a setinha desviar da linha que zeraria A.", "Dê o nome PULA: à linha que guarda o HALT."],
      checks: [{ kind: "reg", name: "A", eq: 0xFF }] },
    { id: "S07_pilha", chapterId: "05_sistemas_raiz", chapterLabel: "Cap. 5 — Sistemas Operacionais Raiz", voz: "devia",
      objetivo: "Empilhe ABCDH na pilha de pratos, zere e recupere.",
      fala: "Integrar não é decorar código. A pilha é um armário de pratos: só o do topo entra e sai.",
      dicas: ["PUSH põe o prato, POP resgata o último que entrou.", "Entre um e outro, zere as gavetas: LD BC,0000H.", "A ordem é PUSH BC, LD BC,0000H, POP BC."],
      checks: [{ kind: "pair", name: "BC", eq: 0xABCD }, { kind: "spStart" }] },
    { id: "S08_callret", chapterId: "05_sistemas_raiz", chapterLabel: "Cap. 5 — Sistemas Operacionais Raiz", voz: "devia",
      objetivo: "Visite uma rotina com o lápis na página e volte.",
      fala: "Antes do salto, um lápis marca a linha onde a leitura parou. O RET desfaz o lápis.",
      dicas: ["CALL é o salto com lápis: guarda o endereço da volta.", "A visita termina com RET, que devolve o escriturário à marca.", "A rotina visitada põe 0FFH em B antes do RET."],
      checks: [{ kind: "reg", name: "B", eq: 0xFF }, { kind: "spStart" }] },
    { id: "S09_loop", chapterId: "01_cascavel_z80", chapterLabel: "Cap. 1 — O Menino e a Caixa Preta", voz: "alex",
      objetivo: "Conte de 5 até zero repetindo o laço, como no GOTO.",
      fala: "A caixinha de 1986 desenhava linha por linha: a mesma ordem, de novo e de novo.",
      dicas: ["O BASIC do capítulo 1 repetia com GOTO; aqui quem repete é o JR.", "A luzinha Z acende quando o contador chega a zero.", "LD B,05H; LOOP: DEC B; JR NZ,LOOP; HALT."],
      checks: [{ kind: "reg", name: "B", eq: 0x00 }] },
    { id: "S10_djnz", chapterId: "01_cascavel_z80", chapterLabel: "Cap. 1 — O Menino e a Caixa Preta", voz: "alex",
      objetivo: "Faça a mesma contagem em duas linhas, sem o DEC.",
      fala: "Cada ordem a menos é um pulso elétrico a menos. O metal agradece.",
      dicas: ["DJNZ decrementa e salta sozinho enquanto a conta não fecha.", "É o laço de três linhas apertado em duas.", "LD B,05H; LOOP: DJNZ LOOP; feche com HALT."],
      checks: [{ kind: "reg", name: "B", eq: 0x00 }, { kind: "maxBytes", n: 6 }] }
  ];

  function stageViolations(stage, cpu, programBytes) {
    const misses = [];
    for (const check of stage.checks) {
      if (check.kind === "reg") {
        const got = cpu.r[String(check.name).toLowerCase()];
        if (got !== check.eq) misses.push(`a gaveta ${check.name} está ${toByte(got)} — o pedido é ${toByte(check.eq)}`);
      } else if (check.kind === "pair") {
        const got = cpu.pair[check.name]();
        if (got !== check.eq) misses.push(`o par ${check.name} está ${toWord(got)} — o pedido é ${toWord(check.eq)}`);
      } else if (check.kind === "flag") {
        if (cpu.flag(check.name) !== check.on) misses.push(`a luzinha ${check.name} devia estar ${check.on ? "acesa" : "apagada"}`);
      } else if (check.kind === "mem") {
        const got = cpu.mem[check.addr];
        if (got !== check.eq) misses.push(`o nicho ${toWord(check.addr)} está ${toByte(got)} — o pedido é ${toByte(check.eq)}`);
      } else if (check.kind === "spStart") {
        if (cpu.r.sp !== SP_START) misses.push(`a pilha de pratos não voltou ao lugar: SP em ${toWord(cpu.r.sp)}, devia ser ${toWord(SP_START)}`);
      } else if (check.kind === "maxBytes") {
        if (programBytes > check.n) misses.push(`o programa estourou o teto: tem ${programBytes} bytes, cabia em ${check.n}`);
      }
    }
    return misses;
  }

  /* ------------------------------ painel UI ------------------------------ */

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || { done: {}, last: 0 }; }
    catch { return { done: {}, last: 0 }; }
  }

  const lab = { cpu: null, program: null, progress: null, openHints: new Set(), memBase: 0x8000 };
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const sourceLines = () => ($("z80-editor") ? $("z80-editor").value : "").split(/\r?\n/);

  function nextPending() {
    const index = LAB_STAGES.findIndex((stage) => !(lab.progress && lab.progress.done[stage.id]));
    return index === -1 ? LAB_STAGES.length : index;
  }

  function setMessage(text, kind = "info") {
    const el = $("z80-msg");
    if (!el) return;
    el.dataset.kind = kind;
    el.textContent = text;
  }

  function paintRegisters() {
    const r = lab.cpu.r;
    const put = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    put("z80-a", toByte(r.a)); put("z80-f", toByte(r.f));
    put("z80-b", toByte(r.b)); put("z80-c", toByte(r.c));
    put("z80-d", toByte(r.d)); put("z80-e", toByte(r.e));
    put("z80-h", toByte(r.h)); put("z80-l", toByte(r.l));
    put("z80-af", toWord(((r.a << 8) | r.f) & 0xFFFF));
    put("z80-bc", toWord(((r.b << 8) | r.c) & 0xFFFF));
    put("z80-de", toWord(((r.d << 8) | r.e) & 0xFFFF));
    put("z80-hl", toWord(((r.h << 8) | r.l) & 0xFFFF));
    put("z80-sp", toWord(r.sp)); put("z80-pc", toWord(r.pc));
    put("z80-steps", String(lab.cpu.steps));
    const halt = $("z80-halted");
    if (halt) halt.textContent = lab.cpu.halted ? "PARADO (HALT)" : "correndo";
    ["S", "Z", "H", "PV", "N", "C"].forEach((name) => {
      const el = $(`z80-flag-${name}`);
      if (el) el.dataset.on = (r.f & FLAG_BIT[name]) ? "sim" : "nao";
    });
  }

  function paintListing() {
    const el = $("z80-bytes");
    if (!el) return;
    const src = sourceLines();
    const pc = lab.cpu.r.pc;
    if (!lab.program || !lab.program.listing.length) { el.innerHTML = "<span class='z80-src'>Nada montado ainda.</span>"; return; }
    el.innerHTML = lab.program.listing.map((entry) => {
      const atual = !lab.cpu.halted && pc >= entry.addr && pc < entry.addr + entry.len;
      return `<div class="z80-line${atual ? " atual" : ""}"><span class="z80-addr">${toWord(entry.addr)}</span> <span class="z80-code">${entry.text.join(" ")}</span> <span class="z80-src">${escapeHtml(src[entry.line - 1] || "")}</span></div>`;
    }).join("");
  }

  function paintMemory() {
    const el = $("z80-mem");
    if (!el) return;
    const rows = [];
    for (let row = 0; row < 16; row += 1) {
      const addr = (lab.memBase + row * 16) & 0xFFF0;
      const cells = [];
      for (let col = 0; col < 16; col += 1) cells.push(lab.cpu.mem[(addr + col) & 0xFFFF].toString(16).toUpperCase().padStart(2, "0"));
      rows.push(`${toWord(addr)}  ${cells.join(" ")}`);
    }
    el.textContent = rows.join("\n");
    const base = $("z80-mem-base");
    if (base && document.activeElement !== base) base.value = toWord(lab.memBase);
  }

  function paintTrace() {
    const el = $("z80-trace");
    if (!el) return;
    el.textContent = lab.cpu.trace.slice(-10).map((entry) =>
      `${toWord(entry.pc)}: ${toByte(entry.op)}${entry.note ? ` (${entry.note})` : ""}`
    ).join("\n") || "—";
  }

  function paintStages() {
    const el = $("z80-stages");
    if (!el) return;
    const pendente = nextPending();
    el.innerHTML = LAB_STAGES.map((stage, index) => {
      const done = Boolean(lab.progress.done[stage.id]);
      const current = index === pendente;
      const hints = current && lab.openHints.has(stage.id)
        ? stage.dicas.map((dica, i) => `<p class="z80-dica">Dica ${i + 1}: ${escapeHtml(dica)}</p>`).join("")
        : "";
      const state = done ? "concluida" : current ? "atual" : "frente";
      return `<li class="z80-stage" data-estagio="${stage.id}" data-estado="${state}">
        <div><strong>${index + 1}. ${escapeHtml(stage.objetivo)}</strong><p class="z80-stage-cap">${escapeHtml(stage.chapterLabel)}</p>${current && !done ? `<p class="z80-stage-fala">“${escapeHtml(stage.fala)}” <cite>— ${escapeHtml(VOICES[stage.voz])}</cite></p>` : ""}${hints}</div>
        <div class="z80-stage-side">
          <span class="z80-stage-estado">${done ? "Concluída" : current ? "Em jogo" : "Adiante"}</span>
          ${current && !done ? `<button class="small-button" type="button" data-dica="${stage.id}">${lab.openHints.has(stage.id) ? "Guardar as dicas" : "Pedir dica"}</button>` : ""}
          ${done ? "" : `<a class="text-link" href="#/livro?c=${stage.chapterId}">abrir capítulo</a>`}
        </div>
      </li>`;
    }).join("");
    el.querySelectorAll("[data-dica]").forEach((button) => button.addEventListener("click", () => {
      const id = button.getAttribute("data-dica");
      if (lab.openHints.has(id)) lab.openHints.delete(id); else lab.openHints.add(id);
      paintStages();
    }));
  }

  function paintAll() {
    paintRegisters();
    paintListing();
    paintMemory();
    paintTrace();
  }

  function mountProgram() {
    const result = assemble($("z80-editor").value);
    lab.program = result.errors.length ? null : result;
    lab.cpu = createCpu();
    if (result.errors.length) {
      setMessage(`${result.errors.length} erro(s): ${result.errors.map((err) => `linha ${err.line}: ${err.message}`).join(" · ")}`, "erro");
    } else {
      lab.cpu.mem.set(result.bytes, ORG);
      setMessage(`${result.bytes.length} bytes montados em ${toWord(ORG)}. PASSO executa uma instrução, RODAR vai até o HALT.`, "ok");
    }
    paintAll();
    return result;
  }

  function countCodeLines(source) {
    return String(source).split(/\r?\n/).filter((l) => {
      const t = l.replace(/;.*$/, "").replace(/\/\/.*$/, "").trim();
      return t && !/^(;|\/\/)/.test(t) && t.toUpperCase() !== "HALT";
    }).length;
  }

  function checkStages() {
    if (!lab.cpu || !lab.cpu.halted || !lab.program) return;
    const index = nextPending();
    if (index >= LAB_STAGES.length) return;
    const stage = LAB_STAGES[index];
    const misses = stageViolations(stage, lab.cpu, lab.program.bytes.length);
    if (misses.length) return;
    lab.progress.done[stage.id] = { steps: lab.cpu.steps, lines: countCodeLines($("z80-editor").value) };
    lab.progress.last = index + 1;
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(lab.progress)); } catch { void 0; }
    setMessage(`Estágio ${index + 1} concluído: ${stage.objetivo}`, "ok");
    paintStages();
  }

  function doStep() {
    if (!lab.program && mountProgram().errors.length) return;
    try { lab.cpu.step(); } catch (error) { setMessage(`Na execução: ${error.message}`, "erro"); }
    paintAll();
    checkStages();
  }

  function doRun() {
    if (!lab.program && mountProgram().errors.length) return;
    try { lab.cpu.run(); } catch (error) { setMessage(`Na execução: ${error.message}`, "erro"); }
    paintAll();
    checkStages();
  }

  function doReset() {
    if (!lab.program) { setMessage("Monte um programa válido antes de reiniciar.", "info"); return; }
    lab.cpu = createCpu();
    lab.cpu.mem.set(lab.program.bytes, ORG);
    paintAll();
    setMessage("Máquina reiniciada no programa montado.", "info");
  }

  function attachAssemblyPage() {
    lab.progress = loadProgress();
    lab.openHints = new Set();
    lab.memBase = 0x8000;
    const editor = $("z80-editor");
    if (!editor.value) editor.value = "LD A,60H\nHALT";
    $("z80-mount").addEventListener("click", () => { mountProgram(); paintStages(); });
    $("z80-run").addEventListener("click", doRun);
    $("z80-step").addEventListener("click", doStep);
    $("z80-reset").addEventListener("click", doReset);
    $("z80-mem-base").addEventListener("change", () => {
      try { lab.memBase = evalExpr($("z80-mem-base").value) & 0xFFF0; } catch { setMessage("Endereço inicial da memória inválido.", "erro"); }
      paintMemory();
    });
    $("z80-reiniciar-trilha").addEventListener("click", () => {
      lab.progress = { done: {}, last: 0 };
      try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(lab.progress)); } catch { void 0; }
      paintStages();
      setMessage("Trilha zerada; a máquina continua como está.", "info");
    });
    editor.addEventListener("keydown", (event) => {
      if (event.key === "F9") { event.preventDefault(); doRun(); }
      else if (event.key === "F8") { event.preventDefault(); doStep(); }
    });
    mountProgram();
    paintStages();
  }

  /* -------------------------- auto-teste (node/browser) -------------------------- */

  function runProgram(source) {
    const result = assemble(source);
    if (result.errors.length) return { cpu: null, result };
    const cpu = createCpu();
    cpu.mem.set(result.bytes, ORG);
    cpu.run();
    return { cpu, result };
  }

  function selfTest() {
    const failures = [];
    const expect = (condition, name) => { if (!condition) failures.push(name); };
    const hex = (source) => {
      const a = assemble(source);
      return a.listing.reduce((acc, entry) => acc.concat(entry.text), []).join(" ");
    };

    // vetores de codificação (hex por listing; join de números daria decimal)
    expect(hex("LD A,60H") === "3E 60", "LD A,60H = 3E 60");
    expect(hex("LD HL,8000H") === "21 00 80", "LD HL,8000H = 21 00 80");
    expect(hex("LD (HL),42H") === "36 42", "LD (HL),42H = 36 42");
    expect(hex("LD BC,1234H") === "01 34 12", "LD BC,1234H = 01 34 12");
    expect(hex("LD BC,ABCDH") === "01 CD AB", "LD BC,ABCDH = 01 CD AB");
    expect(hex("LD B,A") === "47", "LD B,A = 47");
    expect(hex("LD A,(HL)") === "7E", "LD A,(HL) = 7E");
    expect(hex("LD (HL),A") === "77", "LD (HL),A = 77");
    expect(hex("LD A,(BC)") === "0A", "LD A,(BC) = 0A");
    expect(hex("LD (8100H),A") === "32 00 81", "LD (8100H),A = 32 00 81");
    expect(hex("LD HL,(8100H)") === "2A 00 81", "LD HL,(8100H) = 2A 00 81");
    expect(hex("LD SP,HL") === "F9", "LD SP,HL = F9");
    expect(hex("ADD A,01H") === "C6 01", "ADD A,01H = C6 01");
    expect(hex("ADD B") === "80", "ADD B = 80");
    expect(hex("CP (HL)") === "BE", "CP (HL) = BE");
    expect(hex("INC BC") === "03", "INC BC = 03");
    expect(hex("INC B") === "04", "INC B = 04");
    expect(hex("DEC (HL)") === "35", "DEC (HL) = 35");
    expect(hex("BIT 3,A") === "CB 5F", "BIT 3,A = CB 5F");
    expect(hex("SET 0,(HL)") === "CB C6", "SET 0,(HL) = CB C6");
    expect(hex("RES 7,B") === "CB B8", "RES 7,B = CB B8");
    expect(hex("SRL A") === "CB 3F", "SRL A = CB 3F");
    expect(hex("JP NZ,PULO\nLD B,99H\nPULO: HALT") === "C2 05 80 06 99 76", "JP NZ resolve a etiqueta à frente");
    expect(assemble("JP LONGE").errors.some((e) => e.message.includes("LONGE")), "etiqueta inexistente nomeada no erro");
    expect(assemble("CALL SUB").bytes[0] === 0xCD, "CALL gera CD");
    expect(hex("RST 08H") === "CF", "RST 08H = CF");

    // vetores de execução (flags à mão)
    const soma = runProgram("LD A,90H\nADD A,90H\nHALT");
    expect(soma.cpu.r.a === 0x20, "90H+90H = 20H");
    expect(soma.cpu.flag("C") && soma.cpu.flag("PV") && !soma.cpu.flag("H") && !soma.cpu.flag("Z") && !soma.cpu.flag("N"), "90H+90H acende C e PV sem H");
    const cp = runProgram("LD A,62H\nCP 62H\nHALT");
    expect(cp.cpu.r.a === 0x62 && cp.cpu.flag("Z") && cp.cpu.flag("N"), "CP igual acende Z sem tocar A");
    const inc = runProgram("LD A,0FFH\nINC A\nHALT");
    expect(inc.cpu.r.a === 0x00 && inc.cpu.flag("Z") && inc.cpu.flag("H") && !inc.cpu.flag("PV") && !inc.cpu.flag("N"), "INC FFH vira 00 com Z e H");
    const sub = runProgram("LD A,00H\nSUB 01H\nHALT");
    expect(sub.cpu.r.a === 0xFF && sub.cpu.flag("S") && sub.cpu.flag("C") && sub.cpu.flag("N") && sub.cpu.flag("H"), "00H-01H vira FFH com S/C/N/H");
    const hlAdd = runProgram("LD HL,FFFFH\nLD BC,0002H\nADD HL,BC\nHALT");
    expect(hlAdd.cpu.pair.HL() === 0x0001 && hlAdd.cpu.flag("C") && !hlAdd.cpu.flag("Z"), "ADD HL,BC estoura o carry");
    const neg = runProgram("LD A,01H\nNEG\nHALT");
    expect(neg.cpu.r.a === 0xFF && neg.cpu.flag("C") && neg.cpu.flag("N"), "NEG de 01H vira FFH com C e N");
    const jump = runProgram("JP FIM\nLD A,01H\nFIM: HALT");
    expect(jump.cpu.r.a === 0x00 && jump.cpu.halted, "JP pula por cima do LD");
    const loop = runProgram("LD B,05H\nLOOP: DEC B\nJR NZ,LOOP\nHALT");
    expect(loop.cpu.r.b === 0x00, "laço DEC + JR NZ zera B");
    const dj = runProgram("LD B,05H\nLOOP: DJNZ LOOP\nHALT");
    expect(dj.cpu.r.b === 0x00 && dj.result.bytes.length === 5, "DJNZ fecha a contagem em 5 bytes");
    const stack = runProgram("LD BC,ABCDH\nPUSH BC\nLD BC,0000H\nPOP BC\nHALT");
    expect(stack.cpu.pair.BC() === 0xABCD && stack.cpu.r.sp === SP_START, "PUSH/POP devolve BC e fecha a pilha");
    const call = runProgram("CALL SUB\nHALT\nSUB: LD B,0FFH\nRET");
    expect(call.cpu.r.b === 0xFF && call.cpu.halted && call.cpu.r.sp === SP_START, "CALL/RET volta redonda");
    const callBytes = assemble("CALL SUB\nHALT\nSUB: LD B,0FFH\nRET");
    expect(callBytes.listing[0].text.join(" ") === "CD 04 80", "CALL resolve o endereço da etiqueta à frente");
    const memWrite = runProgram("LD HL,8100H\nLD (HL),42H\nHALT");
    expect(memWrite.cpu.mem[0x8100] === 0x42, "LD (HL),42H escreve na memória");
    const bit = runProgram("LD A,80H\nBIT 7,A\nHALT");
    expect(!bit.cpu.flag("Z") && bit.cpu.r.a === 0x80, "BIT 7 em 80H deixa Z apagada");
    const bitOff = runProgram("LD A,01H\nBIT 7,A\nHALT");
    expect(bitOff.cpu.flag("Z"), "BIT 7 em 01H acende Z");
    const jrFwd = runProgram("JR PULA\nLD A,99H\nPULA: LD B,01H\nHALT");
    expect(jrFwd.cpu.r.a === 0x00 && jrFwd.cpu.r.b === 0x01, "JR para etiqueta à frente resolve o deslocamento");
    const srl = runProgram("LD A,02H\nSRL A\nHALT");
    expect(srl.cpu.r.a === 0x01 && !srl.cpu.flag("C"), "SRL A desloca 02H para 01H");
    const jpTaken = runProgram("LD A,01H\nDEC A\nJP Z,PULO\nLD B,99H\nPULO: HALT");
    expect(jpTaken.cpu.r.b === 0x00, "JP Z toma o salto quando Z está acesa");
    const jpNot = runProgram("LD B,05H\nDEC B\nJP Z,PULO\nLD B,99H\nPULO: HALT");
    expect(jpNot.cpu.r.b === 0x99, "JP Z não salta quando Z está apagada");

    expect(parseNumber("%10100000") === 0xA0 && parseNumber("'A'") === 0x41 && parseNumber("$60") === 0x60 && parseNumber("0FFH") === 0xFF, "literais % binário, 'char', $hex e NNH");
    expect(evalExpr("12+2") === 14 && evalExpr("10-4") === 6, "expressões com sinal");
    const err8 = assemble("LD A,200H").errors[0];
    expect(err8 && err8.line === 1 && /8 bits/.test(err8.message), "estouro de 8 bits aponta a linha");
    expect(assemble("FROO A").errors[0].message.includes("não faz parte"), "mnemônico desconhecido vira erro");
    expect(assemble("RR").errors.length > 0 && assemble("SLA (IX)").errors.length > 0, "RR solto e IX fora do subconjunto");
    expect(assemble("LD A,DAA").errors.length > 0, "DAA não está no subconjunto");
    expect(assemble("JP LONGE").errors.some((e) => e.message.includes("LONGE")), "etiqueta inexistente nomeada no erro");
    expect(assemble("ORG 9000H").errors.some((e) => e.message.includes("ORG")), "ORG divergente é barrada");
    const listing = assemble("LD A,60H\nHALT").listing;
    expect(listing.length === 2 && listing[0].text.join(" ") === "3E 60" && listing[1].text.join(" ") === "76", "listagem casa com os bytes");
    const fixed = assemble("LD A,00H\nJR OK\nINC A\nOK: HALT").listing;
    expect(fixed[1].text.join(" ") === "18 01", "fixup de JR aparece na listagem");

    // trilha: valida certo, rejeita errado (controle negativo)
    const s1 = runProgram("LD A,60H\nHALT");
    expect(stageViolations(LAB_STAGES[0], s1.cpu, s1.result.bytes.length).length === 0, "estágio 1 valida com LD A,60H");
    expect(stageViolations(LAB_STAGES[1], s1.cpu, 3).length > 0, "estágio 2 NÃO valida com programa do estágio 1");
    const wrong = runProgram("LD A,61H\nHALT");
    expect(stageViolations(LAB_STAGES[0], wrong.cpu, 3)[0].includes("61H"), "a falta nomeia o valor errado");
    const s9 = runProgram("LD B,05H\nLOOP: DEC B\nJR NZ,LOOP\nHALT");
    expect(stageViolations(LAB_STAGES[8], s9.cpu, s9.result.bytes.length).length === 0, "estágio 9 valida com o laço");
    const s10 = runProgram("LD B,05H\nLOOP: DJNZ LOOP\nHALT");
    expect(stageViolations(LAB_STAGES[9], s10.cpu, s10.result.bytes.length).length === 0, "estágio 10 valida com DJNZ em 5 bytes");
    const s5 = runProgram("LD HL,8000H\nLD (HL),42H\nHALT");
    expect(stageViolations(LAB_STAGES[4], s5.cpu, s5.result.bytes.length).length === 0, "estágio 5 valida com a escrita em (HL)");
    expect(LAB_STAGES.every((s) => s.objetivo.split(/\s+/).length <= 12), "objetivos com no máximo 12 palavras");
    expect(LAB_STAGES.every((s) => s.fala && VOICES[s.voz]), "cada estágio fala pela boca de um personagem");
    expect(LAB_STAGES.every((s) => s.dicas.length === 3), "escada de dicas tem três degraus");
    expect(LAB_STAGES.length === 10, "trilha tem 10 estágios");

    return { passed: failures.length === 0, failures };
  }

  const Z80Lab = { ORG, SP_START, LAB_STAGES, VOICES, assemble, createCpu, runProgram, selfTest, parseNumber, evalExpr, stageViolations, countCodeLines, PROGRESS_KEY };
  if (typeof document !== "undefined") {
    Object.assign(Z80Lab, { attachAssemblyPage, loadProgress });
  }
  global.Z80Lab = Z80Lab;
})(typeof window !== "undefined" ? window : globalThis);
