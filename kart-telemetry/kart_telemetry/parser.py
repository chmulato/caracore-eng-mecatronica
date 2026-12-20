"""Parser e gerador do contrato serial $CCK (linha ASCII terminada em \\n).

Formato:
  $CCK,<seq_ms>,<session_tag>,<rpm>,<temp_c>,<batt_mv>,<ax_mg>,<ay_mg>,<az_mg>,<flags>*<HH>
  - <HH> = XOR de todos os bytes entre '$' (exclusivo) e '*' (exclusivo),
    hex maiusculo de 2 digitos.
  - <temp_c> e inteiro em decimos de grau Celsius (945 = 94,5 C).
  - <flags> e mascara hexadecimal de estados (0 = ok).

Os dois vetores pinados abaixo sao os mesmos do motor da PWA
(app/assets/js/kart.js, selfTest do MVP de kart): proves de interoperabilidade
entre o JavaScript publicado e este core Python.
"""
import re

VETOR_XOR_CONTRATO = ("CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00", "43")
VETOR_XOR_PONG = ("CCK,PONG", "71")

CAMPOS = ("seq_ms", "session_tag", "rpm", "temp_c", "batt_mv", "ax_mg", "ay_mg", "az_mg", "flags")
_RE_INT9 = re.compile(r"^-?\d{1,9}$")
_RE_UINT10 = re.compile(r"^\d{1,10}$")
_RE_TAG = re.compile(r"^[A-Za-z0-9_-]{1,16}$")
_RE_HEX = re.compile(r"^[0-9A-F]{1,4}$")
_RE_CRC = re.compile(r"^[0-9A-F]{2}$")


class FrameError(ValueError):
    """Frame rejeitado; .motivo espelha os rotulos do motor da PWA."""

    def __init__(self, motivo, detalhe=""):
        super().__init__(motivo + (": " + detalhe if detalhe else ""))
        self.motivo = motivo


def xor_checksum(corpo):
    """XOR byte a byte do corpo (mesma conta do kart.js: charCodeAt & 0x7f)."""
    soma = 0
    for ch in corpo:
        soma ^= ord(ch) & 0x7F
    return soma


def para_hex(valor):
    return format(valor & 0xFF, "02X")


def montar_frame(seq_ms, session_tag, rpm, temp_c, batt_mv, ax_mg, ay_mg, az_mg, flags=0):
    """Gera uma linha $CCK valida, com checksum e \\n final, a partir de inteiros."""
    corpo = "CCK,%d,%s,%d,%d,%d,%d,%d,%d,%02X" % (
        int(seq_ms), session_tag, int(rpm), int(temp_c), int(batt_mv),
        int(ax_mg), int(ay_mg), int(az_mg), int(flags, 16) if isinstance(flags, str) else int(flags))
    return "$" + corpo + "*" + para_hex(xor_checksum(corpo)) + "\n"


def parse_frame(linha):
    """Valida e decompoe uma linha $CCK.

    Devolve dict com 'tipo' (TELEMETRIA, PONG ou ACK) + os campos do contrato
    + 'raw'. Flags vira inteiro. Lanca FrameError com .motivo em 'prefixo',
    'checksum', 'crc', 'campos' ou 'numeros'. A ordem dos checages, as
    larguras dos campos e o case do checksum replicam parseFrame() do
    kart.js quadro a quadro, para que Python e navegador descartem o mesmo
    frame pelo mesmo motivo (e aceitem o mesmo PONG e o mesmo ACK).
    """
    texto = linha.rstrip("\r\n")
    if texto.startswith(">"):
        return {"tipo": "ACK", "texto": texto[1:].strip(), "raw": texto}
    if not texto.startswith("$"):
        raise FrameError("prefixo", texto)
    estrela = texto.rfind("*")
    if estrela <= 1:
        raise FrameError("checksum", texto)
    corpo = texto[1:estrela]
    crc = texto[estrela + 1:]
    if not _RE_CRC.match(crc) or para_hex(xor_checksum(corpo)) != crc:
        raise FrameError("crc", texto)
    partes = corpo.split(",")
    if partes[0] != "CCK":
        raise FrameError("prefixo", texto)
    if len(partes) == 2 and partes[1] == "PONG":
        return {"tipo": "PONG", "raw": texto}
    if len(partes) != 1 + len(CAMPOS):
        raise FrameError("campos", texto)
    valores = dict(zip(CAMPOS, partes[1:]))
    if not _RE_UINT10.match(valores["seq_ms"]):
        raise FrameError("numeros", texto)
    if not _RE_TAG.match(valores["session_tag"]):
        raise FrameError("campos", texto)
    for campo in ("rpm", "temp_c", "batt_mv", "ax_mg", "ay_mg", "az_mg"):
        if not _RE_INT9.match(valores[campo]):
            raise FrameError("numeros", texto)
    if not _RE_HEX.match(valores["flags"]):
        raise FrameError("numeros", texto)
    quadro = {campo: int(valores[campo]) for campo in CAMPOS
              if campo not in ("session_tag", "flags")}
    quadro["flags"] = int(valores["flags"], 16)
    quadro["session_tag"] = valores["session_tag"]
    quadro["tipo"] = "TELEMETRIA"
    quadro["raw"] = texto
    return quadro
