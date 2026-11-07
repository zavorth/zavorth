# ADR 0005 — Voice Dictation Host Binding (o ditado encontra a máquina)

- Status: accepted (Fase 2 — fatias 3 a 6)
- Date: 2026-11-07
- Author: Zavorth voice work (`feat/voice-host`)

## Context and problem

ADR-0004 entregou a **composição** do ditado: quatro portas com adaptadores
reais (transcrição, consentimento, contexto, alvo). A gate da Fase 2 continua
aberta porque três portas continuam sem implementação e porque nada **executa**
o ditado:

| Lacuna | Onde está | O que falta |
| --- | --- | --- |
| `VoiceDictationAudioPort` | — | O host precisa entregar o áudio capturado; o núcleo não sabe o que é um microfone |
| `VoiceDictationSurfacePort` | — | O host precisa desenhar a onda e o transcript ao vivo; o núcleo não sabe o que é uma janela |
| `VoiceDictationReceiptPort` | — | O receipt precisa sobreviver ao processo, em disco, de forma que possa ser lido depois |
| **Composition root** | `src/bootstrap/` tem composições por plano, nenhuma de voz | Nada instancia `VoiceDictationService` |
| **Doctor do ditado** | `src/presentation/cli/doctor/` tem 14 checks, nenhum de voz | O operador não tem governança sobre o ditado por capacidade |
| **Tecla de colagem** | IPC `zavorth:writeClipboard` só escreve no clipboard | Escrever em outro aplicativo exige a tecla, que é do sistema operacional |
| **D5 (default local)** | `resolveStt()` recusa escolher provider | O caminho offline existe, mas o doctor não diz a verdade sobre ele |

Um achado estrutural muda o desenho do host: **`apps/zavorth-desktop/electron/main.ts`
já importa módulos de `src/`** (`ui-extension-ipc.ts` importa
`src/domain/surface/ui-extensions/UiExtensionRegistry.js`; `wire-protocol/` importa
`src/domain/surface/presentation/wire/*`). O processo principal do Electron é,
portanto, um **host legítimo do runtime**: ele pode rodar o núcleo do ditado
dentro do próprio processo, sem RPC, sem duplicar a decisão e semogar o backend.

## Options considered

### A. O ditado roda no backend e o Electron só entrega a máquina por RPC

**Descartado.** Separaria o núcleo em dois: o backend decidiria consentimento,
escopo e transcrição, enquanto o Electron decidiria onde o texto cai. O
receipt — que precisa provar consentimento, provider, idioma, escopo e destino
— passaria a ser escrito por um processo que não viu metade da decisão. Além
disso exigiria um novo método de gateway e um novo contrato de RPC, para uma
capacidade que roda em um único processo.

### B. O host injeta as três portas restantes e o backend só fica com o núcleo

**Descartado como desenho completo.** É a direção certa, mas sozinha não
executa nada: sem composition root, sem storage de receipt e sem doctor, o
ditado continua sendo um núcleo testável sem comportamento. Esta fatia entrega
as três.

### C. Adaptadores de infraestrutura para as três portas restantes + composition
root + doctor no runtime, com o host do Electron injetando a máquina

**Escolhida.** O runtime do Zavorth ganha o que é do runtime (composição,
storage, doctor) e o Electron ganha o que é da máquina (microfone, clipboard,
tecla de colagem, ilha). Nenhuma decisão é duplicada: o backend continua sendo
o dono do STT, do consentimento e do escopo; o host continua sendo o dono do
sistema operacional.

## Decision

### D14 — O áudio entra como PCM cru e o recognizer recebe um WAV real

O `AudioTranscriptionService` **confere o MIME declarado contra o MIME
detectado nos bytes** e recusa a transcrição quando eles divergem. Um host que
entregue PCM cru com `contentType: 'audio/wav'` faria o ditado falhar na
fronteira, e um host que entregue WAV por frame faria a concatenação produzir um
arquivo inválido.

A porta de áudio declara o que ela **realmente** entrega
(`audio/l16;rate=16000;channels=1`), e o adaptador de transcrição — que é o
dono do formato que o recognizer entende — **containeriza** o PCM em WAV antes
de chamar o serviço de STT. O containerizador é um módulo pequeno e testável,
sem dependência externa.

A energia e o sinal de fala são calculados pelo **adaptador de áudio**, a partir
do PCM, e não pelo host: um detector de voz implementado uma vez vale mais do
que a mesma lógica reimplementada por plataforma.

### D15 — A superfície é um sink de fases; quem desenha é o host

O `VoiceDictationSurfacePort` vira um **sink de eventos** (`listening`,
`waveform`, `transcript`, `result`). O adaptador emite; o host decide se isso
vira uma onda na ilha, uma linha no terminal ou nada. O núcleo nunca conhece
uma janela.

A falha do sink **não** derruba o ditado: quem desenha é acessório, quem
transcreve e entrega não é. O adaptador conta as falhas em vez de propagá-las.

### D16 — O receipt é append-only, no mesmo diretório do consentimento

O receipt é a única prova que sobrevive ao ditado. Ele é gravado como **JSONL
append-only** em `data/runtime/voice/receipts.jsonl`, ao lado do
`data/runtime/voice/consent.json`. Append-only porque o receipt é um evento, não
um estado: reescrever o arquivo inteiro a cada ditado criaria uma janela em que
um processo morrendo perde a prova. O diretório continua gitignored.

### D17 — O default local do STT continua sendo escolha do operador; a honestidade
passa pelo doctor

D5 do ADR-0003 ("o default do STT é local e nunca há cascata cloud") **não** é
implementado nesta fatia, e o motivo continua sendo o mesmo registrado no
ADR-0004: `resolveStt()` recusar ("Zavorth will not pick a default speech
model for you") é uma **decisão de soberania**, espelhada no TTS ("TTS never
auto-selects a voice"). Trocá-la aqui mudaria a honestidade do probe, o
ingresso de ditado por canal e quatro asserções de produto — em silêncio, dentro
de uma fatia de host.

O que esta fatia entrega é a **honestidade**: o doctor do ditado mostra a
**verdade** do caminho local — provider resolvido, modelo, presença do binário
e do arquivo de modelo, e a fonte da decisão (`preference` / `env_explicit` /
`legacy_cascade` / nenhuma). O operador continua escolhendo; o doctor para de
deixar o operador adivinhar.

O caminho offline fica, portanto, **explícito e verificável**: com o provider
local selecionado na preferência, o ditado roda inteiro na máquina, sem rede.

### D18 — A tecla de colagem é do host, e o SO decide como

`VoicePastePort` (já declarado no ADR-0004) é implementado no processo principal
do Electron, com uma estratégia por plataforma. A falha é **honesta**: se a
tecla não pode ser enviada, a exceção sobe e o núcleo cai no caminho que já
existe — o texto fica no clipboard e o receipt registra `copied` em vez de
`written`. Nenhum aplicativo externo é tocado sem que o texto esteja pronto
para ele.

### D19 — O doctor é a superfície de governança do ditado

Um check novo, `checkVoiceDictationReadiness`, mostra:

- os **três escopos de consentimento por capacidade**, cada um com seu estado;
- o **provider de STT resolvido**, sua fonte, seu modelo e o idioma;
- a **prontidão real do caminho local** (binário e arquivo de modelo);
- o **caminho do storage de receipts** e quantos receipts existem;
- se o **bridge de colagem** está disponível nesta plataforma.

É o doctor, e não um comando novo, que governa o ditado (regra do plano mestre).

### D20 — O hotkey de ditado é uma ação nomeada da ilha

A ilha já tem um **registro de hotkeys nomeadas** (`island-hotkeys.ts`) com
override persistido, registro real e estado de "chave tomada". O ditado entra
como uma ação desse registro — `island.dictate` — e nada mais é inventado.

`globalShortcut` não distingue *press* de *hold*: a ação é **alterna**
(primeiro press liga a escuta, segundo press encerra). O *press-and-hold* exigiria
uma bridge nativa e fica registrado como limitação real, não como promessa.

### D21 — A ilha captura, o processo principal decide, e o estado do runtime tem
uma raiz só

A fatia 4 (host Electron) fecha o caminho no desktop. Três decisões:

**A ilha captura o microfone.** O navegador é o único lugar onde um microfone
pode ser aberto; o processo principal do Electron não tem `getUserMedia`. A
ilha captura com um `AudioWorklet` (na thread de áudio, sem passar pela main
thread) e entrega **PCM cru** ao processo principal por IPC. O `AudioWorklet`
foi escolhido sobre o `ScriptProcessor` depreciado pelo mesmo motivo: a
amostra chega sem ser copiada pelo caminho errado.

**O processo principal decide.** O host é uma máquina de estados com **uma
sessão por vez** — a hotkey alterna, e duas capturas disputando os mesmos
frames seria um bug, não uma feature. O runtime é **injetado**: o host nunca
importa a composição, apenas dirige a sessão que recebeu. O `require()` em
tempo de execução do módulo do runtime é deliberado — o projeto Electron
compila com um `rootDir` que não contém o runtime do repositório, e um import
estático quebraria o build do desktop (o bundler ainda embarca o código).

**O estado do runtime do ditado tem uma raiz só.** As concessões e os receipts
vivem em `data/runtime/voice/`, ao lado do resto do estado do runtime. Isso
só vale se o desktop e o runtime concordarem sobre a raiz — e eles não
concordam por acaso: o runtime resolve a sua a partir de `ZAVORTH_PROJECT_ROOT`
ou do diretório em que roda, e o desktop é outro processo, com outro
diretório de trabalho. A raiz é resolvida por **uma escada**, escrita em um
lugar só (`voice-runtime-root.ts`), que espelha a forma como o desktop já
resolve a raiz do runtime para as atualizações (`resolveUpdateRoot`):

1. `ZAVORTH_PROJECT_ROOT` — o override que o próprio runtime honra;
2. o checkout de código-fonte — desenvolvimento e instalações de fonte;
3. a instalação canônica — o runtime empacotado e instalado;
4. a home do perfil — sempre existe, e por isso é a última escada: é onde o
   perfil mora, não onde o runtime mora.

Sem essa escada, o desktop escreveria a prova de um ditado onde o doctor não
procura, e o operator veria "consentimento pendente" depois de ter ditado.

O recibo do consentimento continua sendo o do runtime: o host não decide
nada, e o consentimento é avaliado pelo núcleo antes de o microfone ser
tocado e de novo antes de o texto entrar em outro aplicativo.

### D22 — O microfone fecha quando a captura termina, não quando a transcrição acaba

A auditoria da fatia 5 achou um defeito próprio: o núcleo fecha a porta de
áudio quando a captura acaba (por silêncio, pelo operador ou por falha), mas
o desktop só mandava o renderer fechar o microfone quando chegava a fase
`result`. A transcrição pode levar segundos, e o navegador continuava
gravando durante todos eles — a sala que o operador não pediu para ditar.

A decisão: **o ciclo de vida da captura dirige a máquina, e não o ciclo de
vida das fases**. O fim da captura é um fato da máquina, e a máquina o
diz: o binding do runtime publica a fase `capture-ended` quando o núcleo
fecha a porta de áudio; o host a publica; o IPC manda o renderer soltar o
microfone. A fase `result` continua mandando o comando de parada como a
rede de segurança terminal de um ditado que falhou antes de a captura
chegar ao núcleo.

A porta de áudio do desktop (`voice-dictation-audio-port.ts`) existe para
que esse fato seja provável sem o runtime: o projeto Electron não compila
o runtime do repositório, e um contrato declarado no desktop é testável.

### D23 — A ilha mostra o ditado, e a copy é da ilha

A auditoria achou o defeito mais grave da fatia 5: a ilha tinha uma view
`note` com a barra de nível dentro, e **nunca ninguém selecionava essa
view**. O waveform e o transcript eram desenhados em um lugar que ninguém
via, e o resultado do ditado era descartado no chão. A feature existia no
código e não existia para o operador.

A decisão tem três partes:

**A ilha possui o que desenha.** Um módulo puro (`voice-dictation-state.ts`)
transforma as fases em dois fatos — o nível da voz que está sendo ouvida e
o que o operador é informado. A copy fica na superfície
(`voice-dictation-copy.ts`): o runtime envia códigos e conteúdo, nunca
frases, porque uma superfície que fala muitas línguas não pode mostrar uma
frase em inglês que o runtime por acaso escreveu. A exceção é o **erro**,
que o runtime possui: ele carrega a receita ("nenhum modelo configurado —
configure isto") e reescrevê-lo aqui jogaria a receita fora.

**A view é escolhida; a presença não.** O ditado seleciona a view `note`,
que é onde a barra de nível e o transcript moram. Ele **não** abre a ilha:
a presença dela é uma escolha do operador, e um ditado que abre uma
superfície por si só é exatamente o sequestro de atenção que o desktop
proíbe.

**O ditado é uma ação de primeiro plano.** A hotkey foi o operador, em
outro aplicativo: a ilha mostrar o que ele pediu não é um evento de
fundo, é a resposta a um pedido.

### D24 — O consentimento é concedido de onde o ditado acontece

A gate da Fase 2 é "falar → colado em app externo". O colar exige a
concessão `voice-paste-external`, e o doctor mandava o operador rodar
`zavorth voice consent accept voice-paste-external` — **um comando que não
existe na árvore commitada** (ele vive no WIP do CLI, que está em migração).
Uma remediacao que aponta para uma porta que não existe é uma mentira
sobre o caminho.

Duas alternativas foram pesadas:

**(A) O doctor concede a concessão.** O `--fix` do doctor já concede
`voice-capture-local`; estender para a colagem seria um comando a menos.
**Descartado**: conceder é autorizar, e `--fix` significa "consertar o que
se pode consertar sozinho". Autorizar a escrita fora do aplicativo não é
uma correção automática, é uma decisão do operador — e o que o operador
precisa é de uma decisão, não de um efeito colateral de um `--fix`.

**(B) O desktop concede a concessão, com o runtime nomeando o que falta.**
**Escolhida**. O runtime continua sendo o dono: `VoiceConsentService`
decide o que uma concessão significa e o storage a guarda. O desktop
pergunta ao dono e mostra a resposta. As capacidades que a ilha oferece
são **as que o próprio runtime registrou como pendentes no receipt** — a
superfície nunca adivinha qual permissão falta, e uma concessão de uma
capacidade nunca é concessão de outra.

A consequência é que o desktop passou a ser o caminho de concessão
disponível: o CLI ainda não tem `zavorth voice`, e o doctor continua sendo
o read-model de governança (o mesmo `VoiceDictationReadinessService` que a
ilha e o desktop leem). A remediacao do doctor passou a nomear a
superfície que existe.

## Consequences

### Positive

- As seis portas do ditado têm implementação real; o núcleo executa.
- O receipt sobrevive, é append-only, e é legível pelo doctor.
- O operador tem governança: três capacidades, provider resolvido, prontidão
  real do caminho local, e a disponibilidade do bridge de colagem.
- O caminho offline é real e verificável: provider local escolhido na
  preferência, nenhuma cascata, nenhum áudio sai da máquina.
- O host é o dono da máquina e o runtime é o dono do domínio; nenhum decide o
  que é do outro.

### Negative

- O **press-and-hold** não existe: a hotkey alterna. Um dicionário por
  capacidade, com o estado real, é o que o doctor mostra.
- O `zavorth doctor` ganha um check; a contagem de checks muda (14 → 15).
- A containerização PCM→WAV é código novo, e ele precisa de teste próprio.
- O **dicionário do projeto** ainda não chega ao recognizer pelo desktop: o
  escopo é decidido pelo gateway, e o processo principal do Electron não tem
  cliente de gateway — abrir essa costura seria o RPC que D21 recusou. A
  porta (`VoiceDictationContextPort`) e o adaptador existem e estão testados;
  falta a composition root do runtime que ligue o `MemoryScopeProvider` ao
  host. A lacuna é real e fica registrada, não mascarada.
- O **mute de outros aplicativos** continua sem implementação: o escopo de
  consentimento existe e o doctor o mostra como pendente, mas a capacidade
  (ducking de áudio por SO) não foi construída. O ditado funciona sem ela.
- O **desktop passou a ser o caminho de concessão** (D24). O CLI ainda não tem
  `zavorth voice` na árvore commitada, e a remediacao do doctor passou a
  apontar para a ilha. Uma concessão dada na ilha vale para o runtime
  inteiro — o storage é o mesmo — mas ela só é **oferecida** onde o ditado
  acontece: um operador que nunca ditou nunca vê o pedido.
- A ilha **não abre por causa do ditado** (D23). A view `note` é escolhida,
  a presença não: em modo *strip* o waveform não é visível, porque o modo
  *strip* é uma escolha do operador sobre a presença da ilha, e o ditado
  não pode sequestrar essa escolha. O ditado continua funcionando — o texto
  é colado —; o que não acontece é a ilha aparecer sozinha.
- A fase `capture-ended` é um evento do **ciclo de vida da captura** (D22), e
  não uma fase de UI: ela carrega a informação que o host precisa para
  fechar o microfone. Uma fase que só a UI conhece seria um detalhe
  sensível dentro do contrato entre o processo principal e o renderer.
- O botão "Allow" concede **todas as capacidades pendentes** que o runtime
  nomeou, uma a uma. Uma concessão de uma capacidade nunca é concessão de
  outra, mas a ação do operador é uma só — concessões separadas exigiriam
  uma tela de permissões, que é o que o ADR-0003 já recusou.

### Neutral

- Nenhum comando novo (regra do plano mestre).
- Nenhuma dependência externa nova.
- Nenhuma mudança incompatível de assinatura pública: o `contentType` da porta
  de áudio passa a descrever o que ela entrega, e o adaptador de transcrição
  aceita as duas formas.

## Challenge questions (answered before implementation)

**A.1 — Qual problema real esta fatia resolve?** O ditado existe como núcleo
testável que ninguém consegue executar. Esta fatia é a última peça do caminho:
o host entrega a máquina, o runtime decide, o receipt prova.

**A.2 — Há uma solução mais simples?** Sim: um script solto no Electron que
capture, transcreva e cole. Mas esse script decidiria provider, escopo e
consentimento por conta própria — uma segunda verdade sobre o plano de voz, e
nenhum receipt. O trabalho "extra" de composition root, storage e doctor é o
que impede que o script vire o sistema.

**A.3 — A complexidade é prematura?** Não. Os três adaptadores novos são finos
(uma fila de frames, um sink de eventos, um append). A decisão complexa
(núcleo falando por portas, um dono por capacidade) já foi registrada nos
ADR-0003 e ADR-0004; aqui há tradução.

**B.4 — Caso leve.** Operador com whisper.cpp local instalado e selecionado na
preferência, consentimentos concedidos: fala, o transcript aparece, o texto é
colado no campo em foco, o receipt prova consentimento, provider local, idioma,
escopo e destino. Nada saiu da máquina.

**B.5 — Caso médio.** O operador alterna entre dois projetos: o vocabulário de
cada um vem do `zavorth.yml` do próprio projeto e o `scopeId` do receipt diz de
qual projeto o texto saiu.

**B.6 — Caso extremo.** O provider local está selecionado, mas o binário não
está instalado. O `AudioTranscriptionService` recusa; o adaptador traduz para
`provider-unavailable` com a receita; o receipt registra a falha; nenhum
aplicativo externo é tocado; e o doctor já mostrava a ausência do binário.

**B.7 — Carga 10x/100x.** A fila de frames tem limite: frames acima do limite
são descartados com contagem, nunca com crescimento sem limite. Duas ativações
simultâneas são serializadas pela hotkey, não pelo domínio.

**B.8 — Provider indisponível por 5 minutos / 5 horas / 5 dias.** O mesmo
caminho de `provider-unavailable`: receipt com o erro, nenhum app tocado, sem
cascata para a nuvem.

**B.9 — Entrada malformada.** PCM vazio é barrado pelo preflight do
`AudioTranscriptionService`; consentimento ausente é `pending`; um
`zavorth.yml` ilegível cai nos defaults do dono da configuração; um mic
morto é barrado pelo guard de inatividade do adaptador de áudio.

**B.10 — Requisições concorrentes.** A hotkey alterna entre dois estados, então
há no máximo uma captura por vez. Duas gravações de receipt simultâneas em
arquivos diferentes não colidem; dois processos gravando no mesmo JSONL
acrescentam linhas completas, porque a escrita é de uma linha por evento.

**C.11 — Camadas que dependem de sistemas concretos.** Nenhuma camada nova do
runtime depende de um sistema concreto: o adaptador de áudio é alimentado por
frames injetados, a superfície é um sink injetado, o storage é um arquivo. Só
o host do Electron conhece SO.

**C.12 — Interfaces que permitem trocar qualquer componente.** As seis portas
são a interface de troca. Trocar o SO é trocar a implementação de clipboard e
colagem; trocar o microfone é trocar quem alimenta o adaptador de áudio; trocar
o STT é trocar a configuração do registry.

**C.13 — Se trocarmos X por Y amanhã.** Trocar o SO: só a estratégia de colagem
muda. Trocar o provedor de áudio: só o produtor de frames muda. Trocar o
renderizador da ilha: só o sink de eventos muda. Em todos os casos, o núcleo e
o receipt ficam iguais.

**C.14 — Ponto único de falha.** O `AudioTranscriptionService` continua sendo o
ponto único do STT, e é um ponto único já existente e testado. A composição não
acrescenta outro: se ele cai, o ditado falha de forma explícita e o receipt
registra.

**D.15 — O que o usuário vê.** A onda e o transcript na ilha, o texto colado no
campo em foco, e o estado real no `zavorth doctor`.

**D.16 — Configuração.** Nenhuma configuração nova. O provider local é escolhido
na preferência de voz que já existe; o vocabulário continua no `zavorth.yml`; o
consentimento é gravado pelo serviço que já o possui.

**D.17 — Um usuário não-técnico entenderia?** O doctor responde a três
perguntas que hoje não têm resposta: posso gravar? posso escrever fora? o
reconhecimento está pronto?

**E.18 — Limitações reais.** O press-and-hold precisa de bridge nativa. O
`resolveStt()` continua recusando escolher provider — por decisão de
soberania, e o doctor mostra a verdade em vez de escondê-la. O receipt do
ditado ainda não entra no ledger canônico de invocation receipts.

**E.19 — O que está sendo omitido.** A press-and-hold, o kind de voz no ledger
canônico e a skin visual da ilha são explicitamente fora do escopo e ficam
registrados como lacuna no receipt do plano mestre.

**E.20 — Custo de manutenção em 6, 12 e 24 meses.** Os adaptadores são finos e
delegam. O ponto que exige atenção é o contrato de consentimento: três
escopos, e todo escopo novo precisa de uma concessão, de um registro e de uma
linha no doctor.

**F.21 — A fase `capture-ended` pertence ao contrato do host ou ao do
renderer?** Ao contrato do host. O `result` já era o terminador do host, e
uma fase que só existisse para a UI colocaria a política de microfone dentro
de um detalhe de UI. Como consequência, o host conhece a fase e o renderer
apenas a reage — o que é a direção certa da dependência.

**F.22 — E se o renderer não estiver pronto quando a fase `capture-ended`
chegar?** O IPC envia o comando pelo `webContents` da janela de voz; se a
janela foi fechada, o envio falha e o erro é registrado. O `result` continua
sendo a rede de segurança terminal: um ditado que falhou antes de a captura
chegar ao núcleo ainda fecha o microfone. A janela fechada, porém, é um
microfone que **ninguém** fecha — essa é a lacuna real e ela fica
registrada, não mascarada.

**F.23 — Por que a ilha não abre sozinha quando o ditado começa?** Porque a
presença da ilha é uma escolha do operador, e um ditado que abre uma
superfície por si só é sequestro de atenção — a mesma razão que impede o
desktop de navegar por eventos de fundo. A *view* é escolhida porque o
ditado é uma ação de primeiro plano: o operador pediu, em outro
aplicativo, e a resposta é a resposta dele.

**F.24 — E se o consentimento for negado no meio do caminho?** O runtime
devolve `consent-denied` com a lista das capacidades pendentes no próprio
receipt. A ilha mostra exatamente aquela lista e oferece "Allow". Uma
concessão de uma capacidade não toca nas outras, e revogar uma não revoga
a outra — a chave é `(userId, scope)` desde o ADR-0004.

**F.25 — O que aconteceria se o `--fix` do doctor concedesse a colagem?** O
operador autorizaria a escrita fora do aplicativo sem nunca ter pedido
isso, por efeito colateral de um comando de diagnóstico. `--fix` conserta o
que se pode consertar sozinho; uma concessão de escrita externa não é
consertável — é uma decisão. Por isso o doctor apenas informa, e quem
concede é a superfície onde o ditado acontece.

**F.26 — E se o runtime nomear uma capacidade que a ilha não conhece?** A
copy cai no texto genérico ("Zavorth needs your permission before it writes
outside the app") e a concessão ainda acontece: o botão concede os escopos
que o runtime nomeou, e o desktop valida o escopo contra a lista do runtime
antes de conceder. Uma capacidade do futuro não vira um erro na tela — ela
vira uma concessão que ainda não tem frase própria.
