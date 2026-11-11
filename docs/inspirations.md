# Inspirações — Memória por Escada (Fase 1)

> Regra da casa: **parafrase total**. Toda inspiração passa por (1) entender a
> feature a fundo → (2) engenharia reversa (modelo, invariantes, limites) →
> (3) reescrever o DNA por completo → (4) só então aplicar ao núcleo do Zavorth.
> Proibido: copiar/colar, renomear por cima, adaptar arquivo alheio.
>
> Este registro existe para que a origem de cada decisão seja auditável e
> para que ninguém confunda uma referência com uma cópia. **Nenhum código de
> terceiros foi copiado para este repositório.**

---

## 1. Origem: escopo derivado do último segmento do caminho

**Onde apareceu:** em ferramentas de memória que guardavam, junto do fato, uma
string com o nome da pasta (`api`, `proj-alpha`, `zavorth`).

**O que aprendemos (o modelo, não a implementação):**
- O rótulo de uma pasta é uma **convenção de apresentação**, não uma
  identidade. Dois diretórios com o mesmo nome de folha em discos diferentes
  são projetos diferentes, e um projeto renomeado continua sendo o mesmo
  projeto.
- Identidade de armazenamento precisa ser **derivada de algo estável** (o id do
  projeto, a assinatura do remote do repositório) e o caminho serve apenas
  como **pista de resolução**.
- Separar *identidade* de *rótulo* desde o começo custa quase nada; separar
  depois custa uma migração de dados e uma reescrita de todas as consultas.

**O que descartamos:**
- O "último segmento do caminho" como escopo. Descartado por ser ambíguo por
  construção: `D:\outro\api` e `/work/api` produziam o mesmo escopo.
- O caminho absoluto como parte da chave de unicidade. Descartado porque
  transformaria um rename em perda de memória.

**Como o Zavorth reescreveu o DNA:**
- `MemoryScope` (`src/domain/memory/domain/scope/MemoryScope.ts`) separa
  `identity` (`profile` / `project` / `repository` / `path`) de `label` e de
  `rootPath`. A `label` é exclusivamente para exibição.
- A assinatura do repositório vem de `RepositorySignatureReader`, que lê
  `.git/config` — **sem subprocesso** e **sem credenciais**: o reader normaliza
  a URL do remote e descarta usuário, senha, porta, esquema e sufixo `.git`.
- O caminho puro (`path`) é o último recurso, com `sha256` do caminho
  normalizado, e é reversível por *alias*: o hash de um caminho antigo fica
  registrado como apelido do mesmo escopo.

---

## 2. Origem: "o escopo mais recente visto vence"

**Onde apareceu:** em agentes que re-derivavam o escopo do usuário a cada
turno, a partir de uma dica que a superfície mandava.

**O que aprendemos:**
- Um escopo que se reescreve durante a conversa **parte a memória no meio**:
  a primeira metade fica no projeto A, a segunda no projeto B, e nenhuma
  consulta futura encontra as duas.
- Uma dica (*hint*) é um **palpite**; um filtro é uma **restrição**. Uma
  superfície que "às vezes manda o workspace" é uma superfície que às vezes
  vaza.
- A decisão de escopo precisa de **uma casa só** e de **uma vez por sessão**,
  com a procedência registrada ("de onde veio este escopo"), para que uma
  decisão possa ser auditada e contestada.

**O que descartamos:**
- "Último escopo visto" como regra de escrita. Descartado: é uma fonte de
  vazamento silencioso.
- `workspaceHint` como parâmetro de recall. Descartado: o recall não pode
  receber do chamador o poder de escolher o que ele enxerga.

**Como o Zavorth reescreveu o DNA:**
- `SessionAnchorResolver` (`src/domain/memory/domain/scope/SessionAnchorResolver.ts`)
  é a **única** casa da decisão, com uma escada explícita e ordenada: projeto
  vinculado à sessão → projeto resolvido pelo `cwd` → assinatura do
  repositório → raiz do workspace → projeto ativo do perfil → escopo pessoal.
- `SessionAnchorRegistry` fixa a âncora no primeiro bind e **nunca** a
  re-deriva. A âncora é imutável enquanto a sessão viver.
- O campo `source` (`SessionAnchorSource`) viaja com a âncora: a procedência
  é parte do dado, não um log.

---

## 3. Origem: filtro "escopo vazio = global"

**Onde apareceu:** em consultas de memória que aplicavam
`WHERE workspace = ? OR workspace IS NULL` — a linha sem escopo era tratada
como "de todos".

**O que aprendemos:**
- Um filtro que **trata a ausência como permissão** é um filtro que não
  filtra. A forma mais comum de vazamento em memória não é um bug de
  comparação: é a **semântica do nulo**.
- "Sem escopo" precisa ser **um estado ilegal**, não um estado permissivo.
  A regra se escreve no schema (NOT NULL), não na consulta.
- A unicidade da chave precisa incluir a dimensão de pertencimento. Com
  `(user_id, key)` únicos, dois projetos que aprenderem o mesmo `key` se
  sobrescrevem — e o fato "errado" é o do projeto que escreveu por último.

**O que descartamos:**
- O `NULL = global`. Descartado: é a semântica que produziu 61,5% da
  memória visível em qualquer projeto (medido em `docs/memory-audit.md`).
- A unicidade sem escopo. Descartada: ela não isola, ela só sobrescreve.

**Como o Zavorth reescreveu o DNA:**
- `scope_id TEXT NOT NULL` + `UNIQUE(user_id, scope_id, key)` no schema.
- O histórico (`user_memory_history`) carrega o escopo da linha que
  substituiu: uma memória supersedida não perde a pertenência.
- Uma leitura sem escopo é uma **consulta inválida** (`scopeIds` é
  obrigatório e nunca vazio), não "veja tudo".

---

## 4. Origem: coleções vetoriais únicas com filtro por metadado

**Onde apareceu:** em vaults vetoriais (Chroma e afins) com **uma** coleção
global e metadados de projeto dentro de cada documento.

**O que aprendemos:**
- Uma coleção única + filtro por metadado funciona **enquanto o filtro é
  exato**. O risco não é o filtro: é o caminho de *candidatura* (a busca
  vetorial devolve candidatos *antes* do filtro, e um filtro aplicado tarde
  já deixou o candidato influenciar o ranking).
- Coleção por escopo é mais caro de gerenciar (uma coleção por pasta) e
  elimina a categoria inteira de erro.
- O nome da coleção não pode ser o id do escopo cru: Chroma restringe o
  alfabeto. O id travels nos metadados; o nome carrega um **hash** do id.

**O que descartamos:**
- A coleção global `mnemos_vault`. Descartada: uma busca vetorial cruzava
  projetos.
- O filtro por metadado como **única** barreira. Descartado: barreira
  tardia.

**Como o Zavorth reescreveu o DNA:**
- `apps/mnemos/server.py`: `mnemos_scope_<hash(scope_id)>`, com `scope_id`
  nos metadados. Uma escrita exige `scope_id`; uma leitura exige `scope_ids`.
  Sem escopo, a requisição é **recusada** — nunca global.
- No caminho TypeScript, a regra geral: **a candidatura da leitura é
  lexical** (a query vetorial é `null` no store) e o vetor apenas
  **reordena** os candidatos. Um vetor de outro espaço não pode admitir um
  fato que não responde à pergunta.

---

## 5. Origem: um segundo armazenamento "de aprendizado"

**Onde apareceu:** em sistemas que mantêm, ao lado da memória do usuário, uma
tabela separada (`learning_memory`) com seu próprio FTS, seus próprios
campos de TTL e seus próprios contadores de recall.

**O que aprendemos:**
- Dois armazenamentos significam **duas regras**. Uma regra implementada em
  um caminho e esquecida no outro é um vazamento esperando o momento em que o
  segundo caminho for exercitado.
- TTL, camada de vida ("session" vs "persistent") e contagem de recall são
  **atributos do fato**, não atributos de um armazenamento. Modelá-los como
  coluna da tabela do fato elimina a duplicação por construção.
- O "segundo caminho" costuma existir por uma capacidade concreta (promoção,
  curadoria, importação). A pergunta certa não é "como mantenho os dois",
  é "**quem é o dono desta capacidade agora**".

**O que descartamos:**
- A tabela paralela e o FTS paralelo. Descartados: dois donos do mesmo fato.
- O serviço de curadoria que só existia para consertar o caminho paralelo.
  Descartado: órfão depois da dissolução (a governança passou a ser provada
  por `MemoryPlaneGovernance.test.ts`).

**Como o Zavorth reescreveu o DNA:**
- O learning loop passou a ler e escrever pelo `MemoryService`
  (`user_memory`): `layer`, `expires_at` e `recall_count` são **colunas**.
- `sessionId`, `source`, `confidence`, `risk` e `scopeDecision` passaram para
  `metadata_json` — metadado de fato, não esquema de armazenamento.
- A camada `skill` **morreu**: uma skill é um *candidato*, não um fato
  persistido. A promoção deixou de criar um gêmeo durável e passou a ser a
  **transição de camada do mesmo fato**.

---

## 6. Origem: consentimento do usuário para governar memória

**Onde apareceu:** em produtos que perguntavam "esta informação vale para
todos os projetos?" ou que exigiam o usuário manter uma lista de
"workspaces confiáveis".

**O que aprendemos:**
- Governança que depende do usuário **falha em silêncio**: o usuário aprova o
  que não leu, ou deixa de usar a feature. O custo real não é a pergunta, é
  o abandono silencioso.
- Quem deve governar a memória é o **sistema**, porque só o sistema sabe a
  qual projeto um fato pertence (binding estrutural, grafo de entidades,
  acúmulo de reuso entre âncoras).
- Uma governança automática precisa ser **auditável**: cada decisão carrega
  nível, motivo e confiança, para que um revisor possa discordar.

**O que descartamos:**
- A whitelist de workspaces e o `defaultWorkspace` de memória. Descartados:
  não são config de memória em lugar nenhum do repositório.
- A aprovação humana por fato. Descartada: o plano exige zero intervenção.

**Como o Zavorth reescreveu o DNA:**
- `MemoryWriteDecision` (`src/domain/memory/domain/scope/MemoryWriteEvidence.ts`)
  persiste a decisão no `metadata_json.scopeDecision` do fato: nível, motivo
  e confiança.
- A assimetria é explícita: **escrita** sem evidência fica no `anchor`
  (o escopo que não vaza); **promoção** para `profile` exige evidência
  forte.
- O `zavorth doctor` é o único caminho de governança: ele lê, relata e
  repara. O reparo **rebaixa, esconde e re-homed** — nunca apaga. Um check
  que não conseguiu rodar é `skipped`, nunca "saudável".

---

## 7. Origem: o guard de escrita que lê o texto já higienizado

**Onde apareceu:** em pipelines que aplicavam redação/sanitização **antes**
de rodar o scanner de segurança, e portantoavam o scanner com o texto
limpo.

**O que aprendemos:**
- A ordem importa: **o gate precisa ver o texto cru**. Um gate que lê a
  versão higienizada não consegue reconhecer a injeção que ele existe para
  parar — a redação pode justamente remover o padrão que o scanner procura.
- A redação é o que **o armazenamento recebe**, nunca o que **o judge
  recebe**.
- "Risco declarado" e "risco detectado" podem divergir; quando divergem, o
  **pior** caso precisa vencer, senão o declarar vira um caminho de
  contorno.

**O que descartamos:**
- Redigir antes de julgar. Descartado por ordem de operações.
- O scanner como autoridade única. Descartado: um chamador que declara risco
  baixo não pode rebaixar o veredito.

**Como o Zavorth reescreveu o DNA:**
- Em `ZavorthMemoryLearningLoopService.remember`: o scanner roda sobre
  `` `${key}\n${rawContent}` `` (texto cru) e a redação é aplicada só na
  persistência.
- `highestRisk(scan.risk, input.risk)`: o declarado **eleva** o veredito,
  nunca o baixa.
- Uma escrita bloqueada **não persiste, em qualquer camada** — inclusive na
  efêmera.

---

## 8. Inspiração transversal: o gate textual como memória do forbid

**Onde apareceu:** em pipelines de CI que falhavam quando um literal
proibido voltava para a árvore.

**O que aprendemos:**
- Um gate **textual** pega o que o compilador não pega: uma string que
  chega ao banco em runtime não é erro de tipo.
- O gate precisa de **escopo**: procurar um literal proibido na árvore
  inteira produz falsos positivos (o nome de uma variável de outro domínio
  não é um caminho morto).
- O gate precisa de **exceções declaradas**: a única linha que apaga a
  tabela antiga tem, por definição, que nomear a tabela antiga.

**O que descartamos:**
- A busca global sem escopo. Descartada: `workspaceHint` existe em domínios
  legítimos (rota de voz, contexto de engenharia) e não é resíduo de memória.
- O gate que só roda "quando alguém lembrar". Descartado: um gate manual
  não é um gate.

**Como o Zavorth reescreveu o DNA:**
- `scripts/check-memory-legacy-purge.ts`: 9 literais de resíduo na árvore de
  código + 4 marcadores dentro do plano de memória
  (`@deprecated`, `TODO-legacy`, `compat`, `legacy`) + os **nomes de arquivo**
  do plano de memória.
- Escopos distintos por regra: os literais de memória valem em toda a
  árvore; `workspaceHint` vale nas **superfícies de recall**
  (`src/domain/memory`, `src/contracts/memory`, `src/api/public`,
  `sdk/typescript/src`); os marcadores valem só dentro do plano de memória.
- Exceção única e explícita: `zavorth_learning_memory` só pode aparecer na
  linha do `DROP TABLE IF EXISTS`.
- O gate roda no `npm run gate`: **resíduo falha o build**.

---

## 9. Origem: o ditado como gesto, não como comando

**Onde apareceu:** em ferramentas que transformam a fala em texto útil
dentro do aplicativo onde a pessoa já estava trabalhando.

**O que aprendemos:**
- O gesto é "segurar e falar", não "chamar o assistente e esperar uma
  resposta".
- O fim da fala é um **sinal do ambiente** — o silêncio —, não um segundo
  botão: o operador não precisa decidir quando parar.
- O texto final é o produto; o áudio é apenas o meio, e o meio some.
- Onde o texto vai é decidido pelo **contexto do operador** (o campo que
  estava em foco), não pelo aplicativo de origem.

**O que descartamos:**
- O modo "chame o assistente e ditar um comando". Descartado: é outro
  produto — o comando de voz do agente continua existindo, mas não se
  mistura com o ditado.
- O buffer de áudio que cresce sem limite. Descartado: há um teto rígido de
  duração e um fim por silêncio, e o motivo do fim é registrado.
- A limpeza automática do texto por modelo de linguagem. Descartada nesta
  fatia: o texto transcrito é o texto colado. Editar a fala do operador sem
  que ele peça é inventar.

**Como o Zavorth reescreveu o DNA:**
- O ditado é um **núcleo de domínio** (`VoiceDictationService`) que fala por
  portas — áudio, transcrição, superfície, alvo, consentimento e receipt. O
  host implementa as portas; o núcleo decide.
- O consentimento é **por escopo**: capturar localmente, escrever fora do
  Zavorth e silenciar outros aplicativos são três concessões distintas, e
  cada uma é verificada antes de acontecer.
- O **receipt** é o que sobrevive: consentimento verificado, provider,
  modelo, idioma detectado, escopo do projeto, motivo do fim da captura e
  destino do texto. **Áudio bruto nunca entra nele.**
- O fim por silêncio é uma **decisão pura** (`VoiceDictationSilencePolicy`),
  testável sem microfone, sem relógio de verdade e sem rede.
- O **default é local** (Whisper local) e **nunca** há cascata para a nuvem:
  se o modelo local não está instalado, o ditado falha com a receita de
  configuração, em vez de escorrer para um provider remoto sozinho.

---

## 10. Origem: o contexto do aplicativo vira vocabulário

**Onde apareceu:** em ditados que acertam nomes próprios porque o
aplicativo sabe o que estava em tela.

**O que aprendemos:**
- Acertar um nome próprio importa tanto quanto entender a frase: um termo
  próprio transcrito errado é lixo mesmo com a frase perfeita.
- O vocabulário é **do contexto**, não global: ele pertence a quem estava em
  foco.
- O vocabulário entra como *dica por requisição*, não como configuração do
  modelo — a mesma porta já existia no contrato de transcrição.
- A lista precisa ser curta: um dicionário gigante é ruído.

**O que descartamos:**
- O glossário global de produto. Descartado: os termos de um projeto não
  podem vazar para a transcrição de outro.
- A leitura de todo o repositório para inferir os termos. Descartada nesta
  fatia: a origem do vocabulário é uma **porta**; quem a implementa decide a
  fonte, e o núcleo só sabe normalizar, deduplicar e limitar.
- O termo normalizado sem escopo. Descartado: sem escopo, o vocabulário
  viaja sem dono.

**Como o Zavorth reescreveu o DNA:**
- `VoiceDictationContextPort` entrega o **escopo do projeto** junto com o
  vocabulário: texto e dicionário viajam na mesma decisão, então um
  dicionário de um projeto não pode entrar na transcrição de outro.
- `VoiceDictationVocabularyPolicy` normaliza, **deduplica sem diferenciar
  caixa** e **limita** a lista antes de virar prompt.
- O receipt carrega o `scopeId` do projeto de onde veio o vocabulário.
- A **fonte** do dicionário é a configuração que o projeto já tem: a seção
  `voice.vocabulary` do `zavorth.yml`. Um arquivo novo seria um segundo lugar
  onde a configuração de voz mora, e o dicionário deixaria de viajar com o
  projeto por construção.
- A porta do contexto **degrada em vez de quebrar**: um escopo que não
  resolve, ou uma configuração ilegível, custam o dicionário — nunca o
  ditado. O receipt registra a ausência, que é a verdade sobre a origem do
  texto.

---

## 11. Origem: o ditado encontra a máquina por uma costura de portas

**Onde apareceu:** em ditados que funcionavam no teste e não funcionavam na
ponta — microfone, disco, sistema operacional e recognizer falam formatos
diferentes, e cada parágrafo de cola entre eles era um lugar onde a verdade
se perdia.

**O que aprendemos:**
- O áudio cru e o contêiner são **dois formatos com donos diferentes**: a
  captura produz PCM, o recognizer quer WAV. O dono do formato do recognizer
  embrulha; ninguém mais reescreve bytes.
- O serviço de transcrição **confere o tipo declarado contra o tipo detectado
  nos bytes**. Um adaptador que mente sobre o formato falha exatamente na
  fronteira — e falha tarde, quando o operador já está falando.
- O nível do áudio é um **fato medido**, não um número pedido ao host: o
  detector implementado uma vez vale mais do que a mesma lógica reimplementada
  por plataforma.
- O piso de ruído **não é uma constante**: um limiar fixo é mentira em alguns
  microfones e inutilizável em outros. O silêncio da sala é a referência, e a
  voz é o que sobe acima dela.
- O receipt é um **evento**, não um estado: reescrever o arquivo inteiro a
  cada ditado abre uma janela em que um processo que morre perde a prova.
  Uma linha por evento, sempre acrescentada.
- A tecla de colagem é do **sistema operacional**, não do produto: o host
  entrega o texto ao clipboard e o SO decide como a tecla chega. Quando a
  tecla não chega, o produto **diz que não chegou**.
- O doctor é a **governança**, então a prontidão tem um único dono de leitura.
  Dois doctors que cada um procuram o binário por conta própria divergem, e
  o operador fica adivinhando qual dos dois está certo.

**O que descartamos:**
- O host decide provider, escopo e consentimento por conta própria.
  Descartado: isso cria uma segunda verdade sobre o plano de voz, e nenhuma
  delas deixa um receipt.
- O default local do STT escondido atrás de um cascade. Descartado: escolher
  o provider é decisão de soberania, espelhada no TTS. O que a fatia entrega
  é a **honestidade**: o doctor diz qual provider foi resolvido, de onde veio,
  e se o binário e o modelo estão mesmo no disco.
- Um check de doctor que pergunta "o whisper está instalado?" procurando o
  binário sozinho. Descartado: o dono do recognizer local já sabe onde ele
  está; uma segunda busca é uma segunda verdade que deriva.
- Falha do desenho derrubando o ditado. Descartado: quem desenha é
  acessório, quem transcreve e entrega não é. Falhas do sink são contadas,
  não propagadas.
- O press-and-hold como promessa. Descartado nesta fatia: `globalShortcut`
  não distingue press de hold, e a bridge nativa não existe aqui. A ação
  **alterna**, e a lacuna fica registrada como limitação real.

**Como o Zavorth reescreveu o DNA:**
- A porta de áudio declara **o que ela realmente entrega**
  (`audio/l16;rate=16000;channels=1`), e o adaptador de transcrição — o dono
  do formato que o recognizer lê — **containeriza** o PCM em WAV antes de
  chamar o serviço de STT.
- A energia e o sinal de fala são calculados pelo **adaptador de áudio**, a
  partir do PCM, com piso de ruído adaptativo.
- A superfície virou um **sink de fases** (`listening`, `waveform`,
  `transcript`, `result`): o adaptador emite, o host decide se isso vira uma
  onda na ilha, uma linha no terminal ou nada.
- O receipt é **JSONL append-only** em `data/runtime/voice/receipts.jsonl`,
  ao lado do `consent.json`, e fora do controle de versão.
- A tecla de colagem é uma **estratégia por plataforma** (Windows, macOS,
  Linux) e a falha é honesta: o texto fica no clipboard e o receipt registra
  `copied` em vez de `written`.
- A governança do ditado é o **doctor**: três escopos de consentimento,
  provider resolvido com a sua fonte, prontidão real do caminho local,
  caminho e contagem dos receipts e disponibilidade do bridge de colagem.
- O hotkey de ditado é uma **ação nomeada da ilha** (`island.dictate`) no
  registro que já existe — nenhum registro novo, nenhuma tecla solta.

---

## 12. Origem: o ditado atravessa dois processos e uma fronteira de disco

**Onde apareceu:** na fatia do host Electron — o primeiro momento em que o
ditado foi executado de verdade por uma máquina, e em que a prova do que
aconteceu foi escrita num lugar que ninguém lia.

**O que aprendemos:**
- O **navegador é o único lugar** onde um microfone pode ser aberto. O
  processo principal do Electron não tem `getUserMedia`. A consequência é
  uma fronteira: quem captura não é quem decide.
- Uma fronteira assíncrona precisa de **estado desejado**, não de ordem de
  mensagens. Abrir um microfone leva tempo; um "pare" que chega enquanto o
  microfone ainda abre se perde, e o microfone fica aberto depois do fim do
  ditado. O que se guarda é a **intenção** ("devo estar gravando?"), e o
  estado segue dela.
- O `AudioWorklet` entrega a amostra **na thread de áudio**, sem passar pela
  thread principal. O `ScriptProcessor` depreciado fazia o mesmo trabalho com
  uma garantia pior.
- O estado que **sobrevive** precisa de uma raiz, e a raiz precisa ser
  resolvida por **uma escada escrita**. O runtime resolve a sua a partir do
  ambiente ou do diretório em que roda; o desktop é outro processo. Sem a
  escada, cada um inventa a sua — e a prova do ditado acaba num arquivo que
  o doctor não abre.
- O `require()` em tempo de execução é uma **decisão de build**, não uma
  gambiarra: o projeto Electron compila com um `rootDir` que não contém o
  runtime do repositório. O bundler ainda embarca o código; o import
  estático quebraria o build.

**O que descartamos:**
- O renderer decide provider, consentimento e destino. Descartado: isso
  criaria uma segunda verdade sobre o plano de voz, e o receipt — que precisa
  provar consentimento, provider, idioma, escopo e destino — seria escrito
  por quem não viu metade da decisão.
- O dicionário do projeto resolvido pelo desktop. Descartado: o escopo é
  decidido pelo gateway, e o processo principal do Electron não tem cliente
  de gateway. Forçar isso ali abriria a costura de RPC que a decisão
  descartou. A porta fica pronta; a composition root que a liga pertence ao
  runtime, onde o gateway vive.
- O mute de outros aplicativos "já que o escopo de consentimento existe".
  Descartado nesta fatia: o escopo é a **permissão**, não a capacidade. O
  doctor mostra a permissão como pendente e o ditado funciona sem ela.

**Como o Zavorth reescreveu o DNA:**
- A ilha **captura** (AudioWorklet → PCM cru) e o processo principal
  **decide** (o runtime compõe o ditado; o host apenas dirige a sessão).
- O waveform é uma **barra**, não uma frase: carrega o nível e nada mais, e
  por isso não precisa de tradução nem de cópia.
- A raiz do estado do runtime é resolvida por **uma escada**: o override que
  o runtime honra, o checkout de código-fonte, a instalação canônica e, por
  último, a home do perfil — que sempre existe e por isso é a última.
- O consentimento continua sendo do runtime e continua indo para o receipt.

---

## 13. Origem: o código que existe não é o código que o operador vê

**Onde apareceu:** na auditoria da fase 2 — o momento em que o ditado já
funcionava de ponta a ponta no desktop e, mesmo assim, o operador nunca via
nem o waveform nem o transcript.

**O que aprendemos:**
- Uma feature pode estar **completa no código e ausente na experiência**. A
  ilha tinha a view `note`, a barra de nível dentro dela e o transcript
  pronto para ser escrito — e nenhuma linha em lugar nenhum selecionava
  aquela view. O desenho existia; a seleção não. A lição não é "faltou um
  `setView`": é que uma feature precisa de um caminho **do evento até a
  tela**, e esse caminho não se prova por inspeção de arquivos.
- O **ciclo de vida do recurso** é uma coisa, e o ciclo de vida das fases é
  outra. O microfone fecha quando a *captura* acaba, que pode ser segundos
  antes de a transcrição acabar. Quem conduz a máquina é o fato da máquina,
  não a fase que por acaso chega depois.
- A **copy pertence à superfície**. O runtime envia códigos e conteúdo, nunca
  frases: uma superfície que fala muitas línguas não pode exibir uma frase em
  inglês que o runtime por acaso escreveu. A exceção é o erro, que carrega a
  receita do dono e por isso não pode ser reescrito.
- Um botão de permissão é uma **decisão**, não uma correção. O `--fix` do
  doctor conserta o que se pode consertar sozinho; autorizar a escrita fora
  do aplicativo é uma escolha do operador, e o que ele precisa é de um
  caminho para escolher.

**O que descartamos:**
- O ditado **abrindo a ilha** sozinho. Descartado: a presença da ilha é uma
  escolha do operador, e um evento de fundo que abre uma superfície é
  sequestro de atenção. A *view* é escolhida — o operador pediu, em outro
  aplicativo, e a resposta é a resposta dele — mas a presença não.
- O doctor concedendo a permissão de colagem no `--fix`. Descartado:
  autorizar não é consertar.
- O consentimento adivinhado pela superfície ("é claro que falta a escrita
  fora"). Descartado: quem verificou foi o runtime, e quem verificou nomeia
  o que falta.

**Como o Zavorth reescreveu o DNA:**
- O estado do que a ilha desenha é um **módulo puro** que traduz fases em
  fatos, e a **copy fica na superfície** — assim uma ilha que fala outra
  língua continua honesta.
- A fase `capture-ended` é um **fato da máquina** publicado no contrato do
  host, não um detalhe de UI: o `result` continua sendo a rede de segurança
  terminal.
- A concessão acontece **de onde o ditado acontece**, com o runtime nomeando
  a capacidade que falta, e o doctor passa a apontar para a superfície que
  existe.

---

## 14. Origem: o chip de esforço que mostra só o nível

**Onde apareceu:** no TUI do hermes-agent, onde o esforço é um chip de três
níveis: ele nomeia quanto a execução pode gastar e não diz mais nada.

**O que aprendemos:**
- Um nível, sozinho, é um **rótulo**. Quem opera precisa saber o que o
  nível custa (orçamento), por que ele foi escolhido (motivos de aprovação),
  para onde ele roteia (worker ou síntese) e quanto custa em dinheiro.
- A superfície do esforço é um **painel**, não um chip. O chip é a
  *consequência* de uma decisão de runtime que precisa ser explicada.
- Três níveis são uma escolha de quem construiu o TUI, não uma propriedade
  do problema: existem execuções que precisam de um patamar acima do "deep".

**O que descartamos:**
- O chip de três níveis como superfície inteira. Descartado: sem orçamento e
  sem motivo, um nível é uma promessa que o runtime não consegue cumprir.
- Traduzir o nível do TUI direto para o Zavorth. Descartado: a escada do
  Zavorth é um conceito próprio, e ela existe porque o orçamento, o
  roteamento e a aprovação são decididos **juntos**.

**Como o Zavorth reescreveu o DNA:**
- A escada tem quatro níveis — `low`, `standard`, `high`, `ultra-code` — e
  vive em `packages/zavorth-core/src/domain/effort`.
- Cada nível carrega um **orçamento** (`EFFORT_BUDGET_DEFAULTS`), um
  **roteamento** (`getEffortRouting`) e um **veredito de aprovação** com os
  motivos (`resolveEffortApproval`).
- A superfície compartilhada (`EffortPanel` em `packages/zavorth-ui`) mostra
  nível, orçamento, motivos e roteamento juntos — e o nível exibido vem do
  runtime real, não de um estado simulado.

---

## 15. Origem: a anatomia de um shell de desktop

**Onde apareceu:** no shell do harness-studio — trilho lateral, canvas,
inspetor — e na sua paridade visual escura, que o desktop do Zavorth buscou
reproduzir linha a linha.

**O que aprendemos:**
- A anatomia de um workspace de desktop é uma **hierarquia de superfícies**
  (canvas, elevada, afundada, sobreposta) e nada mais. Quem entende a
  hierarquia entende onde qualquer elemento deve ficar.
- A **calma é uma decisão**: uma aprovação que grita em âmbar faz o
  operador tratá-la como alarme, e um alarme habituado deixa de ser lido. O
  risco é comunicado pelo selo e pelo texto, não por uma moldura de alerta.
- A **barra de título pertence ao sistema operacional**. Desenhar a própria
  é custo sem ganho: perde-se o comportamento de encaixe, o foco e a
  acessibilidade dos botões do sistema.

**O que descartamos:**
- A **paridade de pixel** como objetivo. Descartado: copiar valores literais
  congela a paleta de quem nos inspirou e transforma a referência em dívida.
  O que fica é a *decisão* (hierarquia, calma, chrome do sistema), reescrita
  com os nossos próprios tokens.
- Os **SVGs desenhados à mão** e os emojis no lugar de ícones. Descartados:
  duas superfícies que significam a mesma coisa precisam desenhá-la do mesmo
  jeito, e a família fechada de ícones é o que garante isso.

**Como o Zavorth reescreveu o DNA:**
- `packages/zavorth-ui` tem a taxonomia de superfície do token graph
  (canvas, raised, sunken, overlay) e a escala de elevação
  (`shadow-zv-sm` … `shadow-zv-xl`).
- Os cartões de aprovação do design system são **calmos** de propósito: o
  risco é comunicado pelo selo e pela copy, nunca por uma moldura colorida.
- A barra de título saiu do renderer: o chrome nativo é o overlay do sistema
  operacional, tokenizado pelo renderer e empurrado ao processo principal
  (ADR-024).

---

## 16. Origem: a escala de raciocínio separada da escada de esforço

**Onde apareceu:** nos harnesses que tratam "quanto o modelo deve pensar" como
uma escala própria e registram **o motivo** da decisão: pedido como veio,
limitado por teto, ou recuado a um valor padrão.

**O que aprendemos:**
- Quando um pedido é **rebaixado**, o operador precisa saber que foi
  rebaixado e porquê. Sem o motivo, "eu pedi ultra e recebi high" vira um
  defeito sem explicação.
- "low" na escala do **usuário** não é "low" na escada de **execução**. São
  promessas diferentes: uma fala do modelo, a outra fala do orçamento.
- Uma escala que o host pode **limitar** precisa carregar o teto junto com a
  decisão, senão o mesmo pedido produz resultados diferentes em máquinas
  diferentes.

**O que descartamos:**
- Fundir as duas escalas num enum só. Descartado: isso colapsa três
  perguntas — quanto a execução pode gastar, quanto o modelo deve pensar e
  o que o provider aceita — num único número, e qualquer uma das três passa
  a ser lida como se fosse a outra.
- Escalar o motivo para toda decisão. Descartado: o motivo pertence à
  **negociação** (a escala do raciocínio), não ao **orçamento** (a escada).

**Como o Zavorth reescreveu o DNA:**
- `ProviderReasoningScale` e `decideReasoningScale` vivem em
  `packages/zavorth-core/src/domain/effort/reasoning-scale.ts`, e a decisão
  carrega `reason: 'as-requested' | 'capped' | 'fallback'` e o teto
  aplicado.
- `mapEffortToProviderReasoning` é o **único** ponto de contato entre a
  escada e o vocabulário do provider (ADR-026).
- O `EffortPanel` compartilhado mostra a escada e o orçamento; a escala do
  raciocínio aparece com o seu motivo, lado a lado mas nunca misturada.

---

## 17. Origem: um gateway, duas superfícies

**Onde apareceu:** no gateway JSON-RPC do openclaw e no cliente ACP: o mesmo
protocolo serve o CLI, o web e o desktop, e cada uma dessas superfícies é um
host do mesmo protocolo.

**O que aprendemos:**
- Uma superfície que fala com o runtime por **um** protocolo não precisa de
  um protocolo paralelo por superfície. O REST ao lado do gateway é duas
  verdades sobre o mesmo runtime.
- O transporte é uma **porta**, e a porta pertence ao host: o núcleo conhece
  o formato da mensagem, nunca o socket.
- O **envelope** é a contrato entre as pontas: um `id` que amarra a resposta
  ao pedido e um resultado tipado que carrega o erro junto com o valor.

**O que descartamos:**
- A camada REST legada do Zavorth (`/api/*`). Descartada: ela é morta, e
  mantê-la ao lado do gateway só criaria duas respostas para a mesma
  pergunta.
- Uma camada de simulação por host (escrita direta, gateway de mentira).
  Descartada: uma simulação que "funciona" é pior que uma ausência, porque
  consome o esforço de descobrir que o caminho real nunca foi exercido.

**Como o Zavorth reescreveu o DNA:**
- O gateway no domínio (`packages/zavorth-core/src/infrastructure/gateway`) é
  só a **porta**: `GatewayTransport`, `GatewayClient` e os envelopes. Nenhum
  socket, nenhum `fetch`.
- O transporte real é `@zavorth/gateway-client` (JSON-RPC sobre WebSocket) e
  é o mesmo nos dois hosts.
- O código de escrita direta e o simulador foram removidos: o caminho que a
  superfície exercita é o caminho de verdade.

---

## Princípios que sobreviveram a todas as inspirações

1. **Um dono por decisão.** Escopo: `SessionAnchorResolver`. Fato:
   `MemoryService`. Classificação: `MemoryWriteScopeResolver`. Governança:
   `zavorth doctor`.
2. **Ausência não é permissão.** `scope_id` é `NOT NULL`; recall sem escopo
   é consulta inválida.
3. **Identidade ≠ rótulo ≠ caminho.** O `scope_label` nunca participa de
   identidade nem de unicidade.
4. **A decisão é auditável.** Nível, motivo e confiança viajam com o fato.
5. **O rebaixamento é o caminho padrão.** O doctor e o GC **nunca** apagam
   um fato do usuário; rebaixam, escondem ou re-homed.
6. **A ausência de fato é `skipped`, não saudável.** Um check que não pôde
   rodar é `skipped`.
7. **O gate é executável.** A regra vira código de CI, não um parágrafo de
   documentação.
8. **A voz não é um comando.** Falar é produzir texto; o ditado e o comando
   de voz são produtos diferentes, com receipts diferentes.
9. **Ausência de consentimento é ausência, não recusa.** Um escopo nunca
   concedido é `pending`, e o receipt mostra exatamente o que faltou.
10. **O receipt é o produto.** O áudio é descartado, o texto sai, a prova
    fica.
11. **A composição traduz; ela não decide.** Cada porta tem um adaptador
    sobre o serviço que **já é dono** da capacidade: o adaptador converte a
    forma, e quem decide continua sendo o dono. Se um adaptador precisar
    decidir, é sinal de que há duas verdades — e duas verdades divergem.
12. **A máquina é do host; o domínio é do runtime.** O microfone, o clipboard,
    a tecla e a janela pertencem ao processo que mora na máquina; o
    consentimento, o escopo, o recognizer e o receipt pertencem ao runtime.
    Nenhum decide o que é do outro.
13. **Um fato que sobrevive é escrito por acréscimo.** O receipt é um evento:
    uma linha, acrescentada, nunca reescrita. Reescrever um arquivo inteiro
    para registrar um evento abre a janela em que um processo que morre perde
    a prova.
14. **Prontidão se prova no disco.** Um caminho configurado não é um
    recognizer: o binário e o modelo precisam estar lá. E a prontidão tem um
    único dono de leitura, para que dois doctors não contem histórias
    diferentes sobre a mesma máquina.
15. **A fronteira assíncrona guarda a intenção, não a mensagem.** O estado
    segue o que se quer, não a ordem em que os comandos chegaram: um "pare"
    que chega enquanto o microfone ainda abre não pode se perder.
16. **O estado que sobrevive tem uma raiz, e a raiz tem uma escada.** Cada
    processo que escreve no mesmo estado precisa resolver a mesma raiz, por
    uma regra escrita e testada. Duas raízes inventadas são duas verdades
    sobre o mesmo arquivo.
17. **Código sem caminho para a tela não é uma feature.** A feature existe
    quando existe um caminho do evento até o que o operador vê. A view é
    selecionada; a presença da superfície não é sequestrada.
18. **Quem conduz a máquina é o fato da máquina.** O microfone fecha quando a
    captura acaba, não quando a transcrição acaba.
19. **A copy é da superfície; o erro é do dono.** O runtime envia códigos, a
    ilha escreve as frases — e o erro, que carrega a receita, atravessa
    intacto.
20. **Conceder é decidir, e uma decisão não é um `--fix`.** O doctor
    conserta o que se pode consertar sozinho; a permissão é concedida de
    onde a ação acontece, com o dono nomeando o que falta.
21. **Um nome por papel, um valor por papel.** O tokengraph tem três
    camadas — valor, papel, decisão de componente — e cada papel tem um
    único dono. Promover um papel por acidente é como um grafo de tokens
    vira uma gaveta de tralha.
22. **A cópia é um bloco, não uma linha.** Duas superfícies que declaram a
    mesma propriedade CSS compartilham boilerplate, não autoria; uma
    *cópia* deixa linhas contíguas na mesma ordem. O gate de proveniência
    mede o bloco, porque é o bloco que denuncia a cópia.
23. **O pacote de domínio não conhece o host.** Regra absoluta: todo
    import do pacote de domínio é relativo. Sem framework, sem Electron,
    sem navegador, sem built-in do Node no domínio — e sem dependência de
    outro pacote Zavorth. A checagem é feita na árvore sintática, não no
    texto, para que uma palavra proibida num comentário nunca tripule o
    gate.
