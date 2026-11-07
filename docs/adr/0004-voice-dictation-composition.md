# ADR 0004 — Voice Dictation Composition (binding the ports to the real infrastructure)

- Status: accepted (Fase 2 — fatia 2, composição)
- Date: 2026-11-07
- Author: Zavorth voice work (`feat/voice-flow`)

## Context and problem

ADR-0003 entregou o núcleo do ditado: um serviço de domínio que fala **só por
portas**. O núcleo decide; ele não executa. As portas, porém, ainda não têm
implementação real, e três decisões do ADR-0003 continuam sem código:

| Porta do núcleo | O que existe hoje | Lacuna real |
| --- | --- | --- |
| `VoiceDictationTranscriberPort` | `AudioTranscriptionService` (serviço canônico de STT) | Não há adaptador — e o serviço **descarta o idioma detectado**: `SttTranscribeOutput.language` existe e nunca chega ao resultado |
| `VoiceDictationConsentPort` | `VoiceConsentService` | Escopo **único** (`voice-capture-local`); um registro por usuário, não por capacidade; storage injetado mas sem implementação persistente |
| `VoiceDictationContextPort` | `MemoryScopeProvider` → `MemoryScope` | Não há adaptador — e **não existe fonte de vocabulário de projeto** em lugar nenhum |
| `VoiceDictationTargetPort` | IPC `zavorth:writeClipboard` no Electron | Não há adaptador — e **não existe injeção da tecla de colagem** (só existe escrever no clipboard) |
| `VoiceDictationAudioPort` | — | Fora do escopo: exige captura **fora** do aplicativo (bridge de OS) |
| `VoiceDictationSurfacePort` | — | Fora do escopo: exige a view de voz na ilha (waveform + transcript ao vivo) |

Decisões do ADR-0003 ainda sem implementação:

- **D5 (default local, nunca cascata cloud)** — `VoicePreferenceService.resolveStt()`
  ainda recusa escolher qualquer default ("Zavorth will not pick a default
  speech model for you").
- **Superfície `'voice'`** — `SESSION_ANCHOR_SURFACES` não lista `'voice'`, e
  `resolveSessionAnchor` **lança** em uma superfície desconhecida. Um ditado
  disparado por hotkey, fora de qualquer janela do Zavorth, não tem como
  resolver a sua âncora.

## Options considered

### A. Preencher as portas dentro do núcleo (dependências concretas no serviço)

**Descartado.** Contradiz D1 do ADR-0003. O núcleo passaria a conhecer
`AudioTranscriptionService`, `VoiceConsentService`, `MemoryScopeProvider` e o
clipboard do sistema; testar o ditado passaria a exigir um sistema operacional.
É o oposto de "complexo por dentro, simples por fora": o simples viraria o
núcleo, e o núcleo viraria o aglomerado.

### B. Um `VoiceFlowService` novo que reimplante STT, consentimento e contexto

**Descartado.** Cria uma segunda verdade sobre "qual STT está ativo" e sobre
"qual é o consentimento do operador" — exatamente a classe de erro que a
reconciliação do 1.9 paralelo eliminou no plano de memória. O registry de STT
(`SttBackendRegistry` + packs + 6 transports) já existe e é testado.

### C. Adaptadores de infraestrutura sobre as portas, cada um sobre o dono existente da capacidade

**Escolhida.** Cada porta recebe um adaptador que delega ao serviço que **já é
dono** da capacidade:

| Porta | Adaptador | Dono da capacidade |
| --- | --- | --- |
| transcrição | `VoiceDictationTranscriberAdapter` | `AudioTranscriptionService` |
| consentimento | `VoiceDictationConsentAdapter` | `VoiceConsentService` |
| contexto | `VoiceDictationContextAdapter` | `MemoryScopeProvider` + `zavorth.yml` |
| alvo | `VoiceDictationTargetAdapter` | clipboard + colagem injetados pelo host |

O núcleo continua sem depender de nada concreto; o repositório continua com um
dono por capacidade; e cada adaptador é testável sem sistema operacional.

## Decision

### D8 — Um dono por capacidade, um adaptador por porta

O adaptador é a **única** ponte entre o núcleo e um serviço existente. Ele
traduz, e não decide: o adaptador de transcrição não escolhe provider, o
adaptador de consentimento não decide o que é consentido, o adaptador de
contexto não decide o escopo. Quem decide continua sendo o dono.

O adaptador de transcrição **desliga a cascata legada** explicitamente
(`allowLegacyCascade: false`): a escolha de provider pertence à resolução de
preferências, e o ditado nunca a ultrapassa por conta própria.

### D9 — O consentimento é gravado por capacidade, não por usuário

`VoiceConsentService` guardava **um** registro por usuário, com um escopo
fixo. Com três capacidades distintas (capturar localmente, escrever fora do
Zavorth, silenciar outros aplicativos), um registro por usuário é insuficiente:
revogar "escrever fora" apagaria também "capturar localmente".

O storage passa a ser indexado por `(userId, scope)`. O escopo padrão
continua sendo `voice-capture-local`, e **todo** o comportamento atual — o
doctor, `ensureConsented`, `isConsented`, `accept`, `revoke` — permanece
idêntico quando o escopo não é informado. A mudança é **aditiva**: nenhuma
assinatura pública muda de forma incompatível, apenas ganha um parâmetro
opcional de escopo.

### D10 — O idioma detectado viaja no resultado canônico da transcrição

`SttTranscribeOutput.language` já existe e é preenchido pelos providers
(OpenAI, Deepgram, Azure). `AudioTranscriptionService` o descartava: o
resultado canônico carregava provider, modelo e texto, mas não o idioma.

O idioma passa a viajar em `AudioTranscriptionResult.language`. É **aditivo**:
um campo novo, preenchido com o idioma que o provider reportou e, quando o
provider não reporta nada, com o idioma que o operador pediu (e `null` quando
nem isso existe). O receipt do ditado passa a poder provar o idioma de fato,
em vez de afirmar o idioma que foi *solicitado*.

### D11 — O vocabulário do projeto vive em `voice.vocabulary`, dentro do `zavorth.yml`

O `zavorth.yml` já é o dono da configuração por projeto, e sua seção `voice:`
já existe. O dicionário do projeto entra ali:

```yaml
voice:
  vocabulary:
    - term: Zavorth
      kind: proper-noun
    - term: whisper.cpp
      kind: technical
```

Isso é preferível a inventar um arquivo novo (`.zavorth/voice-vocabulary.json`)
por três motivos: o arquivo já é **do projeto** (o dicionário viaja com o
projeto, por construção); o dono da configuração já valida a forma (Zod); e
não nasce um segundo lugar onde a configuração de voz mora.

O esquema valida `term` (texto não vazio) e `kind` (`proper-noun`,
`technical`, `identifier`). A normalização, a deduplicação sem diferenciar
caixa e o limite de tamanho continuam sendo do `VoiceDictationVocabularyPolicy`
(ADR-0003) — a configuração entrega os termos, a política decide o prompt.

O arquivo continua sendo lido com a política já existente do dono da
configuração: um `zavorth.yml` ilegível cai nos defaults, como qualquer outra
seção. A política de fallback **não muda** aqui.

### D12 — `'voice'` é uma superfície de sessão, não uma superfície de workspace

`'voice'` entra em `SESSION_ANCHOR_SURFACES` (para que a âncora de um ditado
resolva como qualquer outra superfície, e não lance) e **não** entra em
`WORKSPACE_ANCHOR_SURFACES`. Um ditado disparado por hotkey acontece enquanto o
operador está em outro aplicativo: ele não abriu uma pasta do Zavorth, então a
âncora degrada para o projeto ativo do perfil — nunca para um escopo global
compartilhado.

### D13 — O default local do STT é uma fatia própria, não esta

D5 decide que o default do STT é local e que nunca há cascata cloud. A
implementação de D5 toca o **plano de voz inteiro**, não só o ditado:

- `resolveStt()` deixa de recusar, o que muda o resultado de `VoiceProbeService.probeStt()`
  (que passaria a reportar "STT pronto" sem verificar se o modelo local está
  instalado — uma mentira), de `VoiceDictationIngress`, de `MessagingChannelVoiceIngest`
  e de quatro asserções que hoje codificam a decisão de produto "Zavorth will
  not pick a default speech model for you".

Uma mudança de política global que altera a honestidade de um probe e de um
teste de produto **não** deve viajar escondida dentro de uma fatia de
composição. D5 fica para a fatia que o implementa — junto com a correção da
honestidade do probe.

Nesta fatia, o adaptador de transcrição já converte "nenhum provider pode
ouvir" em `provider-unavailable` com a receita de configuração, que é
exatamente o resultado que D5 exige quando o provider local não está
instalado.

## Consequences

### Positive

- O núcleo do ditado passa a ter implementações reais de quatro das seis
  portas, todas testáveis sem microfone, sem sistema operacional e sem rede.
- Cada capacidade continua tendo **um** dono: STT, consentimento, escopo e
  configuração de projeto. A composição não cria um segundo lugar para
  decidir nada.
- O idioma detectado passa a ser provável no receipt, em vez de apenas
  solicitado.
- O dicionário do projeto nasce dentro do arquivo que já é do projeto e da
  sua configuração — sem formato novo, sem parser novo.
- O consentimento por capacidade é o que habilita a mute de outros aplicativos
  sem abrir uma brecha: cada concessão é verificada antes do que ela autoriza.

### Negative

- A gate da Fase 2 **continua aberta**: a tecla de colagem em outro
  aplicativo, a hotkey com press/hold e a captura de microfone fora do app são
  bridges de sistema operacional e ficam para a fatia de host. O que existe
  hoje ainda é `clipboard.writeText` por IPC.
- O `zavorth doctor` ainda não mostra o estado do ditado por capacidade (a
  consentimento gravado por capacidade aparece como o consentimento de captura
  local, que é o escopo padrão). A superfície de governança vem com a fatia
  de host.
- `resolveStt()` continua recusando um default: até a fatia de D5, um operador
  precisa configurar um provider (ou instalar o local e apontá-lo) para o
  ditado funcionar.
- O plug de STT continua fora do plugin-sdk (`registerSttProvider`): o
  `transport: 'mcp'` já permite um provider de STT por plugin sem código novo,
  mas a ergonomia do `kind: 'voice'` continua genérica.

### Neutral

- Nenhum comando novo é introduzido (regra do plano mestre); o caminho de
  governança continua sendo o `doctor`.
- Nenhuma dependência externa nova.

## Challenge questions (answered before implementation)

**A.1 — Qual problema real esta fatia resolve?** O ditado existe como núcleo
sem nenhuma porta implementada: ele é testável, mas não executa. Esta fatia
transforma a abstração em comportamento real do lado do domínio.

**A.2 — Há uma solução mais simples?** Sim: um `VoiceFlowService` com STT,
consentimento e contexto próprios seria menos código. Mas criaria uma segunda
verdade sobre o STT ativo e sobre o consentimento — o custo de manutenção e a
reversão são piores que o custo desta composição.

**A.3 — A complexidade é prematura?** Não. Os adaptadores são finos: traduzem
a forma da porta para a forma do dono. A decisão complexa (o núcleo falando por
portas) já foi tomada e registrada no ADR-0003; aqui só há tradução.

**B.4 — Caso leve.** Um operador com o recognizer local instalado fala uma
frase; o consentimento de captura e o de escrita estão concedidos; o texto
aparece no campo em foco; o receipt prova consentimento, provider, idioma,
escopo e destino.

**B.5 — Caso médio (dia a dia).** O operador dita em dois projetos alternando
janelas. O dicionário de cada um vem do `zavorth.yml` do próprio projeto, e o
`scopeId` do receipt diz de qual projeto o texto saiu.

**B.6 — Caso extremo.** O `zavorth.yml` do projeto tem `voice.vocabulary`
malformado. O dono da configuração cai nos defaults (comportamento já
existente do arquivo): o ditado continua funcionando, sem dicionário, e o
receipt mostra `projectScopeId` e um `prompt` ausente. O ditado **não** quebra
por causa do dicionário — o dicionário é um realce, não a transcrição.

**B.7 — Carga 10x/100x.** O dicionário é limitado pelo
`VoiceDictationVocabularyPolicy` (64 termos). Mil ditações simultâneas são
limitadas pelo host (a hotkey global serializa a ativação), não pelo domínio.

**B.8 — Provider indisponível por 5 minutos / 5 horas / 5 dias.** O adaptador
levanta `provider-unavailable` com a receita de configuração; o receipt
registra a falha; nenhum app externo é tocado. Não há degradação silenciosa
nem cascata para a nuvem.

**B.9 — Entrada malformada.** Áudio vazio ou curto é barrado pelo preflight do
`AudioTranscriptionService`; consentimento ausente é `pending`, nunca
`accepted`; um arquivo de configuração ilegível cai nos defaults do dono da
configuração.

**B.10 — Requisições concorrentes.** O `VoiceConsentService` grava por
`(userId, scope)`: duas concessões simultâneas em escopos diferentes não
colidem. Duas ativações simultâneas do ditado são serializadas pelo host
(hotkey global), não pelo domínio — o núcleo é reentrante por konstrução.

**C.11 — Camadas que dependem de sistemas concretos.** Nenhuma camada nova
depende de um sistema concreto: os adaptadores dependem de interfaces do
domínio e de serviços injetados. `AudioTranscriptionService` continua sendo
agnóstico de provider (registry + 6 transports).

**C.12 — Interfaces que permitem trocar qualquer componente.** As seis portas
do contrato do ditado são a interface de troca. Trocar o provider de STT é
trocar a configuração do registry; trocar o consentimento é trocar o storage;
trocar o destino da escrita é trocar o host.

**C.13 — Se trocarmos X por Y amanhã.** Trocar o backend de STT: nada no
ditado muda (o adaptador fala com `AudioTranscriptionService`). Trocar o
gerenciador de consentimento: troca-se o storage e o `VoiceConsentService`; o
adaptador continua igual. Trocar o SO: troca-se a implementação de clipboard e
colagem; o adaptador continua igual. O custo de reversão é baixo em todos os
casos.

**C.14 — Ponto único de falha.** O `AudioTranscriptionService` é o dono do
STT e é um ponto único já existente. A composição não acrescenta outro: se
ele cai, o ditado falha de forma explícita e verificável.

**D.15 — O que o usuário vê.** Nada nesta fatia: ela é a ligação interna. A
superfície visível (hotkey, waveform na ilha, texto colado) vem com a fatia de
host.

**D.16 — Configuração.** O dicionário do projeto é uma lista em
`zavorth.yml`, ao lado do que já está lá. O consentimento por capacidade é
gravado pelo serviço de consentimento, não editado à mão.

**D.17 — Um usuário não-técnico entenderia?** O dicionário é a única peça
técnica: uma lista de termos. O resto é invisível — e é assim que deve ser.

**E.18 — Limitações reais.** A gate da Fase 2 não fecha aqui: falta a tecla
de colagem, a hotkey com press/hold e a captura fora do app. O receipt ainda
não entra no ledger canônico de invocation receipts (falta um `kind` de voz).
O doctor ainda não mostra o ditato por capacidade.

**E.19 — O que está sendo omitido.** Nada relevante está sendo omitido: as
três bridges de sistema operacional são explicitamente fora do escopo e
registradas como lacuna no ADR-0003 e no receipt do plano.

**E.20 — Custo de manutenção em 6, 12 e 24 meses.** Os quatro adaptadores são
finos e delegam; o custo é o de qualquer adapter. O ponto que exige atenção
é o contrato de consentimento: ele passa a ter três escopos, e todo novo
escopo precisa de uma concessão, de um registro e de um item de doctor.
