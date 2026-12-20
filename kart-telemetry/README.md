# Kart Telemetry — MVP de telemetria serial `$CCK` + SQLite (WAL)

Modulo separado da PWA para o kart ligado a *A Rebeldia da Mecatrônica*.
100% local: stdlib do Python 3 (`sqlite3`, `json`, `csv`, `re`). Zero nuvem,
zero token, zero telemetria remota, zero script de anúncio.

## Contrato da linha

```
$CCK,<seq_ms>,<session_tag>,<rpm>,<temp_c>,<batt_mv>,<ax_mg>,<ay_mg>,<az_mg>,<flags>*<HH>\n
```

- `<temp_c>` em décimos de °C (`945` = 94,5 °C); `<flags>` em hex (`00` = ok);
- `<HH>` = XOR de tudo entre `$` e `*` (exclusivos), hex maiúsculo de 2 dígitos;
- linha malformada ou com XOR divergente é **descartada contando `crc_errors`**
  — a sessão inteira continua valendo.

Os vetores `*43` (frame do contrato) e `*71` (`CCK,PONG`) são os mesmos pinados
no selfTest do motor da PWA (`app/assets/js/kart.js`), o que amarra Python e
navegador no mesmo cálculo.

## Rodar os testes (da raiz do repositório)

```
python -m unittest discover -s kart-telemetry/tests -v
```

## Rodar o simulador de bancada (sem hardware)

```
python kart-telemetry/kart_telemetry/simulator.py --frames 520 --db simulacao-telemetria.sqlite
```

Saída: contagem de frames, gravados, podres, `crc_errors` e o veredito da
missão `CAP05_QUEDA_TENSAO`. O banco `.sqlite` criado é só seu — fica na pasta
onde você apontar `--db`, nunca em lugar versionado.

## Estrutura

- `kart_telemetry/parser.py` — parse, XOR e gerador de frames válidos;
- `kart_telemetry/store.py` — SQLite em WAL, 5 tabelas, lote, marcadores,
  avaliação de regra e snapshot JSON/CSV;
- `kart_telemetry/simulator.py` — fluxo determinístico com queda de tensão,
  rajada de flags e linha podre a cada 97 frames;
- `tests/test_telemetry.py` — os 4 portões: parser/XOR, WAL+integridade,
  regra de missão e exportação JSON/CSV.
