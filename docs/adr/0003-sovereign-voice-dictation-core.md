# ADR 0003 — Sovereign Voice Dictation Core ("Flow")

- Status: accepted (Fase 2 — fatia 1 do núcleo do ditado)
- Date: 2026-11-06
- Author: Zavorth voice work (`feat/voice-flow`)

## Context and problem

Fase 2 do plano mestre ("Voz Flow") exige: hotkey global → falar →
transcrever **offline** → **colar no campo focado de qualquer app externo** →
waveform + transcript ao vivo na ilha → auto-stop por silêncio → idioma
detectado → **dicionário do projeto** (do contexto unificado) injetado no STT →
fallback "copy card" → mute de outros apps **com consentimento** → provider de
STT plugável.

O levantamento da árvore versionada (recebido em 2026-11-06) mostra que o
plano mestre **superestima a lacuna de plugabilidade** e **subestima a lacuna de
governança**. O que existe de fato:

| Peça | Onde | O que faz | Lacuna para a Fase 2 |
| --- | --- | --- | --- |
| Registry de STT | `src/domain/channels/infrastructure/adapters/speech/stt/SttBackendRegistry.ts` | Resolve `providerId` → adapter; carga lazy | **Nenhuma** — já é plugável |
| Packs de provider | `.../stt/SttProviderPackLoader.ts` | Providers como packs | **Nenhuma** |
| Transports | `.../stt/SttTransportFactory.ts` | 6 transports (http/websocket/sdk/cli/in-process/mcp) | **Nenhuma** |
| Contexto de STT | `.../stt/SpeechTranscriptionContract.ts` → `SttTranscribeInput` | Já tem `prompt` (dicionário) e `languageHint` | **Nenhuma** — a porta existe |
| Forma do receipt | `src/contracts/core/SpeechContract.ts` → `SpeechTranscribeResult` | Já tem `receiptId` + `policyDecision.consentRequired` | **Nenhuma** — a forma existe |
| VAD | `src/domain/channels/voice/VoiceVadDecisionService.ts` | Silero quando provisionado, energy-proxy honesto no fallback | Não há **auto-stop** ligando VAD → fim da captura |
| Consentimento | `src/domain/channels/voice/VoiceConsentService.ts` | Consentimento de escopo **único** (`voice-capture-local`) | **Granularidade + auditoria**: não há escopo para mute/paste, e **não há receipt** |
| Hotkey | `agent/src/HotkeyService.ts` | Teclado **do terminal** (stdin TTY) | **Não é hotkey global**; não captura fora do app |
| Captura | `agent/src/VoiceRecorderService.ts` | Grava por **duração fixa** (10 s), sem VAD | **Não para por silêncio** |
| Fluxo | `agent/src/AgentVoiceFlowService.ts` | record → whisper → *echo* (processa intenção) → TTS | **Não cola em app externo** |
| Contexto unificado | `src/domain/memory/application/scope/MemoryScopeProvider.ts` → `MemoryScope` | Escopo do projeto da sessão (`rootPath` + `identity`) | **Nenhuma** — é a porta canônica |
| Serviço canônico de STT | `src/domain/channels/application/AudioTranscriptionService.ts` | Preflight (MIME, duração, silêncio), ordem de providers, cascade **opt-in**, métrica | Aceita `prompt` do caller; o cascade cloud precisa ficar **desligado** (D5) |
| Prompt de STT hoje | `src/domain/surface/infrastructure/ZavorthSpeechToTextBridge.ts` | Injeta uma string **fixa** de contexto | O dicionário do projeto **não** chega ao recognizer |
| Auto-stop no renderer | `apps/zavorth-desktop/src/app/chat/composer/hooks/use-mic-recorder.ts` | `onSilence` / `silenceMs` / `heardSpeechRef` — auto-stop **real**, mas só no composer | Não é exposto ao fluxo global |
| Hotkeys da ilha | `apps/zavorth-desktop/electron/island-hotkeys.ts` | Registro, rebind e persistência de aceleradores | Só `island.toggle`; `globalShortcut` **não distingue press/hold** |
| Plugin SDK | `packages/plugin-sdk/src/definePlugin.js` (`MODULE_KINDS` inclui `'voice'`) | Plugin de voz se liga via `bindCapability` | **Não** existe `registerSttProvider`; mas `transport: 'mcp'` já permite STT por plugin **sem código novo** |

Ou seja: **a plugabilidade de STT, a porta do dicionário, a porta do idioma e a
forma do receipt já existem**. A lacuna real é **um núcleo de ditado que ligue
essas peças sob consentimento granular e prove tudo em receipt**.

Um conflito menor, já visível: `VoiceSttProviderId` promete `'groq'`, mas
`builtinSttProviderConfigs` não tem Groq nem Parakeet. O contrato admite um
provider que o core não embute — isso é **legítimo** (packs), mas o provider
prometido e ausente **não pode** ser o default.

Existe também um **conflito de produto** entre o plano mestre e o código: o
plano pede "Whisper default", enquanto `VoicePreferenceService.resolveStt()`
recusa escolher um default ("Zavorth will not pick a default speech model for
you").

## Options considered

### A. Estender `AgentVoiceFlowService`

**Descartado.** Pertence ao host (`agent/`), depende de `EchoClientService` e
fala a linguagem de *arquivo* (`record(): Promise<string>`), não de quadros de
áudio. Ele processa a **intenção**; a Fase 2 quer **colar texto**. Misturar os
dois produziria um serviço com duas responsabilidades e um contrato que não
suporta auto-stop por silêncio nem transcript ao vivo.

### B. Criar uma infraestrutura de STT nova, "Flow-native"

**Descartado.** Duplicaria `SttBackendRegistry` + packs + 6 transports. Dois
registros de provider significa duas verdades sobre "qual STT está ativo" — a
mesma classe de erro que a reconciliação do 1.9 paralelo eliminou no plano de
memória.

### C. Núcleo de ditado soberano no domínio, sobre as portas existentes

**Escolhida.** Um núcleo provider-agnostic em
`src/domain/channels/voice/dictation/` que:

- **não conhece** nenhum provider de STT — consome uma porta;
- **não conhece** a OS — consome portas de captura, de escrita no alvo e de
  superfície;
- **não conhece** o armazenamento de consentimento — consome uma porta de
  consentimento;
- decide apenas o que é **decisão de domínio**: quais escopos de consentimento
  uma operação exige, quando o silêncio encerra a captura, e qual vocabulário
  entra no prompt do STT;
- **prova tudo em receipt**.

## Decision

### D1 — O núcleo vive no domínio e fala por portas

`src/contracts/voice/VoiceDictationContract.ts` define as portas
(`VoiceDictationAudioPort`, `VoiceDictationTranscriberPort`,
`VoiceDictationTargetPort`, `VoiceDictationSurfacePort`,
`VoiceDictationConsentPort`, `VoiceDictationReceiptPort`). O host de voz
(`agent/`, Electron, CLI) implementa as portas; o núcleo não depende de nenhum
deles.

### D2 — Consentimento por escopo, verificado duas vezes

O consentimento deixa de ser um booleano e passa a ser um **conjunto de
escopos**. A Fase 2 exige três capacidades distintas, e cada uma exige um
consentimento distinto:

| Escopo | Capacidade que autoriza |
| --- | --- |
| `voice-capture-local` | Capturar microfone localmente |
| `voice-paste-external` | Escrever o texto no campo focado de **outro** aplicativo |
| `voice-mute-other-apps` | Silenciar o áudio de outros aplicativos |

O consentimento é verificado **no início** (antes de capturar) e **novamente
antes de escrever fora do app** (a operação que escapa do Zavorth). O estado
de cada escopo viaja no receipt.

### D3 — Auto-stop por silêncio é uma decisão pura

`VoiceDictationSilencePolicy` decide, a partir de amostras de VAD, quando
encerrar a captura: silêncio sustentado por `silenceMs` encerra; a voz retoma
a janela; um teto rígido de duração sempre encerra. A decisão é pura e
testável — o VAD já existe (`VoiceVadDecisionService`), o que falta é a
**política** que liga VAD → fim da captura.

### D4 — O dicionário do projeto vem do contexto unificado, e não pode vazar

O vocabulário é lido do escopo do projeto resolvido pela **âncora de sessão**
(`MemoryScopeProvider.scope()` → `MemoryScope`, a mesma porta do plano de
memória da Fase 1). O vocabulário de um projeto **nunca** entra na transcrição
de outro projeto: o escopo do receipt é a âncora da sessão, e o vocabulário é
filtrado por ela.

O prompt do STT é montado por `VoiceDictationVocabularyPolicy` e entregue no
campo `prompt` de `SttTranscribeInput` — a porta que já existe.

### D5 — Default local, nunca cascade cloud

**Reconciliação do conflito de produto.** O plano pede "Whisper default"; o
`VoicePreferenceService` recusa escolher um default. A decisão do ADR é:

- O **default do STT é local** (Whisper local / `whisper.cpp`). É o único
  default compatível com a gate da Fase 2 ("offline").
- **Nunca** há cascade automático para a nuvem. Se o provider local não
  estiver instalado, o fluxo **falha com `provider-unavailable`** e uma
  receita de configuração — o operador escolhe o provider cloud, de forma
  explícita.
- A recusa de default **permanece válida** para TTS e S2S, onde a escolha
  carrega identidade de voz e não é redutível a um default técnico.

Esta decisão **não altera** `VoicePreferenceService` nesta fatia: a mudança de
comportamento do resolvedor vem com a própria fatia e os próprios testes, para
que uma mudança de política de provider nunca viaje escondida dentro de uma
fatia de orquestração.

### D6 — O receipt prova consentimento, provider, escopo e destino

`VoiceDictationReceipt` registra: os **escopos de consentimento** verificados,
o **provider** e o modelo que transcreveu, o **idioma detectado**, o **escopo do
projeto** (âncora), o **motivo do encerramento** da captura, o **destino** da
escrita e o **resultado** da escrita. **Nunca** guarda áudio bruto. O receipt é
o único artefato que sobrevive ao ditado — o mesmo princípio do plano de
memória: o fato fica, o resíduo some.

### D7 — Fallback é explícito e aparece no receipt

Se a escrita no app externo falhar (campo não focável, app sem foco), o texto
**permanece disponível** e o receipt registra `paste-failed`. O fallback
"copy card" é um resultado **declarado**, nunca um sucesso silencioso: um
ditado que o usuário acredita ter colado e não colou é um bug, não um detalhe.

## Consequences

### Positive

- O núcleo é testável **sem OS, sem microfone e sem rede** — o que torna a
  gate da Fase 2 verificável em CI.
- O consentimento deixa de ser um booleano e passa a ser auditável por
  escopo, o que habilita o mute de outros apps sem abrir uma brecha de
  consentimento.
- O dicionário do projeto melhora a transcrição de nomes próprios sem criar
  um segundo lugar onde o contexto vive.
- A plugabilidade de STT existente é reutilizada, não reimplementada.

### Negative

- A hotkey global e a escrita nativa no app externo **não existem ainda**:
  são as fatias seguintes e dependem de bridge de OS, não de domínio.
- `VoicePreferenceService` continua recusando default até a fatia que muda o
  resolvedor (D5).
- O `AgentVoiceFlowService` existente permanece como está: ele serve o fluxo
  "falar → comando ao agente", que é **outro** produto do fluxo "falar → texto
  colado". Os dois convergem na porta de transcrição, não no serviço.

### Neutral

- Nenhum comando novo é introduzido (regra do plano mestre); o caminho de
  governança continua sendo o `doctor`.

## Known gaps (deliberately not closed by this slice)

These are facts about the tree, recorded so the next slice does not rediscover
them. None of them blocks the core.

1. **The anchor has no `voice` surface.** `SESSION_ANCHOR_SURFACES`
   (`src/domain/memory/domain/scope/SessionAnchorResolver.ts`) does not list
   `'voice'`, so a global dictation outside any Zavorth window would resolve to
   `'unknown'` — the active project of the profile, not a session. The surface
   belongs to the composition slice, together with the decision of which
   session id a global dictation carries.
2. **No write into a foreign application exists.** The only "write outside" is
   `clipboard.writeText` over IPC
   (`apps/zavorth-desktop/electron/main.ts`). Injecting the paste keystroke is
   a native bridge, not a domain concern.
3. **`globalShortcut` cannot express push-to-talk.** It reports a chord, not a
   hold. A press/release bridge is needed before "hold to speak" is real.
4. **`LocalVoiceDictation` sits outside the registry.** It is a second, parallel
   path to Whisper local. The registry already ships a `whisper.cpp` builtin
   pack (`transport: 'cli'`), so the local default does not need it.
5. **The voice metrics channel is not a receipt.** `VoiceMetricsService` keeps
   a volatile ring buffer plus a JSONL tail for telemetry; it has no id, no
   consent and no outcome. The dictation receipt is a different artifact with a
   different lifetime.
6. **The invocation receipt ledger has no voice kind.**
   `ZavorthInvocationReceiptKind` does not include one. Bridging the dictation
   receipt into the canonical ledger belongs to the composition slice.

## Intended composition (later slices)

- **Audio port**: a host-side capture that classifies each chunk with the
  existing `VoiceVadDecisionService` and emits `VoiceDictationAudioChunk`.
- **Transcriber port**: an adapter over the canonical
  `AudioTranscriptionService`, with the legacy cloud cascade **off** and the
  vocabulary prompt **on**.
- **Consent port**: an adapter over `VoiceConsentService` extended to the
  three scopes, persisted by the profile.
- **Context port**: `MemoryScopeProvider.scope()` plus a project vocabulary
  reader, bound to the anchor surface of the dictation.
- **Target port**: clipboard write plus the native paste keystroke, with the
  copy-card fallback when the foreground app refuses the text.

## Challenge questions (answered before implementation)

**Leve — o provider local não está instalado.** O núcleo não escolhe provider:
a porta de transcrição devolve `provider-unavailable`, o fluxo encerra sem
tocar em nenhum app externo e o receipt registra a falha com a receita de
configuração. **Nunca** há fallback automático para a nuvem (D5).

**Extremo — o usuário fala por 30 minutos com o microfone aberto.** O teto
rígido de duração encerra a captura mesmo com voz contínua, o motivo
(`max-duration`) vai para o receipt, e o silêncio sustentado encerra antes
(D3). O áudio capturado é destruído ao fim, como no fluxo atual.

**Limite — o consentimento é revogado no meio do ditado.** A verificação
ocorre no início e **antes da escrita fora do app** (D2). Uma revogação
durante a captura é detectada no passo seguinte: a transcrição termina, o
texto **não** é escrito em outro aplicativo e o receipt registra
`consent-revoked`. Nada escapa do Zavorth.

**Limite — dois projetos abertos, ditado no app A.** O vocabulário e o escopo
do receipt vêm da âncora da sessão. Trocar de projeto **durante** a captura
não muda o vocabulário já montado: o texto pertence ao projeto que estava
ancorado quando o ditado começou, e a âncora é a mesma do plano de memória
(primeiro vínculo vence, nunca re-derivado).

**Limite — o app externo não aceita a escrita.** O receipt registra
`paste-failed` e o texto permanece disponível para o fallback explícito (D7).
O fluxo nunca reporta sucesso quando não houve escrita.

**Limite — duas ativações simultâneas.** O núcleo é reentrante: cada ativação
tem seu próprio receipt e seu próprio estado de captura. A serialização
(global hotkey) é responsabilidade da camada de host, não do domínio.
