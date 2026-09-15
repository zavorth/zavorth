→# Zavorth → Plano de Implementação: Reorganização Arquitetural Completa

> **Documento-fonte para execução humana e por agentes de IA.**
> Princípio-mestre: **EXTENDA, NÒO DUPLIQUE.** Toda feature nova deve nascer dos motores que já existem no Zavorth. Criar um segundo sistema para algo que já tem um é a doença original deste projeto → ela termina aqui.
>
> **Segunda lei (transversal, todas as fases): NOMES EXPLICAM.** Arquivos, variáveis, funções, chaves de config e commits devem dizer pelo próprio nome o que são e o que fazem → buscar pelo nome tem que levar direto ao conceito, sem abrir arquivos. Ver regra §11.1-9.
>
> Idioma do código, comentários, nomes e commits resultantes: **100% inglês (EN-First)**, conforme padrão clean-code do projeto. Este documento vive fora do repositório (Downloads); se um dia for movido para `docs/`, deve ser traduzido para inglês.
>
> Data da auditoria-base: 2026-09-14 · Branch-base: `refactor/foundation-consolidation` (HEAD 366b5e982) · 786 arquivos alterados sem commit.

---

## 0. Diagnóstico consolidado (evidência verificada)

### 0.1 O que JÁ ESTÁ BOM (motores a reutilizar → não reescrever)

| Motor | Onde vive | Por que é a base do futuro |
|---|---|---|
| Plugins declarativos de provider (35+ manifests) | `src/providers/plugins/*.plugin.ts` + `PluginLoader.ts` + `ProviderPluginManifest.ts` | Equivalente Zavorth do `ProviderProfile` do Hermes: adicionar provider já é registro, não código |
| Fábrica dinâmica | `src/providers/ProviderFactory.ts` (`DynamicAdapterProvider`, `TransportBasedProvider`, resolvedor fuzzy por catálogo) | Sem switch de vendor no ponto de montagem |
| Roteador por tiers/capacidades | `src/services/plugins/LLMRouterService.ts` → já expõe `importFromDynamicCatalog()` (:263) | Seleção por capability/custo/latência, não por nome de modelo |
| Emulação universal de tool-calling | `src/providers/EmulatedToolCallingProviderDecorator.ts` (aplicado automaticamente pela fábrica) | Modelos sem function-calling nativo usam as mesmas ferramentas |
| Adaptador multi-protocolo | `src/providers/ZavorthUniversalDynamicAdapter.ts` (openai_compatible, gemini_native, claude_native, ollama_native) + SSRF guard (`src/security/SanitizedProviderFetch.ts`) | Transporte unificado real |
| Descoberta de modelos (JÁ EXISTE) | `src/services/providers/catalog/discovery/OpenAiCompatibleModelDiscoveryAdapter.ts` + `src/providers/catalog/FetchCatalog.ts` | O handshake `/v1/models` já foi construído → só está mal-plugado |
| Catálogo/registro de providers | `src/services/providers/catalog/ProviderCatalogRegistry.ts` (tem `registerCustomProvider()`) | Entrar provider novo aqui, não por env nova |
| Registro simétrico de canais (JÁ EXISTE) | `src/gateways/ChannelGatewayRegistry.ts` (genérico) + bootstrap desacoplado (commit 5988ccba1) | O registry de plataformas par é este → a ser EVOLIDO, não substituído |
| Runtime central de canais + SurfaceResponse | `src/runtime/channel-core/CentralChannelRuntimeService.ts` + `src/domain/surface/application/surface-response/` | A espinha única de mensagem já foi construída |
| Config validado por seções | `src/config/` (`env.ts` 229 linhas tipadas + `sections/` →10) + `zavorth.yml` existente na raiz | Base pronta para a separação segredo → comportamento |
| Verificação de fronteiras (JÁ EXISTE) | `scripts/ddd-boundary-check.mjs` | Gate de CI pronto para o ratchet |
| Registro de provider custom (JÁ EXISTE) | `src/providers/ProviderFactory.ts:140` `registerCustomProvider()` / `:168` unregister → usados hoje por `src/tools/ConfigureLlmProfileTool.ts:313/371` | A "porta do agente" para providers custom já existe; falta só alargá-la (Fase 3) |
| Rotação genérica de chaves (JÁ EXISTE) | `src/providers/transports/RotatingKeyClient.ts` | O pool `GEMINI_API_KEY_2..7` reinventa em código compartilhado o que o próprio projeto já tem genérico |
| Plugins de ferramenta carregados do disco (JÁ EXISTE) | `plugins/` raiz (`manifest.json` + `index.js`, `src/contracts/core/PluginRuntimeContract.ts`) | O mecanismo de plugin em disco já funciona p/ tools → providers devem reusar o MESMO padrão |
| Validação live de provider (JÁ EXISTE) | `src/cli/ZavorthProviderLiveValidationService.ts` | Metade do "harness de contrato" da Fase 3 porta 3 já foi escrita |
| Seam de plugin provider + precedente não-HTTP | `src/providers/plugin/ProviderPluginSeam.ts`, `ClaudeAgentSdkProviderPlugin.ts`, `src/providers/transform/ProviderTransform.ts`, `src/providers/transports/TransportAdapter.ts` | O contrato do Provider SDK da porta 2 é a formalização disto → não um conceito novo |

### 0.2 As 8 doenças comprovadas (com números e coordenadas)

**D1 → Gemini forçado no core (26 arquivos).** Fallbacks absolutos e branching por nome fora de `src/providers/`:
- `src/gateways/channels/telegram/controllers/TelegramProviderController.ts:53` →  `|| 'gemini'` (um CANAL escolhendo PROVIDER: inversão de fronteira)
- `src/runtime/agent/AgentRunCostEffortRouting.ts:115` →  `|| 'gemini'`
- `src/agents/UniversalPlanner.ts:19-20` →  branch `providerName === 'gemini'`
- `src/cli/ZavorthCliCommandHelpers.ts:828`, `src/cli/quickstart/ProviderAutoDetector.ts:15` (`defaultModel: 'gemini-2.5-flash'`), `src/cli/LlmRolesCli.ts:51`, `src/cli/ZavorthCliNativeRenderers.status.ts:328`
- `src/services/ProviderControlPlaneService.ts:416` →  lista hardcoded de 10 providers; `:123/:141` →  `preferredOrder: ['gemini', ...]`
- `src/config/sections/modelsConfig.ts:8` →  união fechada `type LiveProviderFamily = 'gemini' | 'openai' | 'anthropic'` (o TIPO impede o resto do mundo)
- `src/services/agent-smartness/LiveUserProviderHarness.ts:143-154` →  rotação `GEMINI_API_KEY_2..7` embutida em código compartilhado; idem `src/config/sections/providerConfig.ts:123-129` (campos tipados por vendor)

**D2 → Telegram forçado (83 arquivos).** Branching fora de `src/gateways/channels/`:
- `src/agents/ConversationalAgent.ts:1298` →  `options?.surface || 'telegram'`
- `src/agents/ConversationalAgent.ts:627` →  **regex** `/telegram|discord|whatsapp|slack|signal|matrix|teams|irc|line|feishu|mattermost/i` como heurística de comportamento (proibida pelo requisito "sem regex")
- `src/api/public/CanonicalPublicApiService.ts:257` →  campo `telegramPrivileged`
- `src/cli/doctor/ZavorthDoctorCheckRegistry.ts:340` →  `checkTelegram()` bespoke
- **Bypass total do gateway pelo CLI**: `src/cli/ZavorthCliChannelCommunicationSupport.ts:195-212` faz `fetch('https://api.telegram.org/bot${token}/sendMessage')` cru lendo `process.env.TELEGRAM_BOT_TOKEN` direto → segunda implementação paralela do envio; inclui `TELEGRAM_DEFAULT_CHAT_ID` (força um chat/usuário específico)

**D3 → Canais que FINGEM envio.** `src/gateways/channels/{whatsapp,slack,signal,email}/`: **zero** chamadas de rede nos adaptadores; apenas `writeFile` em pastas outbox (`data/*-bridge/outbox`). Nenhum processo consumidor entrega na plataforma real →  a mensagem parece enviada e morre numa pasta. O `.env.example` confessa: `WHATSAPP_PROVIDER=stub`, `SLACK_TRANSPORT=stub`.

**D4 → Teatro de demo/evidência na produção.** `src/services` = **1.789 arquivos versionados**, com **51+** de demo/scorecard/certificação (`DemoFlowService`, `DemoModeService`, `ProductEvidenceScorecardService`, `ZavorthDailyUseScenarioTestService`, `SalesPackChannelIoContract`, `LiveReadinessCertificationContract`...). `LiveUserProviderHarness.ts` (1.445 linhas) sonda providers com token mágico `ZAVORTH_LIVE_OK`. `src/agents/swarm/SelfHealingSwarmLoop.ts:73-76` **simula** o auto-conserto ("Simulate Coder applying patch") em vez de executá-lo.

**D5 → Config misturada.** `.env` real é limpo (6 chaves) →S&, mas: `.env.example` = 244 linhas (~150 vars); `src/config/env.ts` carrega 101 vars comportamentais; campos tipados por vendor em `providerConfig.ts`; famílias de env duplicadas (`LLM_PROVIDER` vs `ZAVORTH_DEFAULT_PROVIDER`; `GEMINI_MODEL`/`OPENAI_MODEL`/`QWEN_MODEL`/`DEEPSEEK_MODEL`/`OPENROUTER_MODEL`/`AIGateway_MODEL` uma por vendor). Regra-alvo (Hermes): **`.env` = só segredo; comportamento = `zavorth.yml`/config store; modelos = catálogo dinâmico.**

**D6 → Idioma/usuário forçado.** `env.ts:140` default `ZAVORTH_AGENT_TTS_VOICE='pt-BR-AntonioNeural'`; `NewsRssAdapter.ts:40` feed Google News BR hardcoded; `mobileSupervisionRoutes.ts:56` `<html lang="pt-BR">`; `ProductEvidenceScorecardContract.ts:3` campo `'pt-BR'` obrigatório no contrato; `AgentRunLlmRequestBuilder.ts:649-655` detector fechado {spanish, english, portuguese} + injeção "Answer in Portuguese"; `productizationPacks.ts:335` voz default `pt-BR-FranciscaNeural`.

**D7 → Barrel estático de canais.** `src/gateways/channels/index.ts` re-exporta os 10 canais hardcoded →  canal novo exige editar o core. Oposto de `PlatformRegistry.register_deferred` (Hermes) e `channels/plugins` + catálogo (OpenClaw).

**D8 → Risco de processo.** 786 arquivos sujos num único branch; sem gate anti-recaída, cada IA que mexer depois reintroduz literais de vendor sem perceber.

### 0.3 Erros que o PLANO EXTERNO (outra IA) comete → corrigidos aqui

O plano externo foi auditado linha a linha; seu diagnóstico pontual é **correto e preciso**, e seus melhores mecanismos foram absorvidos (ver Fase 2/3/4). Mas três ideias dele criariam exatamente a duplicação que queremos matar:

| Proposta externa | Realidade do código | Decisão deste plano |
|---|---|---|
| **`[NEW] ModelDiscoveryService`** | Descoberta já existe: `catalog/discovery/OpenAiCompatibleModelDiscoveryAdapter.ts` + `providers/catalog/FetchCatalog.ts` | **ESTENDER** os existentes; nenhum serviço novo |
| **`[NEW] SurfacePlatformRegistry`** | Registry simétrico já existe: `ChannelGatewayRegistry` (commit 5988ccba1) + `CentralChannelRuntimeService` | **EVOLUIR** o existente com o descriptor proposto (limites, capabilities, `probeReadiness`) → a ideia é boa, o endereço era errado |
| **Env nova `LLM_BASE_URL`** | Regra Hermes: `.env` só segredo. Provider custom já tem porta: `ProviderCatalogRegistry.registerCustomProvider()` | Provider custom entra pela **config store** (`zavorth provider add`), não por env |
| `[NEW] DeclarativeWireSchema` (mapear QUALQUER API futura via config com dot-paths, sem código) | Cobertura atual já tem 35 plugins + 4 protocolos + OpenAI-compat + (em breve) stdio; Hermes escolheu deliberadamente profiles em C→DIGO (tipagem + testabilidade) | **RECONCEBIDA**: rejeitada como mini-interpretador de strings no core (família da fragilidade-regex); a ideia **sobrevive** como gerador config→ plugin da Porta 2 (Fase 8). Ver §4 e §9 |

Do plano externo, **ADOTAMOS**: escada de precedência determinística + erro explícito (Fase 2), protocolo `stdio` (Fase 3), `probeReadiness` auto-declarado no doctor (Fase 4), purga cirúrgica das linhas 627/1298/257/340 (Fase 4), e o abraço dos motores existentes com dossiê verificado.

---

## 1. Fase 0 → Baseline de segurança + Ratchet anti-recaída

**Objetivo:** nenhuma linha de refactor antes de proteger o trabalho existente e de criar o portão que impede a bagunça de voltar.

**Ações:**
1. Organizar os 786 arquivos alterados em commits atômicos por domínio (agrupar por área DDD; mensagem no padrão do repo: `refactor(...):`/`fix(...):`). Verificar `git status` limpo ao final.
2. Criar **gate de ratchet** em CI (estender `scripts/` existente, ex. `scripts/agnostic-ratchet.mjs`):
   - Conta ocorrências de `'gemini'`/`'telegram'` (e irmãos: `'openai'`, `'discord'`) fora dos diretórios de adaptador (`src/providers/**`, `src/gateways/channels/<canal>/**`, catálogos/manifests de dados).
   - Teto atual vira número-máximo versionado em `config/agnostic-ratchet.json` (ex.: `{"gemini": 26, "telegram": 83}`). **Falha o CI se a contagem subir.** Desce a cada PR.
   - Proibir novas env de comportamento em `env.ts` sem entrada correspondente na config store.
   - **Natureza pública da regra (importante para o lançamento open-source):** o ratchet é um *lint de arquitetura* de CI (mesma família do `scripts/ddd-boundary-check.mjs` que já existe), não um "teste" contando dívida histórica. Formulação genérica: o vocabulário de vendors proibidos no core é **derivado dos manifests de plugin registrados** (a regra nomeia diretórios, não marcas), e a mensagem de falha é escrita como declaração de intenção de design: *"Core is provider-agnostic → vendor-specific literals belong in `src/providers/plugins/<id>` or `src/gateways/channels/<id>`. Register via the SDK instead."* Os tetos de transição (26/83) vivem no branch de migração; **o repositório público lança apenas a regra final zerada** (proibição absoluta fora dos adaptadores) → e se o lançamento público nascer de um histórico limpo (squash/primeiro-commit), o número intermediário nunca é visto por ninguém.
3. Anexar ao CI: `npx tsc --noEmit`, `scripts/ddd-boundary-check.mjs`, lint, e suíte Jest (já configurada).
4. Proteger o branch (`main` + branch de refactor) com política de merge.

**Critério de aceite:** `git status` limpo · ratchet rodando em CI com teto atual · pipeline verde de referência gravada.
**Risco:** baixo. **Sem esta fase, as outras não podem começar.**

---

## 2. Fase 1 → Config honesta: segredo → comportamento → catálogo

**Objetivo:** `.env` de 244 →  ~30 linhas; comportamento legível versionado; zero campos tipados por vendor.

**Ações:**
1. **Dividir o inventário de `env.ts` (101 vars):**
   - Segredos/crendenciais →  `.env` (permanece).
   - Comportamento (vozes, modelos default, idiomas, flags de canal, perfis) →  **`zavorth.yml`** (o arquivo já existe e está ocioso para isso → usar suas seções `policy`/novas `agent`, `providers`, `channels`).
   - IDs de modelo →  **NÒO são config**: viram descoberta de catálogo (Fase 3). Variáveis `*_MODEL` por vendor entram em deprecação (lidas ainda, com aviso `deprecated env var; use catalog/config store`, removidas na Fase 3+).
2. Reescrever `src/config/sections/providerConfig.ts`: trocar campos por-vendor (`geminiApiKey`, `geminiApiKeys[]`, `geminiApiBaseUrl`...) por mapa genérico `providers: Record<string, ProviderSettings>` validado por schema (zod → já é o padrão do repo para boundary validation), onde `ProviderSettings = { apiKey?: SecretRef, keyPool?: SecretRef[], baseUrl?, extra? }` conforme declarado pelo manifest do plugin (`env_vars` como no Hermes).
3. Pool genérico de chaves: `keyPool` lidos do manifest do provider (ex.: o plugin gemini declara `GEMINI_API_KEY(_2..7)`) →  **a rotação deixa de existir no harness compartilhado** (`LiveUserProviderHarness.ts:143-154` vira consumer genérico). Implementação da rotação: **reusar `src/providers/transports/RotatingKeyClient.ts`, que já existe e hoje é contornado por esse código**.
4. Enxugar `.env.example` para: chaves de API + `ZAVORTH_HOME`. Comportamento passa a documentar-se em `zavorth.yml.example` + `docs/config.md`.
5. Migrar `TELEGRAM_DEFAULT_CHAT_ID` →  conceito genérico de config store `channels.defaultTargets.<platform>` (e mesmo assim opcional e explícito; nada de "chat do dono" hardcoded em lugar nenhum).

**Critério de aceite:** `.env.example` →0→ ~40 linhas · nenhum tipo TS com nome de vendor (`GeminiConfig`, `LiveProviderFamily` sai de cena na Fase 2) · ratchet de env nova ativo · testes de config verdes.
**Risco:** médio → resolver compatibilidade com um shim de leitura temporária + aviso de deprecação (2 releases).

---

## 3. Fase 2 → Resolução determinística de provider (zero fallback silencioso)

**Objetivo:** o agente nunca escolhe vendor escondido do usuário. (Mecanismo herdado do plano externo, com escopo alargado.)

**Ações:**
1. **`[NEW] ProviderResolutionLadderService`** (único arquivo novo desta fase, justified): resolve strictly `CLI flag > process env > config store > agent profile`. Sem guessing por nome.
2. `ProviderResolutionError` acionável: `"Provider 'X' is configured but no credentials were found"` → **nunca** cair em vendor default silencioso.
3. Exterminar todos os `|| 'gemini'`:
   - `TelegramProviderController.ts:53` →  **deletar a escolha de provider do canal** (ver Fase 4 → canal pergunta ao core, core resolve na escada).
   - `AgentRunCostEffortRouting.ts:115` →  resolver via escada; sem credencial →  erro.
   - `UniversalPlanner.ts:19-20`, `ZavorthCliCommandHelpers.ts:828`, `LlmRolesCli.ts:51`, `ZavorthCliNativeRenderers.status.ts:328`, `ProviderAutoDetector.ts:15` →  ler `LLMRouterService`/catalog, não campos gemini do config.
   - `ProviderControlPlaneService.ts:416` + `:123/:141` →  substituir listas fixas por `catalogRegistry.getAll()` dinâmico (adotado do plano externo →S&, verificado: a lista existe na linha 416).
4. **Fechar a união:** `modelsConfig.ts:8` `LiveProviderFamily` →  `string` canônico validado contra o catálogo em runtime (boundary validation), ou remover em favor de `ProviderManifest.familyId` (dado, não tipo).
5. Parsers específicos do harness (`extractGeminiText/FunctionCall`, `extractAnthropicText`, `extractOpenAiText`) →  mover para dentro dos **plugins/manifests dos providers** (cada plugin declara como extrair texto/tool-call da sua resposta; o core chama a capacidade declarada, via adapter). Onde o protocolo já for normalizado pelo `NormalizedModelResponseMapper`, remover o parser duplicado.
6. `CredentialBrokerServer.ts:290` (`providerId === 'gemini'`) e `productizationPacks.ts:300/363` →  triagem: mover branch para capability declarada.

**Critério de aceite:** contagem ratchet `gemini` no core = 0 · nenhuma requisição de LLM bem-sucedente usa provider que o usuário não escolheu/configurou · suíte de resolução com testes de contrato de comportamento (não change-detectors, padrão Hermes).
**Risco:** médio → tocar roteamento de custo/esforço; validar com testes E2E apontando para mock local de OpenAI-compat (sem segredos reais).

---

## 4. Fase 3 → Provider Engine Universal: as Três Portas

**Objetivo:** QUALQUER API de IA → existente, privada ou futura → entra no Zavorth sem edição de core. Cada porta aumenta o poder; na última, o próprio Zavorth escreve o adaptador. Nada de mini-linguagem de strings no core (família da fragilidade-regex); o poder vem de código tipado carregado em runtime + agente autor.

**Reality check (verificado):** Porta 1 já existe ~80% (`registerCustomProvider` em `src/providers/ProviderFactory.ts:140`, hoje usada pelo tool do agente `src/tools/ConfigureLlmProfileTool.ts:313/371`); o mecanismo de plugin em disco já funciona para tools (`plugins/` raiz + `PluginRuntimeContract`); a matéria-prima das Portas 2→3 está no repo (`ProviderPluginSeam`, `TransportAdapter`, `transform/`, `transports/`, `RotatingKeyClient`, `ZavorthProviderLiveValidationService`). Falta o contrato publicado e o diretório de providers em disco.

### Porta 1 → Dados (URL + chave): qualquer endpoint OpenAI-compatible
1. **Estender (não recriar!) o discovery existente:** `OpenAiCompatibleModelDiscoveryAdapter.ts` + `FetchCatalog.ts` ganham cache TTL, refresh em startup e normalização em `ModelProfile` do `LLMRouterService` via `importFromDynamicCatalog()` (método já existe, linha 263). Nenhum `ModelDiscoveryService` novo.
2. Provider custom entra por `ProviderFactory.registerCustomProvider()` + CLI `zavorth provider add <id> --base-url --key-ref` gravando na **config store** (não env). Handshake: probe de catálogo →  respondeu, provider elegível; não respondeu, "registered, unverified".
3. Protocolo **`stdio`** no `ZavorthUniversalDynamicAdapter` (enum fechado da linha 17 vira string-key validada + presets): agentes/modelos CLI locais (llama.cpp etc.) → adotado do plano externo →S& (alinhado ao `external_process` do Hermes).

### Porta 2 → Plugin de provider tipado, carregado do disco: QUALQUER API não-compatível
4. Publicar o **Provider Plugin SDK** → formalização do que já existe, não conceito novo: `ProviderPlugin = { manifest (auth/env_vars/capabilities), transporte (TransportAdapter) OU hooks buildRequest/normalizeResponse, probeCatalog? }`, derivado de `ProviderPluginManifest.ts` + `ProviderPluginSeam.ts` + `transports/` + `transform/` + `NormalizedModelResponseMapper`.
5. `PluginLoader.ts` (hoje um Set em memória sobre plugins compilados no repo) ganha **diretório em disco**: `ZAVORTH_HOME/plugins/providers/<id>/` (`manifest.json` + módulo) → **o mesmo padrão que `plugins/` raiz já usa para tools**. API privada/exótica entra por ali: zero recompile, zero core edit. →0 exatamente o modelo Hermes (`~/.hermes/plugins/model-providers/` + hook `create_client()` out-of-tree).
6. Os 35 plugins built-in migram para o formato do SDK (dogfooding: se o SDK não descrever o que o core já tem, o SDK está errado).

### Porta 3 → Inteligência: o agente autoriza o próprio adaptador
7. **Contract harness universal** → a única suíte que todo provider (built-in, plugin-disco ou gerado) precisa passar: auth handshake, probe de catálogo, texto síncrono, streaming, tool-call round-trip, mapeamento de erro, timeout/cancel, SSRF guard. Construído sobre `ZavorthProviderLiveValidationService` (metade da máquina já escrita).
8. `zavorth provider author <id>`: usuário fornece endpoint + doc/exemplos; o Zavorth (é um agente, lembra?) gera um plugin tipado em `plugins/providers/<id>/` a partir de template, **roda o harness contra o endpoint real** e só registra no verde; no vermelho, reporta erro acionável e itera. Este é o salto "agnóstico, dinâmico e inteligente" → o Hermes não faz; aqui sai de graça das Portas 1→2.

### Mantido (de todas as versões deste plano)
9. Wrappers obrigatórios: `ProviderSecurityEgressGuard` + `EmulatedToolCallingProviderDecorator`.
10. Vision/TTS/transcrição por **capability do catálogo**, removendo unions fechadas (`AudioHandler.ts:24`).
11. Sugar futuro: quando um caso real pedir "só muda o nome dos campos", o config declarativo vira **input do gerador da Fase 8** que produz um plugin da Porta 2 → validado pelo mesmo harness. Nunca interpretado como mini-DSL vivo no core.

**Critério de aceite:** (a) OpenAI-compat de terceiros entra só com URL+chave e roteia por tier sem editar core; (b) mock de protocolo privado entra como plugin de disco verde no harness sem editar core; (c) fluxo `author` completo criado pelo agente do zero; (d) ratchet `gemini` fora de `src/providers/**` = 0.
**Risco:** médio → executar Portas 1→ 2→ 3 em ordem; harness é o gate de cada passo.

---

## 5. Fase 4 → Espinha única omnichannel (fim do favorecimento e do bypass)

**Objetivo:** um caminho só da mensagem ao mundo; todos os canais como pares no registry que JÁ EXISTE.

**Ações:**
1. **Evoluir `ChannelGatewayRegistry` com o `SurfacePlatformDescriptor`** (ideia correta do plano externo, endereço corrigido): `label`, `isPublicSurface`, `maxMessageLength`, `supportsMedia`, `supportsInteractiveApprovals`, `adapterFactory`, `probeReadiness(env)`. Cada adaptador em `src/gateways/channels/<x>/` declara o seu.
2. **Purgas cirúrgicas verificadas (do plano externo, adotadas →S&):**
   - `ConversationalAgent.ts:627` regex →  `descriptor.isPublicSurface`.
   - `ConversationalAgent.ts:1298` `|| 'telegram'` →  default `'cli'`.
   - `CanonicalPublicApiService.ts:257` `telegramPrivileged` →  `isPrivilegedSurface` (genérico).
   - `ZavorthDoctorCheckRegistry.ts:340` `checkTelegram()` →  loop sobre `registry.getAll()` usando `probeReadiness` do próprio adaptador.
3. **Matar o bypass do CLI:** `ZavorthCliChannelCommunicationSupport.ts` deixa de fazer `fetch` cru e passa a chamar `CentralChannelRuntimeService`. A implementação crua de telegram no CLI é deletada (a real vive só em `src/gateways/channels/telegram/`).
4. **Deletar o barrel estático:** `src/gateways/channels/index.ts` (10 exports hardcoded) →  auto-registro: cada pasta de canal registra-se via manifest carregado pelo bootstrap; adicionar canal = criar pasta + (opcional) plugin. Alinhado a `PlatformRegistry.register_deferred` (Hermes) e `channels/plugins` (OpenClaw).
5. **Triagem da cauda (83 arquivos telegram / regra dos 26 gemini):** classificar cada ocorrência em: (a) literal de UI pertencente ao adaptador do canal →  mover para a pasta do canal; (b) default de surface →  resolver via registry; (c) import de tipo específico em core →  inverter dependência (core só conhece contratos de `src/contracts/channel/`). Ratchet garante progresso contínuo.
6. Canal nenhum decide provider/modelo (fronteira): controllers de telegram (ex.: `TelegramProviderController`) viram renderizadores de intenção que delegam ao core.

**Critério de aceite:** enviar "oi" do CLI e do Telegram percorre o MESMO caminho (`CentralChannelRuntime` →  registry →  adaptador) · nenhum arquivo fora de `src/gateways/channels/**` contém `'telegram'` com semântica de comportamento · `doctor` cobre canais registrados dinamicamente.
**Risco:** médio-alto (superfície grande) → executar por fatias, uma classe de arquivo por commit, testes de contrato por fatia.

---

## 6. Fase 5 → Honestidade de transporte (fim dos canais-fachada)

**Objetivo:** mensagem "enviada" = mensagem entregue; ou o sistema declara explicitamente que não envia. Nunca mais OK silencioso para pasta.

**Ações (decisão por canal: whatsapp, slack, signal, email, imessage, teams, instagram):**
1. Auditar o caminho real de cada um: adapter tem transporte HTTP verdadeiro (ex.: Slack Web API, Email SMTP)? Hoje: nenhum. Implementar transporte real **opt-in** (crendencial presente →  real; ausente →  indisponível com erro claro).
2. Onde um transporte real é inviável agora (WhatsApp Business API paga, iMessage mac-bridge): o modo outbox-existe-mas-não-tem-consumidor deve **falhar visível**: `probeReadiness` reporta `DEGRADED: file-outbox only, no live bridge consumer` e o envio retorna `delivery.pending(bridge-missing)`, com telemetria honesta → nada de status "sent".
3. **Padrão para toda entrega futura (Hermes-style):** `delivery_ledger` → registro canônico `queued →  sent/failed/pending` por mensagem, lido pelo doctor e pela superfície. O outbox vira um transport plugin opcional, não o default silencioso.
4. Prover `zavorth channels status` mostrando por canal: configurado? tem transporte real? última entrega confirmada?

**Critério de aceite:** nenhum canal retorna sucesso sem prova de entrega real OU estado explícito de pendência · contrato de `ChannelMessageContract` documenta os 3 estados.
**Risco:** baixo conceitual, médio de volume (7 canais).

---

## 7. Fase 6 → Verdade na produção: extrair teatro de demo

**Objetivo:** `src/` contém só o que é produto. Demo/evidência viram ferramenta fora da linha de produção.

**Ações:**
1. Mover os 51+ serviços/scorecards/contracts de demo (`DemoFlowService`, `DemoModeService`, `PublicDemoContractService`, `ProductEvidenceScorecard*`, `ZavorthDaily*ScenarioTest*`, `ZavorthHumanReachService`, `LiveReadinessCertificationContract`, `SalesPackChannelIoContract`...) para `devtools/` (workspace própria, importável só por scripts/CLI de QA, proibida por ddd-boundary-check de importar de `src/`).
2. `agent-smartness/LiveUserProviderHarness.ts` (1.445 linhas, `ZAVORTH_LIVE_OK`): reescrever como **prova de vida enxuta** do doctor (probe por capability via provider plugin, sem token mágico) ou mover a devtools → decidir por uso real.
3. `SelfHealingSwarmLoop.ts:73-76`: ou executa o patch de verdade, ou remove a simulação (código que finge consertar é anti-pattern de honestidade + dead code).
4. Reduzir superfície de `src/services` (1.789 arquivos): relatório de arquivos sem importador (graph de dependências via `madge`/`dependency-cruiser`) →  deletar órfãos (regra clean-code: zero dead code; preservar features = conferir git history antes, nunca apagar feature viva).
5. Raiz: mover `TODO.md`, `WORKFLOWS.md`, `MULTI-MODAL.md`, `ORIGINAL_REQUEST.md`, `PROJECT.md`, `TEST_READY.md` etc. para `docs/` (os já versionados: 15 .md na raiz); persona-templates ficam como `.example` (já correto no gitignore).
6. **Sweep de nomes (aplicar a lei §11.1-9):** aproveitar o raio-x de imports deste passo para renomear o que ficou críptico na era antiga → os `Zavorth*Service` de marketing dentro de código de produto, `*Part1/*Part2` cortados em pedaços arbitrários, `P0` de sprint vencido, `-new/legacy/v2` de camadas de tinta. Cada família renomeada em commit próprio, docs/referências atualizadas junto.

**Critério de aceite:** `src/services` sem nenhum serviço de "evidence/scorecard/demo" · boundary-check bloqueia `devtools → ` produção e `produção → ` devtools · zero código que retorna resultado simulado sem marcação explícita.
**Risco:** médio (deps ocultas) → cortar por grafo, não por nome.

---

## 8. Fase 7 → Idioma agnóstico e i18n de verdade

**Objetivo:** Zavorth serve qualquer usuário em qualquer idioma; PT-BR some do código.

**REUSE → a máquina canônica é `src/services/localization/` (a pilha grande, verificada), NÒO criar nada novo:**
- `src/services/localization/localeContracts.ts`: `SUPPORTED_LOCALES` (30+ idiomas, com `RTL_LOCALES` para hebraico/árabe);
- `src/services/localization/ZavorthLocalizationService.ts`: lookup/normalização de locale + listing com RTL;
- `src/services/localization/ZavorthOnDemandTranslationService.ts` + `ZavorthLlmTranslationBridge.ts`: **tradução sob demanda via IA que persiste o resultado no disco (permanente)** → o provedor entra parametrizado via `ZavorthLlmRuntimeService` (caminho agnóstico; o default interno dele é auditorado na Fase 2);
- `src/services/localization/catalogs/`: 17 idiomas prontos embutidos + sub-catálogos (`gateway/`, `legacy/`); lacunas são preenchidas pelo mecanismo on-demand acima;
- `src/services/localization/ZavorthUserLocalePreferenceService.ts`: preferência por usuário; exposta em `LocaleCli`/`LocaleTranslationTool`.
- Da pilha `src/i18n/` (menor) **aproveita-se apenas a peça boa**: `localeDetector.ts` (cadeia `ZAVORTH_LANG > LC_ALL/LANG... > fallback` + normalização `LOCALE_MAP`) e `interpolation.ts`/`caseInsensitiveReplace.ts`.
- →a→️ Constatado na auditoria: existem **duas pilhas de i18n** (`src/i18n/` e `src/services/localization/`) → a Fase 7 começa com a **unificação em uma fachada única** (mesma lei "estenda, não duplique", agora dentro do próprio i18n).
A Fase 7 **liga e unifica o que existe**; não cria segunda camada.

**Ações:**
1. Remover defaults BR do schema: `env.ts:140` (`pt-BR-AntonioNeural` →  null/"usa o default do provider"), `NewsRssAdapter.ts:40` (feed do usuário/config), `mobileSupervisionRoutes.ts:56` (`lang` vem da locale detectada), `ProductEvidenceScorecardContract.ts:3` (campo obrigatório `'pt-BR'` →  `Record<locale,string>` aberto), `channel-fabric/index.ts:148`, `TelegramHubController.ts:262` (Primeiro-run: pergunta em vez de assumir português), `productizationPacks.ts:335`.
2. `AgentRunLlmRequestBuilder.ts:649-655`: **apagar** o conjunto fechado {spanish, english, portuguese} e a injeção "Answer in Portuguese". Responder no idioma do usuário é comportamento natural do modelo (com o system prompt genérico de que já existe na linha 129, que é correta: "não deixe rótulos/UI/memory em PT sobrescreverem o idioma do usuário").
3. Locale da máquina: **usar a cadeia que já existe** (`ZAVORTH_LANG > localeDetector > fallback EN`) em toda superfície que hoje a ignora; dashboard/web acrescenta `navigator.language` do browser como fonte a mais (o detector já aceita fontes múltiplas via `LocaleSource`). Dicionários específicos de superfície migram para o diretório do adaptador correspondente (`src/gateways/channels/<x>/locales/`); o `src/i18n/` do core mantém **só o serviço** → wrappers com nome de canal no i18n compartilhado (ex.: `src/i18n/telegram.ts`) movem-se para o adapter do canal (lei de nomes/camadas §11.1-9).
4. Strings PT restantes fora de `i18n/`: varrer e sanear (a máquina já existe → commits 0bfe61e19/db9765d4f; este plano só fecha o resto).
5. **Unificar as duas pilhas de i18n numa fachada única:** escolher o serviço canônico pelo grafo de importadores (quem tem mais consumidores reais sobrevive como fachada pública → provavelmente `ZavorthI18nService.t()/setLocale()/getLocale()`, que já é wrapper) e fazer `src/services/localization/*` (catálogos 30+, RTL, tradução on-demand persistente, preferência por usuário) ser o **motor por trás** dela, não um sistema paralelo. `src/cli/locales/` e `src/services/plugins/locales/` viram domínios de catálogo do mesmo carregador. Pilha duplicada morre aqui (lei-mestre §0).

**Critério de aceite:** `git grep "pt-BR" src/ -- ':(exclude)i18n'` = 0 · detector de idioma não-existente (modelo faz isso) · onboarding funcional em EN sem tocar config · **uma única fachada pública de tradução** (`grep` por `ZavorthI18nService|ZavorthLocalizationService` mostra consumidores só da fachada, nunca dos dois em paralelo no mesmo caminho) · idioma fora dos 17 catálogos resolve via tradução on-demand e some de "missing" na segunda chamada (permanência verificada em teste E2E).
**Risco:** baixo.

---

## 9. Fase 8 (ATIVA → decisão do mantenedor, 2026-09-15) → Entrevista de Diagnóstico de Provider, com o gerador config→ plugin como galho

**Objetivo:** integrar QUALQUER API → padrão, exótica ou mal documentada → resolvendo junto com o usuário, a partir de QUALQUER superfície (Telegram, dashboard, desktop, chat, CLI), sem travar em "erro desconhecido" e sem jamais adivinhar em silêncio. A formulinha declarativa (`DeclarativeWireSchema`) vive aqui como galho da entrevista compilado em plugin → nunca como mini-interpretador vivo no core.

### Arquitetura

1. **Sondas →  observação tipada (o "enfermeiro").** Passos mecânicos de sondagem (alcança? autentica? lista modelos? envelope padrão?) emitem um `ProbeObservation` de enum fechado (`unreachable · authRejected · forbidden · noModelListing · unexpectedEnvelope · nonJson · tlsFailure · okCompatible`). A classificação usa **qual teste falhou** → nunca o texto da mensagem de erro (anti-regex por construção).
2. **Entrevista: cada observação tem uma pergunta com saídas concretas (o "consultório").** Ex. `noModelListing` →  "sua API não lista modelos: (1) informe o caminho alternativo · (2) cole a lista de modelos · (3) não sei →  testo chamada direta com um modelo que você digitar". O catálogo de perguntas vive em `.manifest.ts` (dados, nomes honestos) e o texto das perguntas passa pelo i18n unificado (Fase 7). Comportamento não conhece nome de API nenhuma.
3. **Respostas = patches tipados.** Cada resposta do usuário vira mudança validada (zod, zero `any`) em `providers.<id>` na config store; a escada de sondas roda de novo. Estado puro, sem I/O, testável tabela por tabela.
4. **O último galho de toda pergunta é o agente (o "médico").** Caso sem classificação →  o authoring da Porta 3 (`ProviderAuthoringService`) lê doc/exemplo, escreve o adaptador, explica o que fez. Não existe terminal "erro desconhecido".
5. **A formulinha (Fase 8 original) é um galho:** `unexpectedEnvelope` →  "só muda nomes de campo?" →  coleta config declarativo →  **compila um plugin tipado da Porta 2** com linha de procedência, validado pelo harness. O config nunca é interpretado em runtime; sai pela mesma porta do caminho normal e é editável pelo authoring depois.
6. **Formatura fixa:** provider registra somente com teste real de ida-e-volta aprovado no harness universal (Fase 3). O caminho pode ser criativo; a prova de saída é sempre a mesma.
7. **Sem superfície rainha:** a entrevista emite perguntas como `SurfaceResponse` pela espinha omnichannel (Fase 4) → Telegram com inline keyboard, Discord com action rows, dashboard/desktop com formulários, terminal com texto simples, studio-ink como skin opcional. Respostas entram pelo `CentralChannelRuntime` como qualquer mensagem. Passo que exigir capacidade ausente na superfície atual (ex.: navegador/OAuth) entrega **ponto de retomada** para continuar em outra. Nada é "resolúvel só pelo CLI".
8. **Retomável:** `zavorth providers doctor <id>` reentra a entrevista exatamente na observação onde quebrou (mesmo padrão de `probeReadiness().fixCommand` dos canais, 11 ocorrências verificadas). Diagnóstico auditável no ledger.
9. **Cresce como dado revisado, nunca como if escondido:** quando o médico resolve um caso inédito, propõe novo par observação→ pergunta ao catálogo (manifest data). **Exaustividade obrigatória:** adicionar `ProbeObservation` sem pergunta correspondente = erro de compilação (união discriminada + switch exaustivo) → é a âncora anti-esquecimento: a feature quebrando é pega pelo CI, não apodrece.
10. **Anti-canibalização:** o caminho feliz (probe responde OpenAI-compatível) registra sem jamais ver entrevista/formulinha. Entrevista e formulinha só são alcançáveis por ramo de falha ou flag explícita (`--diff-form`). O usuário estilo Hermes/opencode nunca "cai" na formulinha sem querer.

### Ações
1. [NEW] `ProbeObservation` + escada de sondas → **estende** o handshake do discovery/planner de transporte existente;
2. [NEW] `providerInterviewQuestions.manifest.ts` (dados) + `ProviderInterviewService` (máquina de estados pura);
3. [NEW] patches tipados zod →  config store `providers.<id>` (Fase 1);
4. Renderizadores: perguntas via `SurfaceResponse` nos adaptadores existentes por plataforma + estúdio ink opcional + ponto de retomada entre superfícies;
5. Gerador formulinha→ plugin (subárvore `unexpectedEnvelope`), saindo da Fase 8.0 original;
6. `providers doctor` com retomada da entrevista; gravação de diagnóstico no ledger;
7. Suite de testes por observação: mock server sem `/models`, com 401, com envelope estranho, com non-JSON → cada um percorre a entrevista até o registro verde no harness; teste negativo provando que o caminho feliz não vê entrevista.
8. **Padrão visual do terminal (exigência do mantenedor):** a entrevista no terminal NÒO inventa UI própria → ela renderiza pelo MESMO sistema visual/palette da CLI do Zavorth (tokens/paleta compartilhados, mesmo estilo dos renderizadores existentes: bonito e simples ao mesmo tempo). O estúdio ink e a entrevista consomem os mesmos temas; nenhum segundo vocabulário visual.

**Critério de aceite:** mock de API sem descoberta de modelos registra **só via entrevista iniciada num canal de chat** (não pela CLI) sem tocar em core; API OpenAI-compatível registra sem ver pergunta; formulinha gera plugin que passa no harness e aparece com procedência; `ProbeObservation` sem pergunta quebra o build; ratchet intocado; `providers doctor` retoma no ponto exato.
**Risco:** médio → máquina de estados nova; mitigado por serviço puro, renderizadores finos e tabela de testes por observação.

**Status pós-verificação (auditado 2026-09-15, commit de implementação `09fbcc0d6` → APROVADA):** exaustividade provada por teste negativo real (observação órfã →  `TS2741` no manifesto, `Record<Exclude<ProbeObservation,'okCompatible'>, ...>`); gates verdes (21/21 Fase 8, tsc 0 erros, DDD 0 violações, ratchet intocado sem novos literais); renderer consome `TerminalTheme`/`ZavorthCliVisualTheme` (lei §9-8 cumprida); plugin gerado com linha de procedência; `/interview` e `/provider add` na espinha `SurfaceResponse` com `resumeToken`. **Débito único remanescente:** `i18nKey` é declarado no manifesto e obrigatório pela interface, mas ainda sem consumo via fachada da Fase 7 no caminho de render (as strings EN do manifesto funcionam como fallback → campo hoje dormente, fere parcialmente "texto das perguntas passa pelo i18n"). Cerrar: resolver `title/description/choices[].label` pela fachada de i18n com `fallback` = string do manifesto + um teste de entrevista num locale não-EN. Não terceirizar para código paralelo: é micro-fatia isolada, 1 commit.

---

## 10. Fase 9 → CLI de classe mundial: registry único, skins, terminal-como-canal, testes da própria CLI

**Objetivo:** absorver o que Hermes e OpenClaw têm de melhor na CLI → adaptando a cada peça ao estilo nativo do Zavorth (estenda, não duplique) → e ir além nos pontos onde nenhum dos dois tem solução. A CLI deixa de ser um `switch` gigante que renderiza texto e passa a ser a superfície de comando de um produto: descobrível, completável, tematizável, testada e agnóstica por construção.

**REUSE — o kit já existe no repo, a fase LIGA as peças (não importa stack nova):**
- Funil único `render(args, title, lines, payload)` com `--json` em todo namespace (`src/cli/ZavorthCliSharedHelpers.ts:226`) → já é melhor que os irmãos no contrato máquina; falta derivar metadados dele;
- `TerminalPanel` (boxen tipado por severidade), `TerminalTheme`, `ZavorthCliVisualTheme` (verde da marca `#00e88f` idêntico ao desktop/web) → sistema visual central já existe e é decorativo hoje; passa a ser consumido;
- Dependências já instaladas e subusadas na CLI: `@clack/prompts`, `ora`, `boxen`, `marked-terminal`, `ink`;
- Espinha `SurfaceResponse` + `ChannelGatewayRegistry` (Fase 4) → o terminal entra como **mais um canal**, sem REPL paralelo;
- `CentralChannelRuntimeService` + ledger (Fase 5) + sessões → dão continuidade entre superfícies de graça.

**Fontes de inspiração declaradas (código-livro, não código-cópia):** OpenClaw `src/cli/program/command-registry-core.ts` (registro lazy por comando) + `src/cli/channels-cli.ts:40-45` (flags com descrição como dados) + `src/tui/AGENTS.md` (lane PTY com backend fake, sem snapshot de ANSI) + `acp-cli.option-collisions.test.ts`; Hermes `cli.py:3175` (`_SLASH_DISPATCH` table→ handler), `hermes_cli/subcommands/completion.py`, `hermes_cli/skin_engine.py:12-27` (light/dark, spinner, branding, tool-emojis), `cli.py:4410` (quiet), `banner.py:14-16` (lazy-import de startup medido).

### Camada 1 → Fundação: `CommandDescriptor` + registry lazy (destrava 2→4)
1. Novo tipo `CommandDescriptor { id, aliases, summary, flags: [{ name, description, valueType, required }], jsonCapable, load: () => Promise<Handler> }`; dispatcher vira **tabela dict→ handler** (lei anti-ladder do plano) com `await import()` por família de comando. Meta: boot da CLI sem carregar nada que o comando atual não usa (o Hermes economiza ~50ms só lazy-importando rich; aqui a escala são centenas de arquivos).
2. Split obrigatório dos god-files do dispatcher (`ZavorthCliLiveNamespaces.ts` 1.327 linhas/57 cases; `ZavorthCliPluginsNamespace.ts` 1.789; `ZavorthCliRegistrySkills.ts` 1.296; `ZavorthSetupStudioCommand.ts` 1.291) em irmãos por tópico com nomes que explicam (lei §11.1) → cada namespace migra em **um commit próprio com seu teste verde** antes do próximo.
3. `zavorth completion bash|zsh|fish` **derivado dos descriptors** (no Hermes é arquivo manual; aqui nasce do catálogo → custo zero de manter).
4. Help unificado derivado do registry (substitui `ZavorthCliHelpContentPart1/Part2`, que também violam a lei de nomes): `zavorth help <ns>` e `--help` por comando com descrição flag-a-flag.
5. `zavorth commands --json` → o catálogo completo como máquina-de-ler (nenhum dos irmãos tem): schema vivo de todos os comandos/flags/tipos para consumo por agentes e por documentação gerada.

### Camada 2 → Visual e superfície
6. **Skin engine**: `ZAVORTH_HOME/skins/*.json` no formato do motor do Hermes (`colors` + `lightColors`/`darkColors` pareados, `spinner`, `branding`, `toolPrefix`/`toolEmojis`, `bannerArt`), resolvido pelo `TerminalTheme` em um único ponto; `zavorth skin list|use`; **default intocável = marca atual** (pixel-igual ao desktop/web); sem fork de código por tema → tema é dado.
7. **Terminal como canal** → `zavorth chat` registra um adapter de superfície no `ChannelGatewayRegistry` consumindo `SurfaceResponse` do mesmo modo que Telegram/Discord: streaming progressivo via `TerminalSpinner`/preview parcial, aprovações como `[1][2]`, cards renderizados por painel; **proibido** loop de chat paralelo ao gateway (o erro estrutural que ambos os irmãos carregam).
8. Polimentos de REPL (todos com dependência já instalada): spinner com cauda do token em geração, resumo de turno na status line, `--quiet`/`ZAVORTH_QUIET` global para scripts (banner/spinner calados, JSON intacto), QR de pareamento preservado.

### Camada 3 → A CLI testando a si mesma (padrão OpenClaw, inexistente nos outros dois)
9. **Lane PTY de testes**: harness com backend fake executando o loop real da CLI (sem TTY humano, asserts em texto visível estável, **nunca snapshot de ANSI cru**); `zavorth chat` e a entrevista da Fase 8 rodam nessa lane.
10. **Teste de colisão de flags** automático pelo registry: nenhuma flag duplicada/ambígua por namespace (o caso que o OpenClaw cobre com arquivo dedicado; aqui a arquitetura torna impossível por construção + teste que prova).
11. Contrato não-interativo honesto: detecção de `--no-tty` força `--json`; perguntas de entrevista nunca travam em pipe → degradam para lista de opções serializada (e o ponto de retomada multi-superfície da Fase 8 continua válido).

### Camada 4 → Diferenciais que nenhum dos dois tem
12. `zavorth attach <sessão>` → continuidade omnichannel: conversa começada no terminal continua no Telegram/dashboard com o mesmo histórico, aprovações pendentes e ledger; implementação é expor `CentralChannelRuntime` + sessões existentes, não construir nada novo. **Terminal→ chat→ CLI é o mesmo produto.**
13. Dogfood de integração: a **Entrevista da Fase 8** (§9) torna-se a primeira cliente das Camadas 1→3 → pergunta via `@clack`, estilo via skin, entrega via `SurfaceResponse`, descoberta via `CommandDescriptor` de `provider add`. Se a Fase 9 funciona, a Fase 8 brilha; se a Fase 8 quebrar, a lane PTY (ação 9) pega.

**O que NÒO copiar (deliberado):** os 888 arquivos de CLI do OpenClaw (superfície > consistência → manter as ~275 unidades do Zavorth coesas), REPL/TUI paralelos ao gateway (Hermes/OpenClaw), cosméticos hardcoded em código (viram dado de skin, se desejados).

**Ordem de execução:** F9.1 registry+descriptors (split por namespace, um commit + suíte por fatia) →  F9.2 completion + help derivado + `commands --json` →  F9.3 skins no `TerminalTheme` →  F9.4 `zavorth chat` como canal + polimentos REPL →  F9.5 lane PTY + colisão de flags + no-tty →  F9.6 `attach`. Cada fatia: `runtime:check` + suítes CLI afetadas + `verify:fast` (ratchet não pode subir; nomes novos sem vendor, sem `Part/legacy/-new`).

**Critério de aceite:** dispatcher sem switch-de-57 e nenhum god-file de CLI acima de ~600 linhas (ou exceção documentada no commit); `completion` funcional em bash+zsh; `zavorth commands --json` cobre 100% dos namespaces do registry; skin custom aplicado sem tocar código e default idêntico ao visual atual; `zavorth chat` provado na lane PTY usando as MESMAS projeções `SurfaceResponse` de um canal real; flags colidindo não passam do CI; `--no-tty` →  JSON garantido; `attach` com sessão multimodal no E2E; árvore de CLI 100% i18n-capable (strings via fachada da Fase 7, zero PT-BR solto → lei da casa).
**Risco:** alto por superfície (o dispatcher toca tudo) → mitigado por: um namespace por commit com gate próprio, registry novo atrás de flag de feature até 100% migrado, lane PTY cobrindo chat/entrevista, e a regra "zero feature removida" (nenhum comando pode desaparecer na migração: `commands --json` antes/depois comparados como teste).

## 11. Fase 10 — Domínio dos Canais e Robustez Operacional Multiplataforma: Dynamic Affordances Prompt Hints, Hot-Reload, Conectores como Plugins e Catracas do Hermes

**Objetivo:** Consolidar a liderança incontestável do Zavorth frente a Hermes e OpenClaw no ecossistema de canais e mensageria em todas as 6 dimensões (Agnóstico, Dinâmico, Inteligente, Escalável, Simples e Unificado). Sem reinventar a roda e sem duplicações (lei-mestre §0), a fase conecta o motor de 19 affordances e o SQLite Evidence Store ao System Prompt dinâmico, abre a Door 2 para canais externos via plugins isolados, e blinda o repositório com as duas catracas mecânicas de integridade e portabilidade inspiradas no Hermes (`check-public-surface` e `check-platform-footguns`), integradas de forma permanente ao `npm run verify:fast`.

**REUSE — o kit já existe no repo, a fase CONECTA as peças (lei-mestre §0):**
- Catálogo formal de **19 affordances** e limites de API em `src/contracts/surface/SurfaceAffordanceContract.ts` (`inline_buttons`, `button_rows`, `select_menu`, `reactions`, `modal_form`, `voice_reply`, `maxTextLength`, `maxActionsPerRow`, `callbackBytes`);
- Banco SQLite de evidências em `src/channels/capabilities/ChannelCapabilityEvidenceStore.ts` com regra matemática de precedência rigorosa: observed > probed > declared, recibo de degradação (`ChannelCapabilityDegradationReceipt`), drift de capacidade e TTL de cache negativo;
- Portão de capacidade de superfície (`SurfaceCapabilityGate.ts`) calculando modos adaptativos de renderização (`interactive-cards`, `numbered-text`);
- Motor de prompt dinâmico (`DynamicSystemPromptService.ts`) gerenciando tiers (`minimal`, `standard`, `full`) e injeções de superfícies;
- Registro central de canais (`ChannelGatewayRegistry.ts`) com `registerPlatformDescriptor` e `probeReadiness()`;
- Carregador de plugins (`PluginLoader.ts` → Door 2) existente para provedores, estendido para suportar plugins do tipo `"channel"`;
- Espinha dorsal única (`CentralChannelRuntimeService.ts`) e ledger de auditoria SHA-256 (`ChannelDeliveryLedgerService`), proibindo terminantemente simulações falsas de envio (*fake deliveries*);
- Registro de atores e identidades (`ActorRegistry`) para orquestração de aprovações cross-surface.

**Fontes de inspiração declaradas (código-livro, não código-cópia):**
- Hermes: `agent/prompt_builder.py:597-644` (onde o Hermes depende de um dicionário estático `PLATFORM_HINTS` fixo e cego em Python → o Zavorth supera gerando hints vivos dinamicamente a partir do SQLite Evidence Store em tempo de execução);
- Hermes: `scripts/ci/check_public_surface.py` (inspeção de AST do Python contra `git diff` da branch base, impedindo perda acidental de métodos públicos e erosão de testes);
- Hermes: `scripts/check-windows-footguns.py` (815 linhas de análise estática de AST caçando quebras silenciosas entre Linux e Windows);
- OpenClaw: `channel-catalog.json` e hot-reload dinâmico (onde o Zavorth supera sem o monorepo inchado de 150 pacotes, usando a Door 2 de plugins externos).

### Camada 1 → Inteligência Viva: O Fio Conector (Dynamic Evidence-Backed Prompt Hints & Semantic Chunking)
1. **Conexão Gate →  Evidence Store →  Prompt**:
   - Conectar a saída do `SurfaceCapabilityGate.ts` diretamente à entrada do `DynamicSystemPromptService.ts`.
   - O LLM recebe dinamicamente um bloco `SURFACE_CAPABILITIES` no system prompt, refletindo a saúde e as capacidades ativas e auditadas daquele canal/chat específico em tempo real:
     - Se o canal aceita botões inline e o SQLite comprova entregas com sucesso (`observed`), a IA é orientada a estruturar ações e formulários interativos.
     - Se uma affordance falhar em produção (gerando `ChannelCapabilityDegradationReceipt` e cache negativo no SQLite), o hint do próximo turno instrui a IA a fazer degradação graciosa para opções de texto numeradas `[1][2]`, eliminando erros e telas congeladas para o usuário final.
     - O limite seguro `maxTextLength` do perfil é injetado diretamente, orientando o tamanho máximo de resposta e evitando truncamento forçado.
2. **Semantic Chunking & Format Adapter**:
   - Divisão de mensagens longas orientada por fronteiras semânticas: quebra por parágrafos lógicos e blocos de código markdown completos, nunca fatiamento cego por contagem de caracteres que corta blocos de código ou frases pela metade.
   - Conversor adaptativo de tabelas Markdown em listas hierárquicas estruturadas para superfícies sem suporte nativo a markdown tabular (ex.: WhatsApp, SMS).
3. **Redação Granular de PII e Segredos por Canal**:
   - Máscara automática de tokens, chaves de API e caminhos internos do sistema operacional (`[REDACTED_SECRET]`) antes de transmitir dados para canais de mensageria de terceiros, mantendo-os legíveis apenas em logs locais do operador.

### Camada 2 → Dinamicidade e Escalabilidade: Hot-Reload & Conectores como Plugins (Door 2)
4. **Hot-Reload no `ChannelGatewayRegistry`**:
   - Adicionar métodos `unregisterPlatformDescriptor(id)` e `reloadPlatformDescriptor(descriptor)` ao `ChannelGatewayRegistry.ts`.
   - Permitir ligar, desligar e recarregar conectores de canais em tempo real sem necessidade de reiniciar o processo do agente.
   - `probeReadiness()` ativo e não-bloqueante com cache de TTL curto: detecção proativa de perda de credenciais ou rede, transicionando suavemente o status entre `live` e `degraded` sem interrupção do gateway.
5. **Conectores como Plugins na Door 2 (`plugins/channels/<nome>/`)**:
   - Estender o `PluginLoader.ts` e `ProviderPluginManifest.ts` para reconhecer e carregar plugins do tipo `"channel"` a partir de `ZAVORTH_HOME/plugins/channels/<id>/` (ou `plugins/channels/<id>/`).
   - Cada conector externo (ex: Matrix, Slack Enterprise, Twilio SMS) é um módulo isolado contendo `manifest.json` e seu bundle compilado, registrando seu `SurfacePlatformDescriptor` no registry central.
   - Zero acoplamento ou bibliotecas de terceiros (`telegraf`, `discord.js`) poluindo o core do projeto.
6. **Fábrica Declarativa `defineChannel()`**:
   - Criar o helper declarativo `defineChannel()` com DX simplificada (menos de 40 linhas por conector):
     ```typescript
     export const myCustomChannel = defineChannel({
       id: 'my-service',
       send: async (target, content) => { /* envio real */ },
       probe: async () => ({ ready: true, status: 'pass', mode: 'live' })
     });
     ```
   - O `defineChannel()` herda automaticamente as 19 affordances padrão de `SurfaceProfiles.ts`, conecta o envio ao `ChannelDeliveryLedgerService` com verificação SHA-256 e liga o listener ao `SurfaceCapabilityGate`.

### Camada 3 → Unificação Cross-Surface & Identidade
7. **Mesh de Identidade & Ledger Canônico Cross-Surface**:
   - Integração profunda do `CentralChannelRuntimeService` com o `ActorRegistry`: uma solicitação de aprovação de alto risco iniciada no Telegram gera recibo canônico no ledger e fica pendente para confirmação tanto no Telegram quanto na CLI (`zavorth attach <session>`) ou no Dashboard Web.
   - Preservação da verdade de transporte: proibição estrita de stubs mentirosos ("enviado com sucesso" quando nada foi transmitido). Se não houver transporte real ativo, o status deve ser reportado honestamente como `degraded: outbox-only`.

### Camada 4 → As Duas Novas Catracas Mecânicas do Hermes (Blindagem no `verify:fast`)
8. **Catraca 1: Preservação de Superfície Pública & Contagem de Testes (`scripts/ci/check-public-surface.mjs`)**:
   - Usa a TypeScript Compiler API (`ts.createSourceFile`) para analisar a AST dos arquivos alterados em relação à branch base (`git diff origin/main`).
   - **Regra 1 (Contratos Públicos)**: Proíbe a remoção silenciosa de métodos, funções, classes e interfaces exportadas em `src/contracts/` e barrels `index.ts`. Símbolos descontinuados devem receber `@deprecated`.
   - **Regra 2 (Test Ratchet Anti-Erosão)**: Conta os blocos `test(` e `it(` em arquivos `*.test.ts`. Nenhum arquivo de teste alterado pode terminar com contagem de testes inferior à inicial. Aborta com `exit 1` caso testes tenham sido excluídos ou ignorados com `.skip`.
9. **Catraca 2: Invariantes de Plataforma e Windows/POSIX Footguns (`scripts/ci/check-platform-footguns.mjs`)**:
   - Varre estaticamente os arquivos TypeScript/JavaScript para garantir portabilidade universal sem atritos entre Windows (desenvolvimento) e Linux/Docker (produção/CI):
     - Bloqueia comandos de shell Unix em `child_process` (`cat`, `grep`, `export`, `which`, pipes de bash `|`). Exige APIs portáveis do Node.js (`fs`, `process.env`).
     - Bloqueia sinais de processo POSIX crus (`process.kill(pid, 'SIGKILL')`) sem tratamento para Windows.
     - Valida case-sensitivity exato dos caminhos em todos os `import` relativos, impedindo que diferenças de caixa passem no Windows mas quebrem no Linux.
     - Valida terminação de linha `LF` em scripts executáveis (`#!/usr/bin/env node`).
     - Permite escape documentado e auditável: `// platform-footgun: ok`.
10. **Integração no `npm run verify:fast`**:
    - O comando `verify:fast` consolida permanentemente todas as 5 catracas de integridade: `secret-guard` + `supply-chain-guard` + `ddd-boundary-check` + `agnostic-ratchet` + `check-public-surface` + `check-platform-footguns`.

### Ordem de Execução & Critérios de Aceite
- **Ordem de Execução:** F10.1 As 2 Catracas Mecânicas (`check-public-surface.mjs` e `check-platform-footguns.mjs`) adicionadas ao `verify:fast` →  F10.2 Fio Conector da Inteligência (`SurfaceCapabilityGate` →  `DynamicSystemPromptService`) com testes de injeção dinâmica baseada em evidência do SQLite →  F10.3 Semantic Chunking, conversor de tabelas e redação de PII por canal →  F10.4 Hot-Reload no `ChannelGatewayRegistry` + `probeReadiness()` reativo com TTL →  F10.5 Door 2 para Canais (`plugins/channels/`) via `PluginLoader` + `defineChannel()` →  F10.6 Continuidade de aprovações cross-surface (`ActorRegistry` + Ledger).
- **Critério de Aceite:** `npm run verify:fast` passa com todas as 5 catracas verdes; teste unitário e de integração prova que, se uma affordance degradar no SQLite, o system prompt do próximo turno muda dinamicamente recomendando fallback de texto; teste de carga dinâmica comprova hot-reload de conector sem reiniciar o processo do agente; plugin de canal externo carrega de `plugins/channels/` e envia mensagem registrada no ledger SHA-256; zero novos acoplamentos de vendor e zero quebras de portabilidade Windows/Linux.
- **Risco:** Baixo a Médio → todas as estruturas fundamentais já foram construídas nas Fases 4, 5 e 9; o esforço é de conexão de interfaces, carregamento de plugins e enriquecimento das catracas de CI.

---


## 12. Registro de decisões & regras de execução para agentes

### 12.1 Regras de execução (inalteráveis)
1. **Uma fase por vez; fase N+1 não começa com N aberta** (exceto 6→ 7, que são independentes).
2. Cada fatia = commit atômico verificável; **antes de mover/apagar qualquer arquivo, conferir `git status` + grafo de importadores** (regra agents: zero destruição às cegas).
3. Testes = **contratos de comportamento** (relações entre dados), nunca change-detectors de catálogo (regra Hermes: proibido `expect(catalog).toContain('gemini-2.5-flash')`).
4. E2E dos caminhos de resolução com **endpoint mock local** contra `ZAVORTH_HOME` temporário (padrão Hermes de validação real, não só mock unitário).
5. Ratchet de Fase 0 acompanha todas as fases → o número só cai.
6. Código resultante: inglês, tipagem estrita (zero `any`), erros tipados e acionáveis, sem `catch{}` silencioso.
7. Nenhum `.env` novo de comportamento; nenhum provider/channel/id de usuário novo hardcoded; nenhum fallback silencioso.
8. Preservar features: apagar só com prova de zero importador + justificativa no commit.
9. **Nomenclatura autoexplicativa (clean-code, lei transversal):** todo arquivo, classe, função, variável, tipo, chave de config e mensagem de commit deve comunicar pelo nome o que é e o que faz, de forma que `grep` pelo conceito encontre o arquivo sem precisar abrir nada.
   - Proibido: nomes crípticos ou de pessoa; `utils`/`helpers` genéricos como destino; sufixos de história acidental (`-new`, `Part1/Part2`, `P0`, `v2`, `Legacy`, `Final`, `Fix2`); prefixo de marketing redundante quando o pacote já diz o domínio; e **nome de vendor** (`GeminiXyz`, `TelegramAba`) fora da pasta do plugin/adapter daquele vendor.
   - Renomeação é commit próprio; mover/renomear símbolo exige atualizar docs e referências no mesmo commit (padrão Hermes).
   - Nomes de arquivos na Porta 2/3 (plugins de provider/canal) seguem `<provider-id>.plugin.ts` / `<canal>.adapter.ts` → o nome do arquivo é o registro do que ele conecta.

### 12.2 Decisões registradas
| Decisão | Razão |
|---|---|
| **Estender, não duplicar** (princípio-mestre do plano) | Regra Hermes "Extend, don't duplicate"; duas implementações do mesmo conceito foi a causa-raiz da D2/D3 |
| `SurfacePlatformRegistry` externo **rejeitado como arquivo novo**; vira evolução do `ChannelGatewayRegistry` | Evitar registry gêmeo (doença que estamos curando) |
| `ModelDiscoveryService` externo **rejeitado como arquivo novo**; discovery real já existe e será plugado ao `LLMRouterService` | Mesma razão, evidência in §0.1 |
| Env `LLM_BASE_URL` **rejeitada**; provider custom via config store + `zavorth provider add` | `.env` = só segredo (Hermes) |
| `DeclarativeWireSchema` **reconcebida** (não apagada): rejeitada como mini-interpretador vivo no core; **ativada** como gerador config→ plugin dentro da Entrevista de Diagnóstico (§9) | Dot-paths string são frágeis (família da regex, sem checagem de compilador); o alvo natural é o plugin tipado da Porta 2 validado pelo harness; Hermes rejeitou DSL de propósito |
| Entrevista de diagnóstico **precisa funcionar de qualquer superfície** (Telegram/dashboard/chat/CLI) | Agnosticismo é a lei-mestre: um problema só resolvível via CLI seria não-agnóstico; perguntas viajam pela espinha `SurfaceResponse` da Fase 4, com ponto de retomada entre superfícies |
| **Design de Três Portas** (dados →  plugin-disco →  autor pelo agente) para provider agnosticismo | Cobre QUALQUER API presente/futura/privada sem core edit; Porta 2 = modelo exato do Hermes out-of-tree; Porta 3 = evolução natural de um produto que é um agente de IA |
| Pool de chaves **reutiliza `RotatingKeyClient.ts` existente** | A rotação genérica já foi escrita; os `GEMINI_API_KEY_2..7` contornavam a própria infraestrutura do projeto |
| Harness de contrato universal como **único gate de registro** (built-in, disco ou gerado) | É a rede de segurança que nenhum DSL de strings consegue oferecer; metade da máquina (`ZavorthProviderLiveValidationService`) já existe |
| Protocolo `stdio` **adotado** | Real, barateia agentes locais; existe no Hermes como `external_process` |
| Escada de precedência + erro explícito **adotada do plano externo** | Superior ao "sem fallback" vago; mata D1 com mecanismo |
| Purge cirúrgico (627/1298/257/340) **adotado do plano externo** | Linhas verificadas como exatas |
| **Fase 9:** terminal entra como **canal `SurfaceResponse`**, não REPL paralelo | O erro estrutural que Hermes e OpenClaw carregam (CLI/TUI descolados do gateway); no Zavorth custa só registrar um adapter e ganha continuidade `attach` de graça |
| **Fase 9:** `CommandDescriptor` como fonte única de dispatch+help+completion+JSON | Um catálogo →  quatro recursos; elimina o switch-57 (viola a lei anti-ladder do próprio plano) e os `HelpContentPart1/2` (violam §11.1); completions nunca divergem do real |
| **Fase 9:** skins/temas = **dado em `ZAVORTH_HOME/skins`**, default = marca atual pixel-idêntica | Motor do Hermes absorvido como formato; nenhum fork de código por gosto; zero regressão visual para quem não pedir tema |
| **Fase 9:** nada de sprawl → inspiração declarada por arquivo (openclaw registry/PTY/collision; hermes dispatch/skins/completion), absorção **Zavorth-native** | Cópia de estrutura estranha reimportaria as dívidas dela; o plano só deve crescer onde os irmãos não têm solução |
| **Fase 10:** Dynamic Affordance Prompt Hints derivados do SQLite Evidence Store | Elimina o `PLATFORM_HINTS` estático e cego do Hermes; a IA recebe capacidades ativas reais calculadas em tempo de execução (observed > probed > declared) |
| **Fase 10:** Conectores como plugins na Door 2 (`plugins/channels/`) + `defineChannel()` | Evita o inchaço de monorepo do OpenClaw (150 pacotes); preserva o core do Zavorth ultraleve com zero dependências de mensageria |
| **Fase 10:** Catracas de superfície pública e Windows/POSIX footguns no `verify:fast` | Adota o padrão de integridade do Hermes (`check_public_surface.py` e `check-windows-footguns.py`) para impedir matematicamente quebras de contratos, evasão de testes e incompatibilidades cross-platform |

### 12.3 Mapa de fases → doenças
| Fase |mata |
|---|---|
| 0 | D8 (+anti-recaída de todas) |
| 1 | D5, parte de D1 (campos/config) |
| 2 | D1 (fallbacks, unions, listas, parsers) |
| 3 | D1 residual + dinamicidade de catálogo |
| 4 | D2, D7 |
| 5 | D3 |
| 6 | D4 |
| 7 | D6 |
| 8 | ATIVA: onboarding universal à prova de "erro desconhecido", em qualquer superfície (detalhe em §9) |
| 9 | Fragilidade da própria superfície CLI (dispatch monolítico, descoberta, temas, auto-teste) + habilita a Fase 8 em qualquer canal com estilo único (detalhe em §10) |
| 10 | Fragilidade de mensageria (hints estáticos de canal, inchaço de dependências, falta de hot-reload) + blindagem contra regressão de contratos e incompatibilidade Windows/POSIX (detalhe em §11) |

---

## 13. Validação final do programa inteiro

1. `npx tsc --noEmit` · lint · suíte Jest completa · `scripts/ddd-boundary-check.mjs` → tudo 0 erros.
2. Ratchet: `gemini: 0` e `telegram: 0` ocorrências comportamentais fora de `src/providers/**` e `src/gateways/channels/**/<x>`.
3. `git grep -in "pt-BR" src/ -- ':(exclude)src/i18n'` →  vazio (exceto catalog de vozes como dado de UI do plugin TTS).
4. E2E "three-agnostic": (a) rodar 1 conversa completa usando SOMENTE endpoint mock local; (b) sem Gemini configurado nenhuma rota tenta chamá-lo; (c) enviar mensagem por CLI e por canal usando o MESMO `CentralChannelRuntime`; (d) canal sem transporte real reporta pendência honesta no ledger; (e) `zavorth provider author` contra um mock de protocolo privado (nem OpenAI-compat!) gera plugin da Porta 2, passa no harness e registra sem nenhuma edição de core; (f) mock de API sem `/models` (e um segundo mock com envelope estranho) conclui o registro **via entrevista iniciada num canal de chat**, e o caminho feliz OpenAI-compatível registra sem ver pergunta alguma (Fase 8/§9).
5. Revisão de arquitetura: qualquer arquivo novo em `src/` responde "por que isso é extensão, não duplicação?"
6. Lei dos nomes cumprida: escolher 10 conceitos do domínio (approval, catalog, transport, delivery, locale...) e provar que `git grep -il <conceito>` chega ao arquivo certo pelo nome, sem navegação manual; zero sufixos de história (`Part1|-new|P0|v2|Legacy|Final`) e zero nome de vendor fora do seu plugin/adapter.
7. Gates da CLI (Fase 9, §10): `zavorth commands --json` cobre 100% dos namespaces do registry (diff antes/depois da migração vazio = nenhuma feature perdida); `zavorth completion bash|zsh` funcional; lane PTY (chat + entrevista da Fase 8) verde no CI; teste de colisão de flags por namespace verde; `--no-tty` →! JSON garantido; `attach` multimodal no E2E; skin default byte-idêntico ao visual pré-Fase 9.
8. Gates de Canais e Integridade (Fase 10, §11): 5 catracas verdes no `verify:fast` (zero quebras de contrato público, contagem de testes não-decrescente, zero footguns de plataforma Windows/POSIX); injeção dinâmica de affordances provada em teste de degradação; hot-reload de canal sem restart; conector externo carregado via Door 2 com ledger SHA-256.

---

*Gerado a partir de auditoria direta read-only (2026-09-14) do Zavorth + referências locais hermes-agent e openclaw, fundido com plano externo "Universal Adaptive Provider Engine" após verificação linha a linha das suas claims.*
