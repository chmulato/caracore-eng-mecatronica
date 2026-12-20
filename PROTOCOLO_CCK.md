# PROTOCOLO CCK — Telemetria de Kart (Modo Rebeldia)

> Canônico em 20/12/2026. Este arquivo é a autoridade da rota serial entre o
> microcontrolador do kart e o app Universo Rebeldia. O que o firmware manda, o
> que o app faz com o que recebe e onde grava — tudo cabe aqui.
> Implementação: `app/assets/js/kart.js` (parser, simulador, store, missões).

## 1. Quadro físico e emolduramento

- UART **115200 8N1**, uma linha ASCII por frame, terminada em `\n`.
- O parser opera **linha a linha** e tolera pacotes TCP/serial arbitrários:
  o buffer acumula e só processa após cada `\n`; `\r\n` é aceito.

## 2. Gramática do frame

```
$CCK,<seq_ms>,<session_tag>,<rpm>,<temp_decidegc>,<batt_mv>,<ax_mg>,<ay_mg>,<az_mg>,<flags_hex>*<HH>\n
```

| Campo | Tipo | Regra de validação |
|---|---|---|
| `seq_ms` | inteiro ≥ 0, monotônico | 1–10 dígitos; reinício por power-cycle tolerado |
| `session_tag` | string | `[A-Za-z0-9_-]{1,16}` |
| `rpm` | inteiro | 0–~11000 (ex.: 4500) |
| `temp_decidegc` | inteiro | décimos de °C (945 = 94,5 °C) |
| `batt_mv` | inteiro | milivolts (12480 = 12,48 V) |
| `ax_mg` / `ay_mg` / `az_mg` | inteiro assinado | milig (−340; az em repouso ≈ 1000) |
| `flags_hex` | hex maiúsculo 1–4 dígitos | bit 0x01 ECU ativa · 0x02 temperatura crítica · 0x04 IMU saturada |
| `HH` | 2 hex maiúsculas | checksum |

**Checksum:** XOR de **todos os bytes entre `$` (exclusivo) e `*` (exclusivo)**,
incluindo o prefixo literal `CCK` e as vírgulas.

Vetores dourados (verificados no gate `Kart.selfTest()`):

```
$CCK,1000,TREINO01,4500,945,12480,120,-340,1010,00*43   (telemetria do contrato)
$CCK,PONG*71                                            (resposta ao PING)
```

## 3. Comandos host → micro (mesmo canal, mesma emolduração textual)

| Comando | Linha enviada | Resposta esperada |
|---|---|---|
| Alive | `PING\n` | `$CCK,PONG*71\n` |
| Taxa | `RATE,<hz>\n` (10/20/50) | telemetria passa no regime pedido |
| Marco | `MARK,<label>\n` | eco `> MARK,<label> OK\n` |

Linhas iniciadas por `>` são **ACKs de comando**: reconhecidas, exibidas no
painel, nunca contadas como amostra nem como descarte.

## 4. Política de resiliência (regra dura)

1. Linha sem `$` inicial, com `CCK` ausente, com contagem de campos errada, com
   campo numérico inválido ou com XOR divergente → **descartar e continuar**;
   **incrementa** `crc_errors` da sessão ativa.
2. **Jamais truncar ou corromper a sessão inteira** por uma linha podre.
3. Gravação em lote: flush a cada **250 ms ou 100 amostras** (o que vier antes),
   numa transação por lote — equivalente funcional do `PRAGMA journal_mode=WAL`
   + batch do coletor Python de bancada.
4. UI alimentada por ring buffer de **120 amostras**; pinturas throttled a
   ~20 Hz. A gravação não depende da pintura: replay pesado não perde frame.

## 5. Persistência

O motor físico no navegador é **IndexedDB** (a decisão do dono: Web Serial
direto na PWA; `sql.js`/WASM foi recusado pela regra 2 do repositório — zero
dependência externa de execução). O **formato lógico replica 1:1** o esquema
SQLite da bancada:

| Tabela SQLite | Object store | Chave |
|---|---|---|
| `kart_sessions` | `sessions` | `id` autoIncrement |
| `telemetry_samples` (+ índice `session_id,seq_ms`) | `samples` (+ índice `by-session-seq`) | `id` autoIncrement |
| `session_markers` | `markers` | `id` autoIncrement |
| `rebellion_missions` | `missions` | `id` (seed 4 regras) |
| `mission_evaluations` | `evaluations` | `id` autoIncrement |

Colunas `BOOLEAN` viram `true/false`; `NOT NULL`/faixas são garantidos pelo
validador do parser (nenhuma linha inválida chega ao store). O DDL literal do
brief (WAL, foreign keys, `CHECK (seq_ms >= 0)`) continua a referência para o
futuro coletor Python/desktop — ele está reproduzido na seção 8 do brief e
testado espelhadamente aqui.

## 6. Missões (regras determinísticas, avaliadas offline)

`rule_json` em formato fechado: `{mode: "window"|"any", count: N, all: [cond]}`,
`cond = {field, op, value}` com `op ∈ {>, >=, <, <=, abs>, abs>=, bit}`.

| Missão | Cap. | Gatilho |
|---|---|---|
| `CAP03_RUIDO_IMU` | 3 — A Lógica do Bit | 12 amostras seguidas com \|ay\| > 1600 mg |
| `CAP05_QUEDA_TENSAO` | 5 — Sistemas Raiz | 8 seguidas com rpm > 2500 **e** batt < 11600 mV |
| `CAP08_SUPERAQUECIMENTO` | 8 — O Cérebro do Robô | 25 seguidas com temp > 102,0 °C |
| `CAP13_PONTE_H` | 13 — A Rebeldia da Mecatrônica | ≥ 1 amostra com flag 0x04 armada |

Avaliação dupla: ao vivo (streak incremental) grava a conclusão no instante do
gatilho; no encerramento, o feixe completo é reavaliado e cada veredito
(passou/não passou) é registrado em `evaluations` — histórico auditável.

## 7. Simulador (MCU substitute)

`createSimulator(seed = 7)`: 520 passos de 50 ms sintéticos com LCG determinístico.
Perfis: RPM senoidal, temperatura subindo até o platô de 103 °C, queda de bateria
sob carga, rajada lateral na volta 3, saturação de IMU no passo 400; **1 frame a
cada 97 sai com XOR podre** (exercita `crc_errors`); marco `LAP` a cada 120
passos. Mesma seed → mesma sequência byte a byte (provado no gate).
`createReplay(n)`: gerador plano para soak (12 000 frames ≈ 10 min @20 Hz).

## 8. Exportação

`Exportar CSV` → colunas `seq_ms,recorded_at_utc,rpm,temp_decidegc,batt_mv,ax_mg,ay_mg,az_mg,flags`.
`Exportar JSON` → snapshot `{sessão, amostras, marcadores, avaliações, missões}`.
Conteúdo determinístico para a mesma sessão (só `exportadoEmUtc` muda); o destino
é a planilha de coaching, sem depender do app aberto.

## 9. Compatibilidade

Este contrato **aposenta** o formato NMEA informal `GPGGA`-like descrito no
Capítulo 13 do livro; o parser rejeita esse formato de forma limpa
(`erro: prefixo`) e o painel explica a migração. Como o firmware ainda não
existe, não há dispositivo em campo a preservar.
