# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui.

O formato segue de forma aproximada o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o versionamento segue o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

O projeto reúne duas frentes:

* o **livro** `A Rebeldia da Mecatrônica`, em `capitulos/`;
* a **plataforma Universo Rebeldia**, em `app/`.

---

## [Não lançado] - 2026-12-19

Fechamento da operação «A Rebeldia da Mecatrônica» e sincronização do par
livro <-> loja.

### Adicionado

* **20/12/2026** (lote local, sem push): **os seis bustos de dialogo da cerca
  ganham os rostos canonicos dos personagens** — `alex-foco/alerta/fechado`
  eram uma mulher ruiva de oculos de protecao desenhada, e `devia-contrato/
  objecao/ok` eram outra figura pintada; nenhum dos dois batia com a arte que a
  vitrine e o livro ja usam. As seis imagens de `icons/portraits/` saem
  refeitas das proprias referencias do dono (Alex fotografica, Devia pintada),
  em 256x256 RGB WebP, no recorte circular de 56 px com `object-fit: cover`.
  Peso: 59.690 -> 63.586 B o conjunto (teto do selftest 122.880 B; cada
  arquivo entre 1.000 e 40.960 B). Digests: `864eb7dfe141` -> `0d90d4ee3b9f`,
  `a08160b24668` -> `dbf51e0029f9`, `32c9c55ce324` -> `713a84cb7786`,
  `6cec0c1077f1` -> `fdbfe7dff4a3`, `cc173f5ef479` -> `967ad6d546d3`,
  `1597537096a3` -> `233a616e0fe5`. O espelho `docs/pwa-mecatronica/` recebe os
  mesmos 6 blobs; `app.js`, `styles.css`, `index.html` e o `PRECACHE` nao se
  mexem porque os nomes dos arquivos sao os mesmos (12 caminhos no lote: 6 de
  fonte + 6 de espelho). Cache da missao
  **v14 -> v15**, com o pino do selftest e os do smoke (inclusive a variavel
  `v14Key`, que passa a `chaveCache` para nao mentir na proxima subida) no
  mesmo commit. Selftest **53/53**, `tests/test_pwa.py` **24/24** (a guarda do
  espelho byte a byte e a contagem de 17 arquivos da cerca passam), smoke
  **rc 0** com o SW v15 no ar e os 17 itens do precache; os dois retratos do
  primeiro bloco carregam com `naturalWidth=256` em 390 e em 1280, sem cair no
  selo de letra.
* **20/12/2026** (lote local, sem push): **paridade do parser $CCK com o motor
  da PWA** — `kart_telemetry/parser.py` passa a seguir quadro a quadro a ordem
  de checagem de `parseFrame()` em `app/assets/js/kart.js`: `>` vira ACK e
  `$CCK,PONG*71` vira PONG (antes o Python recusava os dois), o `prefixo` é
  conferido antes do `checksum`, a largura do `seq_ms` trava em 10 dígitos e a
  dos seis inteiros em 9 (antes o Python aceitava números largos que o navegador
  rejeitava), a tag inválida sai como `campos` e o checksum só passa em hex
  maiúsculo. Dois testes novos pinam a tabela de motivos (9 quadros) e os dois
  tipos aceitos; a régua externa deu **14/14 vereditos idênticos** entre Python
  e Node no mesmo lote de quadros (antes: 6 divergências em 12). Suíte do
  módulo: 17/17.
* **20/12/2026** (lote local, sem push): **dois acabamentos da missão Três Dedos**
  — a cena só abre depois de `resposta.ok` (um 404 na carga agora nomeia o HTTP
  em vez de quebrar em JSON), e a ficha da aba História imprime o título canônico
  do personagem: a Devia passa a exibir «Integradora Suprema do Reino OIDC»,
  campo que o roteiro carregava e a tela nunca mostrava. `styles.css` ganha
  `.ficha .titulo`; o espelho `docs/pwa-mecatronica/` recebe os mesmos blobs;
  cache da missão **v13 -> v14**, com o pino do selftest e do smoke no mesmo
  commit. Selftest **53/53** e smoke **rc 0** (Playwright 1.48.0) na ponta.
* **20/12/2026** (lote local, sem push): **reciprocidade com a loja da escola —
  a vitrine nomeia o Caracol Lab e devolve o link da ficha** — `compile_html.py`
  (+5/−1) e `docs/index.html` regenerado (+3/−1): a frase do ápice passa a
  «Um livro da Cara Core Informática **e material da escola Caracol Lab**:
  engenharia contada como história, com desafios práticos»; a gaveta de navegação
  ganha `Caracol Lab · escola ↗` → `https://caracol.caracore.com.br/`; o rodapé
  ganha `Wiki da escola · ficha do livro` →
  `https://caracol.caracore.com.br/wiki/projeto-rebeldia.html`. **Nenhum binário
  novo e nenhuma carga externa**: são três âncoras, o `PRECACHE` e os
  `service-worker.js` não se mexem, e o app fica intocado de propósito — mexer em
  `docs/app/index.html` exigiria subir a revisão do cache e reabrir o portão da
  PWA por uma linha de texto.
  **Deriva achada ao medir (e consertada aqui):** o gerador **não** emitia as duas
  linhas do CTA da missão que `ef25fa9` escreveu à mão na vitrine — um
  `python compile_html.py` apagava o selo «Três Dedos · Missão de bancada» e o
  botão «Abrir a missão Três Dedos», e o `test_ctas_point_to_support_app` era
  justamente o portão que cairia. As duas linhas entram no molde. Prova: regenerar
  a partir do commit anterior, numa cópia limpa, dava **−2** linhas; regenerar
  agora dá **exatamente as minhas 3** e a segunda rodada é **byte-idêntica**
  (gerador idempotente).
  **Portão 24/24 antes × depois** (`python -m pytest tests/ -q`, 65,34 s →
  41,57 s), com os pinos remidos: `ecosistema.html#roadmap` ainda **2** na
  vitrine, `class="character-card"` ainda **5**, `Três Dedos` presente,
  `ecossistema#roadmap` (o quebrado) ausente dos quatro arquivos varridos.
  `git diff --check` rc 0, BOM 0, U+FFFD 0, blobs em LF como antes.
  **Dependência de ordem declarada:** a ficha ainda é **404 no ar** — os commits
  da loja (`2ea968b`, `24b696e`, `95f624b`, `af6ab00`) não foram empurrados. Se só
  a casa do livro subir, o rodapé aponta para página que não existe; a ordem
  segura é **loja → casa do livro**.
  **Correção de registro (commit seguinte, `docs(changelog)`):** a mensagem de
  `d20e6ee` grafa `CHANGELOG.md (+31/−0)`; o numstat real do commit é **+29/−0**
  (29 + 5/1 + 3/1 = 37 linhas postas, 2 tiradas). O arquivo nunca teve o número
  errado — quem errou foi a mensagem, e o histórico fica como está.
* **20/12/2026** (lote local, sem push): **guia de leitura na aba História — a
  etapa de agora explicada para leigo + a fila do que já se aprendeu** — a aba
  passa a abrir, sempre, com um painel entre a história e as fichas:
  «O desafio de agora: <habilidade>», a linha da etapa («Etapa 3 de 4 · Sensor —
  O número que não se mexe»), o texto de orientação em prosa simples, o que a
  etapa ensina e a lista do que o jogador já atravessou (selo + habilidade + a
  lição + a máquina religada). No caso fechado o painel troca o desafio aberto
  pelo «Percurso cumprido: o que o caso deixou» com as **quatro** lições na fila.
  `data/cenario-tres-dedos.json` (12/4): `desafio.guia` + `desafio.licao` ×4,
  escritos com régua medida — **3 frases, nenhuma acima de 24 palavras**, guia de
  205–235 caracteres e lição de 9–11 palavras, e **nenhum guia copia a intenção
  de uma opção** (a sonda varre as 12 jogadas). `js/app.js` (93/4): a função pura
  `guiaDaEtapa(cenario, progresso)` (exportada na API, testada no Node), o painel
  `guiaDaEtapaNo()` no `renderHistoria`, o botão que devolve à bancada e
  `trocarAba()` extraído da troca de abas (antes duplicada no ouvinte); o
  validador recusa etapa sem `guia`/`licao`. `styles.css` (57/0): `.guia` com
  filete de ouro, `.guia-ir` com piso de 44 px e largura total até 460 px,
  visto `✓` em cada item da fila. Cache **v12 → v13**, `PRECACHE` ainda com os
  mesmos **17** itens (zero arquivo novo, zero rede). Selftest **46 → 51**
  (contrato de leitura, `guiaDaEtapa` nos três estados, dois dentes por mutação e
  as marcações do render/CSS); smoke com sonda do guia no **nascimento** (1 de 4,
  caminho vazio), no **meio** (2 de 4, 1 selo na fila), no **caso fechado**
  (4 lições na ordem, sem desafio aberto) e o painel medido nos **5 viewports**
  com botão ≥ 44 px. **Dentes medidos contra o artefato do HEAD: 0 painéis
  `.guia`, 0 `.aprendido-item`, 0 `.guia-ir`, `guiaDaEtapa` `undefined` e o
  validador antigo devolvendo 0 erros para um cenário sem guia** — as guardas
  novas mordem o pacote anterior. Achado do próprio lote: o botão novo tornou
  ambíguo o clique por nome «Bancada» (2 elementos) — os cliques de aba foram
  pinados em `[data-abar="bancada"]`. Fotos inspecionadas 1280 e 320 px nos três
  estados. Portão `test_pwa.py` **24/24** com espelho **17/17** e numstat igual
  ao da fonte; lote **10 caminhos, +490/−32**.

* **20/12/2026** (lote local, sem push): **premiações lúdicas da frota do
  magazzino no «Três Dedos»** — cada gaveta certa agora religa uma máquina da
  história e a coroa final desfila a frota inteira. As quatro máquinas vêm do
  capítulo 4 («A Saudação de Três Dedos no Magazzino»), na ordem do método:
  **esteira** (Observar) -> **empilhadeira elétrica** (Relacionar) ->
  **transelevador** (Verificar) -> **AMR 12** (Concluir), ecoando o «as esteiras
  começaram a roncar de novo» e o «gigante de aço acordou» do próprio capítulo.
  O JSON ganha `maquina` + `frase` em cada `desafio` (8/0); `app.js` (77/4)
  ganha `FROTA_MAGAZZINO`, `BOT_NOME` e `buildBot()` — os quatro mascotes são
  **SVG gerado em código**, como a cena, então **zero arquivo novo e zero
  pedido de rede**: o `PRECACHE` segue com os mesmos 17 itens. A faixa de etapa
  mostra o mascote + ★/✓ + a frase da máquina («a esteira do magazzino voltou a
  roncar — primeira máquina religada.») e o caso fechado troca o selo único por
  **desfile dos 4 com pop escalonado** (0,09/0,18/0,27 s) e a coroa «magazzino
  acordado: 4 de 4 máquinas religadas»; o resumo canta a mesma conta. O
  validador recusa bloco sem `maquina`/`frase` e máquina fora do magazzino.
  `styles.css` (30/1): `.bot` 54 px (44 px e 38 px na faixa de 460 px, onde a
  faixa abraça os mascotes com `flex-wrap`), `olho` em ouro e o
  `prefers-reduced-motion` desliga o pop dos bichinhos. Cache **v11 -> v12**;
  selftest **42 -> 46** (contrato das máquinas na ordem, dois dentes por
  mutação — bloco sem `maquina`/`frase` e `maquina: "guindaste"` — e o grupo do
  desfile); smoke com sonda do mascote por bloco (`.bot[data-bot=...]`) e do
  desfile de 4 na coroa, com os 5 viewports ainda limpos. **Dente medido contra
  o artefato do HEAD: a faixa anterior sai com 0 mascotes**, então a sonda não
  é decorativa. Fotos conferidas a 1280 e 320 px (faixa de etapa e desfile).
  Correção de consistência no mesmo lote: as duas strings visíveis dizem
  «máquinas religadas» com acento, como o resto da prosa; as mensagens do
  validador seguem ASCII por convenção da casa. Portão `test_pwa.py` **24/24**
  com o espelho repassado **17/17** (numstat espelho × fonte igual linha a
  linha); lote inteiro **10 caminhos, +305/−28**.

* **20/12/2026** (lote local, sem push): **varredura responsiva da tela do
  desafio «Três Dedos» (celular, tablet e desktop)** — auditoria em
  10 larguras × 4 estados (320 a 1600, retrato e paisagem) fechou com
  **0** estouros de borda, **0** cortes de texto e **0** alvos de toque
  abaixo de 44 px. Dois defeitos medidos foram tapados: **(a)** os rótulos
  do circuito SVG caíam para ~7 px de tela a 320 px — ganharam classes
  próprias (`rot`, `leitura`) e uma mídia de 460 px os sobe para 10,5/9
  unidades (9,0 px reais), com as peças apagadas a 0,55 e os rótulos da
  escada em 0,62rem para «Diagnóstico» e «Encerrado» deixarem de se tocar;
  **(b)** a faixa de selo escalava a própria caixa no pop (medido: 648 px
  num viewport de 640; 752 num de 740) — agora a faixa entra por translação
  vertical e o pop com escala ficou só no glifo. Cache v10 -> v11; selftest
  39 -> 42 (classes da cena, dentes da mídia de 460 px e da translação da
  faixa); smoke varre 320x568/390x844/640x360/768x1024/1280x800 com censo
  de rótulos sem choque e sonda do pop a 640x360 (dente provado contra o
  CSS do HEAD), e o portão `test_pwa.py` segue 24/24 com o espelho
  repassado 17/17.

* **20/12/2026** (lote local, sem push): **visão linear da jornada +
  premiação por etapa na missão «Três Dedos»** — acima da escada, uma barra
  contínua que anda **só com acerto** (25% por gaveta, transição suave) e
  registra **cada erro como losango ferrugem** na casa do bloco onde
  aconteceu, com legenda «Progresso: N de 4 gavetas · M tropeços
  registrados» e `role="progressbar"` com valores sonoros. Ao fechar cada
  gaveta, uma **faixa de condecoração** popa em dourado nomeando o selo
  conquistado — ★ «Selo da Observação/Comparação/Prova Direta/Registro» com
  a frase do mérito («de primeira, sem um risco» vs «o tropeço ficou
  marcado na barra») — e o degrau correspondente da escada dá um pulso de
  pop; no caso fechado, a **coroa âmbar** «Selo do Caso Fechado — mural
  completo: 4 de 4 selos». O roteiro ganhou `desafio.selo` por bloco +
  `fim.selo`, e o `validarCenario` agora recusa bloco sem selo e fim sem
  coroa (dentes provados). Função pura nova `linhaDoProgresso` (total,
  feitos, pct, tropeços por casa) exportada na API. Cache v9 -> v10;
  selftest 35 -> 39 (matemática da barra em caminho sujo e limpo, marcas do
  DOM, transição e reduced-motion das animações novas); smoke confere barra
  em 0% no nascimento, losango após o erro sem mover a barra, faixa de selo
  com glifo certo nos 4 blocos clicados, barra 100% no encerramento e
  zeragem total no reinício. Fotos inspecionadas: tropeço, visto, estrela,
  coroa e o selo a 390 px (trilho 358 px, sem overflow).
* **20/12/2026** (lote local, sem push): **desafio visual dentro da gaveta na
  missão «Três Dedos»** — cada bloco passa a mostrar um painel do desafio
  antes da pergunta: selo «Desafio N de 4», a **habilidade do método** em
  ordem (Observar → Relacionar → Verificar → Concluir), o **circuito da
  máquina desenhado em SVG inline** (garra, mangueira com válvula, sensor com
  mostrador «6,0 bar», caderno de registro — zero arquivo novo, zero carga
  externa) com a peça do desafio **acesa sob halo âmbar tracejado** e as
  demais apagadas, e uma **lei** que orienta o critério da resposta certa
  sem nomear nenhuma jogada (o selftest veda copiar a intenção de qualquer
  opção). O `validarCenario` agora recusa bloco sem `desafio` (habilidade,
  peça, lei) ou com peça fora da cena — dente provado. Cache v8 -> v9;
  selftest 30 -> 35 (contrato do JSON por bloco, recusa de bloco sem
  desafio, ordem painel→pergunta no código, apagamento das peças e
  reduced-motion do halo); smoke confere chip + peça acesa nos 4 blocos,
  sumiço do painel no caso encerrado e volta ao Observar no reinício. Fotos
  inspecionadas em 1280 (4 blocos) e 390 px (cena 328×114, sem overflow).
* **20/12/2026** (lote local, sem push): **mapa gráfico do caso na missão
  «Três Dedos»** — a bancada ganha uma escada visual de 5 degraus (Sintoma →
  Mangueira → Sensor → Diagnóstico → Encerrado) desenhada a partir do
  progresso real, com quatro estados: estrela dourada = passou de primeira
  (destreza), visto verde = passou mas tropeçou antes, âmbar pulsando = onde
  você está, apagado = o que falta. Abaixo da escada, uma linha de contagem
  com concordância de número («Falta 1 passo» / «Faltam 3 passos») e uma
  legenda fixa. Os degraus vêm da **rota das respostas corretas** (percorrida
  pelo motor, não de um desenho à mão), cada bloco do roteiro ganhou o campo
  `atalho` com o nome curto, e o tropeço é lido do histórico de escolhas que
  o motor já gravava (`{bloco, opcao, acertou}`). Acessibilidade: cada degrau
  tem rótulo sonoro («Mangueira: acertou de primeira»), o degrau atual marca
  `aria-current="step"` e o pulso obedece a `prefers-reduced-motion`.
  Ferramentas novas exportadas na API: `passosDoCaso` e `estadoPasso`
  (funções puras, testáveis sem navegador). Cache da missão v7 -> v8; o
  selftest sobe para 30 e ganha três verificações (escada de 5 degraus
  nomeados, distinção destreza/tropeço/atual/falta com controle de estado, e
  a ordem das regras de cor no CSS — a foto do lote pegou a estrela nascendo
  verde porque a regra genérica de «feito» vinha depois e pisava a dourada);
  o smoke confere o mapa em três momentos clicados: início (1 atual + 4
  apagados), encerramento (3 estrelas + 1 tropeço + visto final, zero atual)
  e reinício (tudo zerado). Fotos do mapa a 1280 e 390 px sem overflow.
* **20/12/2026** (local quando escrito · publicado no push `ef25fa9..54da53c`): **Devia ganha a explicação do reino de
  origem para leigos** — a ficha da personagem na aba «História» da missão
  «Três Dedos» recebe o campo `reino`: uma explicação em linguagem leiga (o
  reino onde as entidades federadas — cada loja, sistema e robô — combinam
  entre si quem é quem e até onde vai a palavra de cada um) e o convite para
  conhecer o **Reino da Identidade Federada (Reino OIDC)** em
  `https://oidc.caracore.com.br/`, vivo (HTTP 200) e conferido antes de o
  convite ser publicado. O link renderiza `target="_blank"` com
  `rel="noopener noreferrer"` e não gera tráfego de existir: o smoke reconfere
  a sessão com zero requisições externas e mede o alvo de toque do convite
  (≥44 px). Divergência medida e declarada: o despacho grafou «Reino das
  *Entidades* Federadas», mas o título publicado no domínio é «Reino da
  *Identidade* Federada» — a copy seguiu o título do site para o visitante
  chegar numa porta com o nome que lê na ficha, e «entidades federadas»
  permanece como termo dentro do convite. Cache da missão v6 -> v7; o gate
  sobe para 27 auto-verificações (URL pinada, noopener, piso de 44 px e zero
  tráfego do convite) e o smoke ganha a perna clicada da aba História.

* **19/12/2026** (local quando escrito · publicado no push `fec1093..ef25fa9`): o CTA da vitrine e da barra lateral
  passa a nomear a aplicação de apoio recém-publicada na cerca — a missão
  **Três Dedos: o Vazamento**. `docs/index.html` ganha o botão «Abrir a missão
  Três Dedos» (`pwa-mecatronica/`) ao lado do Universo Rebeldia e o selo
  «Três Dedos · Missão de bancada»; a barra lateral do app ganha a entrada
  `../pwa-mecatronica/` nos dois espelhos (`app/` e `docs/app/`). A PWA de
  apoio passa a ser publicada como espelho commitado em
  `docs/pwa-mecatronica/` — 17 arquivos byte-idênticos a `pwa-mecatronica/`,
  com `tests/` fora do espelho. Cache v25 -> v26; o gate ganha a guarda
  anti-deriva do espelho (cotejo byte a byte, censo de arquivos soltos e
  pino dos CTAs), subindo de 21 para 24 verificações.
* **19/12/2026** (local quando escrito · publicado no push `fec1093..ef25fa9`): **Laboratório de Assembly Z80** — o
  app ganha a tela `#/z80`: um Z80 de bolso (montador + CPU + 64 KB de
  memória) escrito do zero, sem dependência de execução; `LD A,60H` monta
  `3E 60` e registradores, flags (lâmpadas S Z H PV N C), listagem, últimos
  ciclos e visão de memória mudam ao vivo. A gamificação é uma trilha de
  **10 objetivos de no máximo 12 palavras** narrada pelos personagens do
  acervo — o diário de **Alex Senior** (gavetas, escriturário, luzinhas e o
  lápis na página), a **Devia do Reino OIDC** (a pilha de pratos da
  integração) e **Alex moderno** (o laço que varre o galpão) — amarrada aos
  capítulos 1, 2, 4, 5 e 6 com os termos leigos do próprio livro, validada
  pelo **estado da máquina no HALT** e não pelo texto digitado:
  só o próximo objetivo pendente é avaliado, as dicas (escada 1→2→3) abrem
  só quando pedidas e a resposta recusada nomeia a única falta. Passo (F8),
  Rodar até o HALT (F9), Reiniciar, base de memória configurável e trilha
  zerável; o progresso persiste em `localStorage`. Subconjunto declarado —
  `(IX)`, blocos, IN/OUT, DAA e interrupções ficam fora, e mnemônico fora do
  subconjunto vira erro com número de linha. `Z80Lab.selfTest()` roda ~45
  vetores de codificação e de flags computados à mão dentro do gate, com
  controle negativo (o estágio 2 não aceita o programa do estágio 1). Cache
  v24 -> v25; gate sobe para 21 exercendo o caminho real na página: digitar
  `LD A,60H`, ver A=60H, ver o estágio 1 concluir, conferir a persistência
  após recarga e ver o `FROO A` acusar «linha 1».
* **19/12/2026** (local quando escrito · publicado no push `fec1093..ef25fa9`): **MVP de Telemetria de Kart (Modo
  Rebeldia)** — o app ganha a tela `#/kart` com o contrato serial CCK
  canônico: frame `$CCK,<seq_ms>,<tag>,<rpm>,<temp>,<batt>,<ax>,<ay>,<az>,<flags>*<HH>`
  com XOR de `$` a `*` (vetores do contrato `*43` e do PONG `*71` pinados no
  gate), comandos `PING`/`RATE,<hz>`/`MARK,<label>` e política de resiliência
  «linha podre fora, sessão inteira intacta» com contador `crc_errors`.
  Ingestor **Web Serial direto na PWA** (115200 8N1) com botão honesto quando o
  navegador não expõe a porta, mais **simulador determinístico** (seed 7, 520
  passos, 1 frame podre a cada 97, marcos de volta a cada 120) como substituto
  do microcontrolador. Persistência em IndexedDB com o **formato lógico 1:1**
  das cinco tabelas do brief (sessions/samples/markers/missions/evaluations,
  índice sessão+seq, lotes de 250 ms ou 100 amostras) — `sql.js`/WASM recusado
  pela regra de zero dependência de execução. Quatro missões de diagnóstico
  ligadas aos capítulos 3, 5, 8 e 13 (`CAP03_RUIDO_IMU`, `CAP05_QUEDA_TENSAO`,
  `CAP08_SUPERAQUECIMENTO`, `CAP13_PONTE_H`) em `rule_json` próprio, avaliadas
  100% offline com registro em `mission_evaluations`; painel com RPM,
  temperatura, bateria, IMU, status do enlace, descartes por CRC e delta de
  voltas estimado pelo relógio do micro; exportação **JSON e CSV**
  determinística. Contrato canônico registrado em `PROTOCOLO_CCK.md` (raiz,
  não publicado). Cache v23 -> v24; gate sobe para 20 com o soak de 12.000
  frames (~10 min a 20 Hz) provando zero perda, anel de 120 intacto e
  gravação conferida após recarga.
* **20/12/2026** (local quando escrito · publicado no push `fec1093..ef25fa9`): o app ganha CTA de instalação próprio
  na barra lateral (`#install-cta`, botão com o visual do CTA da loja):
  invisível até o navegador oferecer a instalação; some se o app já roda
  instalado; ao aceitar informa «aparece na sua tela inicial»; ao recusar
  diz «Sem problema» e aponta Configurações — sem martelar. O `appinstalled`
  fecha o ciclo. O botão de Configurações passa a compartilhar o mesmo
  `offerInstall()` (um convite só consumido). CSS: `button.sidebar-cta` com
  foco visível global, alvo ≥44 px e correção de `[hidden]` que a classe
  anulava. Cache v22 -> v23; gate sobe para 19 com o contrato honesto do CTA
  (invisível → convite falso → visível → recusar → reconvite → aceitar →
  instalado), exercitado com a gaveta aberta no celular de 390 px.
* **19/12/2026** (publicado em `8e0b778`): `docs/robots.txt` — o site respondia
  404 para robôs de busca; política mínima `User-agent: * / Allow: /`, sem
  sitemap porque o site tem duas URLs-réguia (`/` e `/app/`).
* **19/12/2026** (publicado em `e0055a1`): o Mapa de conceitos e a Linha do
  tempo saem do ostracismo — `conceitos` e `timeline` entram na whitelist do
  roteador, `start()` passa a carregar e validar `data/conceitos.json` (5
  áreas, 16 conexões) e `data/timeline.json` (10 marcos), o menu lateral
  ganha as duas entradas e o precache absorve as 4 superfícies novas (cache
  v20 -> v21); os dois rótulos «FASE 3/5» saem das páginas.
* O gate sobe para 18 testes com o contrato das duas telas reativadas e a
  varredura «0 FASE» nos quatro espelhos; o filtro da timeline é exercitado
  em execução.

### Alterado

* **12/12/2026** (`22c1054`, `462e8bf`, `8bf8205`): varredura de gênero canônico
  de Alex no site e no app; troca das figuras dos capítulos 2 e 13
  (`868c274`) e regeneração final da varredura (`54b50c1`) — o PDF desta data
  media 19.258.602 bytes, 179 páginas, A5 (SHA-256 `975618ee…`, aposentado em
  19/12/2026).
* **19/12/2026** (`0062b95`): a ponte final do capítulo 13 passa a apontar o
  título real do Apêndice A («Glossário de Engenharia e Automação»); PDF
  regenerado com os valores canônicos vigentes: **19.258.596 bytes, 179
  páginas, A5, SHA-256
  `d94f08dbd8f9a867e86251469c63cf5d9334080233f12f6f85cd9c72bb1eb89d`**.
* **19/12/2026** (`77366fb`): o service worker aceita a mensagem
  `SKIP_WAITING`; o app a dispara quando há worker aguardando com controlador
  ativo, no lugar do aviso «feche todas as abas e reabra»; o
  `controllerchange` continua recronometrando o `CHECK_OFFLINE`.
* **19/12/2026** (`14c3cce`): copy do painel do app sem promessa de PDF
  offline — «Abrir o PDF» abre o site oficial e o leitor mantém o texto
  integral do livro disponível offline.
* **19/12/2026** (lote local, publicado em `63daf40`): a camada de desafios é
  ligada na PWA — `desafios` e `enciclopedia` entram na whitelist do roteador,
  `start()` passa a carregar e validar `data/desafios.json`, o menu lateral
  ganha a entrada «Desafios», e o precache absorve `pages/desafios.html`,
  `pages/enciclopedia.html` e `data/desafios.json` (cache v18 -> v19).
* **19/12/2026** (lote local, publicado em `63daf40`): 15 verbetes do glossário
  repontados para os capítulos onde o conceito é efetivamente tratado
  (`capitulos/14_glossario.md`), com o vínculo dos quizzes de
  `desafios.json` herdando a correção na regeneração; a ponte
  conceito -> capítulo no conector acompanha os novos números.
* **19/12/2026** (`5681935`): os chips de referência da enciclopédia passam a
  resolver «Apêndice A/B/C» em link (a mesma régua de «Capítulo N»), e o
  verbete SLAM ganha o Apêndice B na lista de capítulos; cache v19 -> v20.
* **19/12/2026** (`6be481a`): o PDF é recompilado com o glossário corrigido e
  vira o cânone novo — **19.258.658 bytes, 179 páginas, A5, SHA-256
  `1c078b985d041cc3480a10a157ad8b08ff1d345c4a4a2dedbbe403966c375744`**
  (`d94f08db…` aposentado); o gate pina os valores novos e `caracore-loja`
  repina os mesmos em `ba8d954` (cartão, JSON do catálogo, memória).

* **19/12/2026** (publicado em `09aa4c3`): a contagem da Linha do tempo concorda
  em português — «1 marco» quando o filtro deixa um único evento (antes,
  «1 marcos»); cache v21 -> v22 com o pino no gate, e o contrato da tela
  passa a exigir «10 marcos» na abertura e «1 marco» no filtro Robótica.

### Removido

* **20/12/2026** (local quando escrito · publicado no push `ef25fa9..54da53c`): a aba **Kart** sai da missão Três
  Dedos por decisão do dono — no contexto do livro a leitura de arquivos de
  telemetria não faz sentido para o leitor. Vão o botão da aba, o importador
  de JSON/CSV (`lerSnapshot`/`analisarCsv` e a UI `pintaSaida`/`renderKart`),
  os estilos `.snapshot-*`/`.arquivo-snapshot` e o Grupo 4 do selftest
  (29 → 25 verificações); o smoke perde a perna do importador e pincha o
  cache da missão em **v6** (17 itens inalterados). A telemetria continua
  onde sempre morou: no app principal (`#/kart`). Espelho
  `docs/pwa-mecatronica/` re-copiado byte a byte sob a guarda do gate.

### Nota de migração de cache (v25 -> v26)

* O cache sobe de `v25` para `v26` pela entrada da missão de apoio na barra
  lateral (`index.html` alterado nos dois espelhos); nenhum arquivo novo
  entra no precache da app principal — a PWA Três Dedos é publicada à parte,
  em `docs/pwa-mecatronica/`, com cache próprio (`mecatronica-tres-dedos-v5`)
  e escopo isolado. Com `SKIP_WAITING` ativo, a troca se aplica **sem fechar
  e reabrir**.

### Nota de migração de cache (v24 -> v25)

* O cache sobe de `v24` para `v25` pelo laboratório Z80 (`assets/js/z80.js`
  e `pages/z80.html` entram no precache, 28 arquivos no total). Com
  `SKIP_WAITING` ativo, a troca se aplica **sem fechar e reabrir**.

### Nota de migração de cache (v23 -> v24)

* O cache sobe de `v23` para `v24` pela tela de telemetria (`pages/kart.html`
  e `assets/js/kart.js` entram no precache, 26 arquivos no total). Com
  `SKIP_WAITING` ativo, a troca se aplica **sem fechar e reabrir**.

### Nota de migração de cache (v22 -> v23)

* O cache sobe de `v22` para `v23` pelo CTA de instalação e pelo `offerInstall`
  compartilhado. Com `SKIP_WAITING` ativo, a troca se aplica **sem fechar e
  reabrir**.

### Nota de migração de cache (v21 -> v22)

* O cache sobe de `v21` para `v22` pela correção de concordância na linha do
  tempo. Com `SKIP_WAITING` ativo desde `14c3cce`, a troca se aplica **sem
  fechar e reabrir**.

### Nota de migração de cache (v20 -> v21)

* O cache sobe de `v20` para `v21` pela reativação das duas telas. Com
  `SKIP_WAITING` ativo desde `14c3cce`, a troca se aplica **sem fechar e
  reabrir**.

### Nota de migração de cache (v19 -> v20)

* O cache sobe de `v19` para `v20` (`5681935`) pela mudança nos chips da
  enciclopédia. Como `SKIP_WAITING` está ativo desde `14c3cce`, a troca se
  aplica **sem fechar e reabrir**.

### Nota de migração de cache (v18 -> v19)

* O cache sobe de `v18` para `v19` (lote local de 19/12/2026). O
  `app.js` publicado em `14c3cce` já dispara `SKIP_WAITING`, então esta troca
  se aplica **sem fechar e reabrir**: o worker em espera assume e as telas
  novas passam a vir do cache renovado no primeiro acesso online seguinte.

### Nota de migração de cache (v17 -> v18)

* O cache sobe de `v17` para `v18` (`77366fb`). **Na primeira troca, quem já
  tem o app aberto precisa fechar e reabrir uma vez**: o worker em espera é
  ativado pelo `SKIP_WAITING`, mas a aba aberta continua rodando o `app.js`
  antigo até recarregar. Daí em diante, atualizações se aplicam sem
  intervenção.
* O gate pina a versão em `CACHE_VERSION` (`tests/test_pwa.py`): qualquer
  mudança em `app/**` ou `docs/app/**` exige subir o `CACHE_NAME` no mesmo
  commit.

### Publicação

* `master` em `14c3cce` publicado no repositório (renomeado no GitHub para
  `chmulato/caracore-eng-mecatronica`); GitHub Pages `built` com bytes servidos
  iguais ao blob do commit — PDF e `/app/service-worker.js` conferidos ao vivo
  com cache-buster.
* Par da loja: `caracore-loja` em `9214af4` repinou os mesmos valores do PDF
  no cartão, no JSON do catálogo e na memória da oficina. Sem tags e sem
  releases nos dois repositórios.
* Série da noite de 19/12: `63daf40` -> `5681935` -> `6be481a` -> `9189a0d` ->
  `e0055a1` -> `8e0b778` -> `6bb2fbe` -> `09aa4c3`, empurrada em fast-forward
  para `origin/master`; o Par da loja `ba8d954` também foi empurrado. Deploy
  conferido pelos bytes servidos (`/app/service-worker.js` com `v22` e o
  ternário «marco/marcos» no `/app/assets/js/app.js`, `/robots.txt` em 200,
  `/app/index.html` com as duas telas novas no menu e o PDF em 19.258.658
  bytes) com cache-buster. Sem tags e sem releases nos dois repositórios.

---

## [Não lançado] - 2026-10-30

Integração de `eng.caracore.com.br` ao ecossistema Cara Core Informática.

### Adicionado

* Breadcrumb e rodapé legal com CNPJ, contato, Portfólio e Ecossistema no livro
  e no app Universo Rebeldia.
* Selos de maturidade: livro **Disponível** e app **Piloto**.
* Seção "Continue no ecossistema Cara Core" após o Apêndice B e na etapa
  "Criar projeto" do app, com links para Circuito Ferradura, PDV Java,
  Minerador 4.0 e Reino OIDC.
* JSON-LD `Book` e `WebApplication`, Open Graph, canonical e `og:image`.
* Página de créditos no PDF e no HTML, com autoria e publicação.

### Alterado

* Título, descrição, capa e metadados passam a destacar a Cara Core
  Informática; o nome do autor fica nos créditos e nos metadados secundários.
* Favicon do livro passa a usar o ícone do app.
* Cache do service worker atualizado para `v9`.
* Correção de overflow horizontal do layout desktop do livro.

---

## [2.0.0] - 2026-10-14

Lançamento da plataforma Universo Rebeldia, que transforma o livro em uma
experiência interativa offline-first.

### Adicionado

#### Plataforma (Fases 1 a 5)

* PWA instalável com `manifest.json` e service worker cache-first.
* Dashboard de progresso com leitura, conceitos, desafios e projetos.
* Leitor interativo dos 18 capítulos, com busca, favoritos, anotações e
  marcação de leitura.
* Mapa de conceitos navegável com conexões entre temas.
* Enciclopédia local com 18 termos distribuídos em 5 categorias.
* Módulo de desafios com 54 questões entre quizzes e estudos de caso.
* 29 missões e experimentos maker extraídos das seções práticas do livro.
* Gamificação com pontuação, níveis, insígnias e progresso por trilha.
* Laboratório Maker com CRUD de projetos persistidos em IndexedDB.
* Vínculo entre projetos registrados e missões concluídas.
* Timeline tecnológica com 10 marcos entre 1760 e 2030.
* Página de configurações com tema, escala de fonte e redução de movimento.
* Exportação e importação de backup em JSON.
* Funcionamento completo offline após a primeira carga.

#### Pipeline de conteúdo

* `generate_app_data.py` para gerar o índice de capítulos.
* `generate_phase2_data.py` para gerar glossário e mapa de conceitos.
* `generate_phase3_data.py` para gerar desafios, missões e trilhas.
* `publish_site.py` para regenerar dados, compilar o livro e publicar a PWA
  em `docs/app/`.

#### Documentação

* `app/README.md` com arquitetura, fluxos e instruções da plataforma.
* Seção de autoria e originalidade no `README.md`.
* Este `CHANGELOG.md`.

### Alterado

* `compile_html.py` passou a inserir chamadas para a PWA no site oficial.
* `WORKSPACE_MEMORY.md` foi reescrito como guia de onboarding para novas
  pessoas e IAs colaboradoras, incluindo regras técnicas, estado atual,
  limitações conhecidas e prioridades.
* `README.md` passou a documentar a plataforma e o fluxo de publicação.

### Removido

* Dependência de Google Fonts e de qualquer CDN externa no site oficial,
  garantindo a premissa de funcionamento sem rede.

### Corrigido

* Overflow horizontal de 15 px em viewports de 320 px, causado por
  `min-width` no `body`.
* Detalhe da enciclopédia que permanecia vazio quando o termo selecionado
  não pertencia à lista filtrada.
* Barras de progresso das trilhas que não eram atualizadas após a conclusão
  de um desafio.

### Acessibilidade

* Navegação por teclado, foco visível e link para pular ao conteúdo.
* Rótulos ARIA, regiões semânticas e breadcrumbs em todas as telas.
* Alvos de toque com no mínimo 44 px em telas pequenas.
* Suporte a `prefers-reduced-motion`.

---

## [1.2.0] - 2026-08-31

### Adicionado

* Arquivo `CNAME` para publicação no domínio próprio.

### Alterado

* Revisão geral do conteúdo do livro.

---

## [1.1.0] - 2026-06-22

### Alterado

* Capítulo 11 reescrito com foco em sistemas dinâmicos, gargalos de fluxo e
  custo de oportunidade.
* Capítulo 12 reescrito com criptografia assimétrica, integridade encadeada
  e simulação prática de hash.
* Capítulo 13 concluído com o Manifesto do Silício e o continuum tecnológico
  entre o Z80 e os robôs autônomos modernos.
* Capítulo 4 aprimorado com analogias práticas e linha do tempo.

---

## [1.0.0] - 2026-06-18

Primeira versão pública do livro.

### Adicionado

* Estrutura completa dos capítulos sob o padrão editorial.
* `compile_book.py` para geração do PDF A5 diagramado.
* `compile_html.py` para geração do site responsivo mobile-first.
* Publicação em `docs/` via GitHub Pages.
* Ilustrações de capa e de todos os capítulos.
* Apêndice A com glossário de engenharia e automação.
* Apêndice C com a galeria de arte e os prompts de IA utilizados.
* Renderização de fórmulas LaTeX no PDF e no HTML.
* Estética de lousa verde para blocos técnicos e equações.

---

[2.0.0]: https://github.com/chmulato/caracore-eng-mecatronica/compare/75e4c83...HEAD
[1.2.0]: https://github.com/chmulato/caracore-eng-mecatronica/compare/77855aa...75e4c83
[1.1.0]: https://github.com/chmulato/caracore-eng-mecatronica/compare/4a0432e...77855aa
[1.0.0]: https://github.com/chmulato/caracore-eng-mecatronica/commit/4a0432e
