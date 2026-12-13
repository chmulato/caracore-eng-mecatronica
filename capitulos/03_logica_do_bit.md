# Capítulo 3: A Lógica do Bit

A chuva batia no vidro como pixels caindo do céu, desabando sobre o telhado de zinco da escola técnica. O som ensurdecedor da água batendo na chapa de metal isolava a sala de aula do resto do mundo em 1986. Alex Senior sentia os dedos úmidos e o estômago contraído de puro nervosismo. Diante dele, sob a luz trêmula da sala, o cursor vermelho piscava na tela de tubo do TK90X, silencioso e implacável. Sem internet para tirar dúvidas, sem fóruns de programação ou celular no bolso para pesquisar, ele estava sozinho com sua própria persistência e um livreto fino traduzido de forma confusa. O medo de falhar na frente de todos os alunos pesava em seus ombros.

Ele queria criar um jogo de ação espacial com uma nave desviando de asteroides — não apenas para demonstrar o poder do computador, mas para provar a si mesmo e aos colegas céticos que aquela caixinha cinza com chicletes de borracha podia criar mundos inteiros. Ele queria hackear o impossível, transformar ideias abstratas em pixels brilhantes na tela e fazer as pessoas sonharem com as estrelas ali mesmo, no meio do barro de Cascavel.

---

### 🗺️ O que você vai aprender neste capítulo
- Como o Z80 enxerga o mundo em **0 e 1**
- Como o sistema **hexadecimal** simplifica a vida do programador
- Como desenhar um **sprite 8×8** e convertê-lo em números
- Como isso se conecta com sensores modernos como **encoders ópticos**
- Por que toda engenharia digital é, no fundo, **luz passando ou não passando**

---

Para ir além, ele precisava decifrar a linguagem nativa do chip Z80. Ele tinha que entender como converter números em pixels coloridos na tela. Precisava dominar a matemática invisível que governava os transistores. Para se comunicar com o hardware sem perder a razão, ele anotou uma regra fundamental no diário:

> “Para nós, humanos, contar de dez em dez é o natural, provavelmente porque temos dez dedos nas mãos,” explicava Alex Senior no diário.
> “In contrapartida, o Z80 é um escriturário surdo. Ele não ouve conversas, só enxerga se há tensão elétrica ou não nos seus pinos. Se a tensão passa, é como uma lanterna ligada no escuro — chamamos de 1. Se está desligada, é 0. Esse piscar binário é tudo o que ele tem.”

> “Mas escrever sequências intermináveis de 0 e 1 faria qualquer programador enlouquecer. Por isso, criamos um atalho de bolso para eletricistas digitais: o sistema hexadecimal. Agrupamos os bits de quatro em quatro, usando números de 0 a 9 e letras de A a F para os valores de 10 a 15. Com apenas dois caracteres em hexa, como FF, resumimos oito piscadas de lanterna: o byte máximo `11111111` ou decimal 255.”

```
Binário → Hexadecimal → Decimal
0000    →      0      →    0
0101    →      5      →    5
1010    →      A      →    10
1111    →      F      →    15
```

A transição da teoria para a prática dependia apenas de um caderno quadriculado.

### [Desafio Prático] A Conversão do Sprite da Nave

Para criar o gráfico da nave espacial, Alex Senior abriu seu caderno quadriculado de matemática. Seus dedos tremiam levemente. Com uma caneta esferográfica azul que insistia em falhar devido à umidade, ele contornou uma matriz de 8 colunas por 8 linhas. Riscou, apagou a ponta dos traços com saliva e começou a preencher os quadradinhos centrais para projetar a fuselagem. A cada quadrado preenchido de tinta escura, o desenho parecia ganhar vida diante de seus olhos cansados.

Cada quadrado em branco representava o bit zero (`0`), o silêncio elétrico.
Cada quadrado pintado representava o bit um (`1`), o sinal de luz.
Linha por linha, o que antes era apenas rascunho de caneta virava uma sequência numérica precisa.

A primeira linha desenhada tinha o padrão binário `00011000`, equivalente ao decimal 24.
A segunda linha exibia `00111100`, que correspondia ao número decimal 60.
A terceira, com as asas da nave totalmente abertas, formava `11111111` (decimal 255).

Alex Senior traduziu o desenho em uma lista de oito números decimais de controle. Aquele conjunto numérico era o código genético de sua nave na memória. Ele usaria o comando `POKE` do BASIC para gravar esses valores diretamente no hardware.

---

### A Luz que Pisca: Do Caderno Quadriculado aos Encoders Industriais

A imagem pixelada daquela nave espacial desenhada na TV Colorado de tubo pareceu vibrar no vácuo do tempo, transicionando da luz trêmula de fósforo para o pulso elétrico invisível que guiava o robô AMR em Curitiba, em 2026. O mesmo bit que decidia se a fuselagem da nave espacial de 1986 brilhava na tela era o que comandava o disparo do sensor LiDAR moderno.

Alex moderno levantou os olhos do diário no galpão silencioso de Curitiba. Ela observou o motor de tração de um dos robôs AMRs parado na estação de carga. No eixo da roda traseira do robô, notou a carcaça de proteção do encoder óptico. O princípio do sensor moderno era o mesmo grid quadriculado desenhado por seu mentor.

Dentro do encoder óptico, um pequeno disco plástico transparente e cheio de ranhuras pretas girava com o eixo do motor. Alex podia ouvir o zumbido agudo da engrenagem e a leve vibração mecânica no metal do chassi do robô. Durante a rotação, um feixe de luz infravermelha de alta frequência atravessava o disco.

O disco do encoder parecia um vitral giratório, onde cada ranhura decidia se a luz passava ou não. Era o robô lendo o mundo em clarões e sombras microscópicos.
O que Alex percebeu aqui é fundamental: o mesmo padrão de luz e sombra que desenhava uma nave espacial em 1986 é o que permite a um robô autônomo navegar com precisão milimétrica em 2026. Toda visão computacional e sensor digital funciona exatamente assim: luz passando ou não passando.

A luz que passava pelas frestas transparentes gerava um pulso elétrico instantâneo: bit um (`1`). Quando a ranhura preta bloqueava o feixe, a corrente cessava: bit zero (`0`). O clique contínuo e silencioso do sensor gerava milhares de bits por segundo, permitindo à CPU calcular o movimento exato e desviar de obstáculos com precisão milimétrica.

"Tanto poder de processamento em 2026," murmurou Alex, vendo o robô piscar em azul. "E a segurança física de uma máquina cara ainda depende de a luz passar ou não pelo disco. No fim das contas, tudo na engenharia se resume a zeros e uns."

Ela passou a mão sobre a folha amarelada do diário com respeito. A lógica elementar dos bits estava dominada.

Alex finalmente entendia os bits. Agora precisava enfrentar o inimigo que derruba máquinas, congela robôs e assombra engenheiros desde 1976: a memória que falha. Seus dedos folhearam o diário, avançando para as memórias industriais da Itália.

---

### 📦 Resumo Rápido do Capítulo (Mapa Mental)
* **Bit** &rarr; O estado básico de ligado (1, luz passa) ou desligado (0, luz bloqueada).
* **Hexadecimal** &rarr; O atalho rápido de base 16 para agrupar e representar bytes sem escrever infinitas linhas de zeros e uns.
* **Sprite 8×8** &rarr; Uma matriz bidimensional de bits usada para representar imagens e blocos na memória de hardware.
* **Encoder óptico** &rarr; Um sprite circular vazado que gira para traduzir a passagem física da luz em pulsos de velocidade e rotação.
* **Pontes Tecnológicas** &rarr; Toda a inteligência da robótica de 2026 compartilha a mesma representação elétrica binária rudimentar de 1986.

---

### 🧠 O que você aprendeu aqui
- **Bases Lógicas**: O binário reflete estados elétricos (0 e 1), e o hexadecimal serve como abreviação.
- **Estruturação de Dados**: Imagens bio ou tridimensionais em telas e sensores são mapeadas como matrizes de bits de memória.

### 🎮 Desafio prático e guiado

**Nível 1 (Iniciante): O Sprite no Caderno**  
1. Desenhe uma grade de 8×8 em um papel quadriculado e monte o desenho de um invasor espacial simples.
2. Converta cada linha preenchida para sua sequência binária (quadradinho pintado é `1`, em branco é `0`).
3. Converta cada linha binária no número decimal equivalente.

**Nível 2 (Avançado): Do Pixel ao Encoder**  
Pegue os oito números do Nível 1 e converta cada um também para hexadecimal. Depois imagine que cada linha é um “disco de encoder”: onde está `1` a luz infravermelha passa, e onde está `0` ela é interrompida. Explique como o circuito do robô usaria essa alternância de bits para descobrir que a roda está se movendo de fato.

---

### ✨ Pergunta-gancho para o próximo capítulo
Tudo na engenharia do silício era, no fim, uma partitura silenciosa de luz e sombra. E às vezes, a sombra vencia. O que acontece quando os reservatórios de luz esgotam seu espaço e tudo congela no escuro? É esse o mistério elétrico que Alex investigará a seguir.
