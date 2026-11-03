# SESSÃO NOVA — INSTRUÇÕES DE RETOMADA (Prompt de Handover)

Copie e cole este bloco inteiro no início da próxima sessão com o agente. Ele contém tudo o que foi feito, o que falta e de onde continuar.

---

## 1. CONTEXTO GERAL

Estamos construindo o **Review Council** do Zavorth: uma feature de revisão de código multi-revisor, agnóstica, agentica, chat-first, igual ou melhor que o Claude Code Review e o Codex Review — incluindo unificação com o sistema central de swarm já existente no repo.

O Zavorth é um agente governado local-first, provider-agnóstico. Regras obrigatórias:
- **Inglês** em todo o código (variáveis, funções, classes, tipos, nomes de arquivos, commits, documentação).
- **Zero dead code**, comentários mínimos, tipagem estrita, comentários apenas o necessário.
- Zero dead code, zero comentários óbvios, inglês-first, provider-agnostic.
- **Não rodar `npm run typecheck`** (usa 6GB RAM, trava o notebook). Rodar apenas `node node_modules/jest/bin/jest.js <arquivos> --ci --silent`.
- **Não criar caminhos paralelos** ao sistema central de swarm (`SwarmScalePlaneService`).
- Não commitar superfícies (CLI, TUI, chat, canais, dashboards) sem passar pelo gate de design (`zavorth-design-review`).
- Nenhum emoji, nenhuma aparência fora do padrão visual das surfaces.

---

## 2. O QUE ESTÁ FEITO E COMMITADO (não refazer)

### Review Council — concluído
- **Motor**: `src/domain/execution/infrastructure/review/` — `ReviewCouncilRegistry`, `ReviewCouncilModelPolicy`, `ReviewCouncilPlanner`, `ReviewCouncilReconciler`, `ReviewCouncilService`, `ReviewCouncilDirective`, `ReviewCouncilFixLoop`, `ReviewCouncilFixDriver`, `ReviewCouncilTypes`, `ReviewCouncilDirective`, `ReviewCouncilActionExecutor`, `ReviewCouncilControlPresenter`, `ReviewCouncilZavorthControlSnapshot`, `ReviewCouncilSwarmPlanePort`, `index`.
- **Tool agent-callable**: `src/domain/ecosystem/tools/ReviewCouncilTool.ts` — `review_council`, resolve o swarm plane pelo composition root sozinha.
- **CLI**: `scripts/zavorth-agent-review.ts` — `--council`, `--fix`, `--patch-file`; injeta plano real com LLM do composition root.
- **Registro nativo**: `skill-library/native/review-council/SKILL.md` + `ZAVORTH_NATIVE_SKILL.json`, registro no pack (`ZavorthNativeIntelligencePackService` + preset developer), README nativo, CHANGELOG.
- **Wiring**: `src/domain/execution/application/ZavorthAgentReviewService.ts` (o refactor DDD moveu de `src/services/`, que foi dissolvido) — workspace, PR, swarmPlane, modelCatalog.
- **Testes**: 146/151 verdes em 22 suítes (incluindo review, swarm plane, tool, wiring, loop, swarm escalation, auto skill generator).

### Unificação com o swarm central (concluído)
- `SwarmScaleLaunchInput.agents` (roster explícito), `SwarmScaleAgentTask.providerName/modelName` passados ao `chatDetailed`, escalação do conselho pelo plano com fallback ao gateway de subagentes quando o plano não está injetado.
- Colisão com o swarm encerrada.

### Sistemas de skills unificados (concluído)
- `SkillNameNormalizer` (nomes humanos → slug), schema normalize-then-validate, `displayName` no loader/catálogo, precedência por confiança das gavetas, remoção do loader legado.

### Vermelhos fechados (concluídos)
- `PromoteSkillUseCase` — migração concluída (path do barril + teste).
- `SecurityCatalogDeep` — atualizado para os módulos decompostos de definições (core, coding, ecosystem, surface).
- Gerador `AutoSkillGeneratorService` agora stageia em `skill-library/imported` com manifesto compliant.

### Bateria final
- 541 testes / 52 suítes verdes (no momento da última verificação).
- Gate nativo 6/6.
- ESLint 0 erros nos arquivos do projeto.
- `auto_*` = 0.
- Scratch limpo.

---

## 3. O QUE FALTA (próximos passos, em ordem)

### Prioridade 1 — Costura do conselho com o painel visual (FASE 3)
O motor da revisão já existe e funciona. Faltam as últimas camadas de apresentação:

**a) A skill `review-council` manda apresentar o resultado via widget — FEITO (commit `277b8c4d7`, 28/10/2026).**
- A seção "Presentation" da SKILL.md existe desde o commit `a0ee3661b`; a costura que faltava foi fechada: a tool `review_council` termina o output com o snapshot do presenter como bloco JSON (`Council control snapshot for zavorth_show_widget:`), o snapshot ganhou `evidence` nos grupos e `dismissed` com reasons (`reviewerId` normalizado para `unattributed`), e o texto da tool ganhou a seção `Dismissals (with reasons):` para a degradação não perder nada.
- Gate de design aplicado (red team: 5 achados — 4 aplicados, 1 dívida N3 registrada no backlog §4). Suítes afetadas 14/14 verdes (65 testes), eslint 0 erros, pack check 6/6.
- Deepwork da fase: `.slim/deepwork/review-council-widget-report.md`.

**b) Testar ponta a ponta com o prompt de verificação visual.**
- Arquivo: `docs/prompts/council-visual-verification.md` (já criado).
- Esse prompt faz o agente: subir o app, abrir o navegador (Playwright já instalado), rodar 5 pedidos em português, tirar prints de cada um, verificar se o widget aparece, se o console não tem erros, se a degradação para texto funciona em canais que não renderizam, etc.
- **TENTATIVA FEITA EM 29/10/2026 — ledger completo em `.slim/deepwork/review-council-visual-verification.md` (sem commit). Resumo:**
  - Gateway sobe limpo com `next dev --webpack` (Next 16 defaulta Turbopack, que **ignora** o `webpack.extensionAlias` do repo e quebra todo import `.js` — sempre usar `--webpack`).
  - O 401 do loopback era **typo no `.env`**: as vars são `ZAVORTH_TRUST_LOCAL_REQUESTS=true` e `ZAVORTH_WEB_HOST=127.0.0.1` (com V de ZAVORTH; eu tinha escrito `ZAWORTH_*`). O `.env` correto está em `src/ai-gateway/.env`.
  - **Bloqueio B1 (real, do gateway)**: `POST /api/web/zavorthControl/chat-v1` → 500 `The experience agent gateway is not configured` (`app/api/experience/experienceRouteSupport.ts:86-90`). Nada em `src/ai-gateway` injeta `agentGateway` no `ExperienceCoreService`; o wiring existe só no lado motor (`WebAppServiceComposition.ts:451` via `ZavorthControlPresentationDepsBridgeService`). Isso é débito de arquitetura do gateway — candidato a próxima tarefa.
  - **Bloqueio B2 (da lane paralela)**: o motor (`src/host.ts`) crasha em `MODULE_NOT_FOUND: BrowserScreenService.js` importado de `src/domain/surface/presentation/web-app/WebAppServiceComposition.ts:27` — arquivo da lane, in-flight, não commitado. Retestar depois do commit deles.
  - Matriz multilíngue (pt/en/fr/de) + prints + motion/degradação: **não executados** — dependem de agente rodando (B1/B2).
  - Árvore limpa: todas as minhas edições temporárias de import foram revertidas; 7 arquivos rastreados que deletei por engano foram restaurados com `git checkout --` (a lane os tinha removido do disco).

**RODADA 2 (29/10/2026, ataques D1/D2/B2):**
- **B2 resolvido pela lane**: commit `8924ce096`. Worker passa de `WebAppServiceComposition.ts:27` e chega a `[BOOT] plugins-ready (55 services + 10 tools)` — 1247 linhas de boot real (mesh de canais, outbox, scale-to-zero). Import testada isolada: RESOLVE OK.
- **D1 FEITO (código + teste)**: `src/ai-gateway/lib/controlEngineClient.ts` (novo) + rota `chat-v1` agora delega ao motor (`POST /api/experience/ask` na porta `zavorthControlPort`), com degradação honesta 503 `ENGINE_UNAVAILABLE`. Teste `tests/ai-gateway/controlEngineClient.test.ts`: **3/3 verdes**.
- **D2 FEITO**: `docs/dev/gateway-control-boot.md` (receita de boot: engine `node --import tsx src/index.ts` direto — o supervisor host.ts mata o worker no grace de 90s neste disco lento; `next dev --webpack`; vars com grafia exata) + `scripts/gateway-control-smoke.mjs` (checa require-login e o chat, imprime diagnóstico).
- **Bloqueio final do E2E (config do dono, não código)**: o modelo `ZAVORTH_MODEL_ID=z-ai/glm-5.3` retorna **410 Gone** (aposentado no provider; endpoint antigo não resolve mais DNS). Sem modelo válido não existe resposta do agente para a matriz. Worker direto também trava após ScaleToZeroManager neste disco (tsc 8GB da lane concorrente).

---

## 4. O QUE FALTA (backlog, não começar agora)

- **Painel no Dashboard** (`/control/reviews`): rota + componentes no gateway do `zavorthControl`. Fora de escopo até você pedir. O presenter já existe; falta apenas rota + componentes.
- **Roteador de formato** (4a): só com evidência de que a LLM escolhe mal o formato de apresentação. Reusaria o seletor semântico das skills. Não implemente antes de ter evidência.
- **Templates com código** (4b): campo `renderer` na declaração do mod, executado em sandbox governada. Só se uma peça real não couber na ficha de dados.
- **Varredura de marcadores de fase** (P7.x): ~18 arquivos de teste têm marcadores como `(P7.d)` que violam a regra de comentários. Faxina mecânica, baixa prioridade.
- **Duplicatas de arquivos**: `DynamicSystemPromptService.ts` existe em `src/services/` E `src/application/services/` (mesmo arquivo, duas casas). `ChannelGatewayRegistry` também duplicado. Decidir qual casa fica e remover a outra.
- **Dívida de apresentação (N3 do gate de design, 28/10/2026)**: o snapshot do `ReviewCouncilZavorthControlPresenter` carrega `source` e `route`, de uso exclusivo do painel `/control/reviews`; são payload visível no output da tool em canais que ecoam output cru. Aceito como payload único do presenter (remover quebraria `/control/reviews`); revisar só se um canal reclamar.
- **D1 — wiring do chat no gateway (débito real, achado na Fase B, 29/10/2026)**: `/api/web/zavorthControl/chat-v1` constrói `ExperienceCoreService` sem `agentGateway`; nada em `src/ai-gateway` injeta (o wiring vive só no lado motor). Correção cirúrgica: construir o serviço com o mesmo `agentGateway` de `WebAppServiceComposition.ts:451`. Sem isso, o E2E visual do conselho não roda pelo `/control`.
- **D2 — runbook de boot do gateway (débito real, pequeno)**: documentar `next dev --webpack` (Next 16 defaulta Turbopack, que quebra os imports `.js` do repo) e as vars com grafia exata (`ZAVORTH_TRUST_LOCAL_REQUESTS`, `ZAVORTH_WEB_HOST`); idealmente um smoke de boot/rota para pegar "not configured" no CI, não no E2E.

---

## 5. COMANDOS ÚTEIS (não use `npm run typecheck`)

```bash
# Rodar uma suíte específica
node node_modules/jest/bin/jest.js <caminho do teste> --ci --silent

# Rodar várias suítes
node node_modules/jest/bin/jest.js tests/domain/execution/infrastructure/review tests/domain/ecosystem/tools/ReviewCouncilTool.test.ts --ci --silent

# Lint em arquivos específicos
npx eslint <arquivo1> <arquivo2>

# Gerar o pack check (gate nativo)
node scripts/zavorth-native-intelligence-pack-check.mjs --json

# Scratch (arquivos temporários só aqui)
C:\DEV WORKSPACE\Projetos\Zavorth\scratch\
```

**Nunca** use `node -e` com `for` (gerou arquivos colossais de loop infinito no passado). Use `scratch/show-lines.mjs` para ler arquivos por linhas:

```
node scratch/show-lines.mjs <arquivo> <linha inicial> <linha final>
```

---

## 6. ARQUIVOS CHAVE (para não se perder)

| O que é | Onde fica |
|---|---|
| Motor do conselho | `src/domain/execution/infrastructure/review/` |
| Tool `review_council` | `src/domain/ecosystem/tools/ReviewCouncilTool.ts` |
| CLI do conselho | `scripts/zavorth-agent-review.ts` |
| Skill nativa | `skill-library/native/review-council/SKILL.md` |
| Wiring do conselho | `src/domain/execution/application/ZavorthAgentReviewService.ts` |
| Plano central do swarm | `src/domain/execution/infrastructure/SwarmScalePlaneService.ts` |
| Registry de skills | `src/domain/ecosystem/skills/SkillNameNormalizer.ts` + `SkillFrontmatterSchema.ts` |
| Config do conselho | `config/review-council.json` |
| Presenter do dashboard (já existe) | `src/domain/execution/infrastructure/review/ReviewCouncilZavorthControlPresenter.ts` |
| Prompt de verificação visual | `docs/prompts/council-visual-verification.md` |
| Este handover | `docs/prompts/SESSION_HANDOVER.md` |
| Testes do conselho | `tests/domain/execution/infrastructure/review/` |

---

## 7. ALERTA: SOBRESCRITA PARALELA

Seu processo paralelo (dissolução de gavetas) já sobrescreveu arquivos meus **várias vezes** nesta sessão. Se for editar arquivos que eu toquei, use um **worktree isolado** ou espere eu terminar, senão vocês vão sobrescrever um ao outro.

Worktrees (skill `worktrees`):
```
git worktree add <nome> <diretório>
git worktree list
git worktree remove <diretório>
```

---

## 8. COMO ACESSAR ESSA SESSÃO NOVAMENTE

Este arquivo está em: `docs/prompts/SESSION_HANDOVER.md`

Cole o conteúdo inteiro na próxima sessão para o agente não perder contexto.

---

**Próximo passo imediato:** executar o `docs/prompts/council-visual-verification.md` com o app rodando — a costura (3a) está commitada em `277b8c4d7`. SEM commit durante o E2E (regra do próprio prompt); consertar o mínimo que falhar e reportar com prints.

## ESTADO ATUAL — verificação do Review Council (não fechada)

**Verde (com teste, commitado):**
- Provider/model selection respeita o par explícito `ZAVORTH_LLM_PROVIDER` + `ZAVORTH_MODEL_ID` e cai no default do manifest do provider.
- Provider sem modelo configurado não derruba mais o catálogo de providers.
- `review_council` está exposto nos perfis built-in (teste trava a invariante).
- Pedido natural do conselho vira `requestedTools:['review_council']` (`SurfaceOperationalIntentService` + `resolveExperienceRequestedTools` no `ExperienceCoreService`).
- Prompt do agente exige invocar a tool explicitamente pedida antes de responder.
- Fluxo read-only do conselho passa a negociação de capability (`AgentRunPlanningFlows`).
- `review_council` é executado direto pelo runtime governado quando pedido (`AgentRunToolRuntimeHandsExecutor`).
- Efeito classificado como observação segura (`ToolEffectRegistry`) e definição de segurança como observação local, sem confirmação (`AgentToolSecurity.EcosystemDefinitions`).
- Juiz semântico (segundo modelo): escopo, deadline e orçamento de resposta corrigidos — ver “Causa raiz do judge” abaixo.

**Causa raiz do bloqueio final (corrigida, com evidência):**
O `ToolExecutor` consulta o juiz semântico sempre que o kernel determinístico permite/adia. Com o LLM judge ligado no bootstrap, duas medidas reais quebraram essa consulta:
1. **Budget de resposta:** no protocolo gemini_native, `maxTokens` é o orçamento total de saída e os tokens de *thinking* são cobrados dele. Medido: `maxTokens:256` → `finishReason:MAX_TOKENS`, 243 tokens de thinking e apenas 9 tokens de veredito (JSON truncado → parse error → fail-closed ask). `maxTokens:2048` → 1964 de thinking, ainda truncado.
2. **Deadline:** cold start ≈ 10.9 s, aquecido ≈ 2.1–3.1 s — ambos acima do default de 2000 ms, que virava fail-closed ask em toda consulta.
Correção: `reasoningEffort:'none'` + orçamento de 2048 no delegate; `GeminiAdapter` mapeia esforço `none` para `thinkingConfig.thinkingBudget:0` nos modelos gemini-2.5; deadline default 20000 ms configurável por `ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_MS`; e o juiz LLM só é consultado na classe de ambiguidade external-send (capability de egress ou target http(s) externo) — fora dela o piso determinístico manda, e um segundo modelo não pode mais vetar observação local declarada por palpite.

**Vermelho real (ainda aberto):**
- **Fase A, string 1 — capturada no agente real.** Prompt `antes de commitar, revisa isso com o conselho` por `POST /api/experience/ask` retornou 200 com `Council control snapshot for zavorth_show_widget:` no reply.
- **Proved with NVIDIA (commit `6a21e96b8`) — measured end to end, in process, provider `nvidia`, model `openai/gpt-oss-20b`:**
  - modelo testado ANTES de usar (pedido do operador): `z-ai/glm-5.3` morto (410 EOL), `nemotron-3-super-120b` indisponível (404), `glm-5.3-flash` e `nemotron-lightning` respondem mas **não** devolvem o JSON estrito do extrator; `gpt-oss-20b` e `step-5-preview` passam;
  - 5 revisores executados no modelo configurado, contexto coletado do git, swarm run real;
  - contra um diff com defeitos plantados: 10 findings, 4 grupos, 4 desafios de refutação, veredicto `revise` com 4 blockers, fix travado por falta de aprovação (governado);
  - contra um diff de estilo puro: 1 achado real do revisor cego, aceito, veredicto `approved` honesto.
- **Fase A, string 2 (`Dismissals (with reasons):`) — provada em teste determinístico; a prova viva está bloqueada pelo ambiente.** O verificador descarta quando a confiança ajustada fica abaixo de 60, e o scorer deixa claro o cenário legítimo: preocupação que o revisor não consegue provar pelo diff (sem evidência −18, sem arquivo −6, recomendação genérica −4). Os modelos NVIDIA testados são cuidadosos — quando reportam, trazem evidência, arquivo e linha, então a confiança ajustada passa de 80. Nenhum cenário vivo produzido até aqui (defeitos plantados, refactor de estilo, falsos positivos clássicos, mudança correta sem testes) gerou um achado descartável. Forçar isso exigiria um modelo que alucine achado fraco — não é algo que se deva construir. O caminho completo (extractor → verificador → reconciliador → renderer) está coberto por teste controlado e medido.
- **Aprovação do conselho:** o launch de revisores é governado. Sem mandate ativa o relatório diz `approval is required` e registra uma permission request que o operador aprova na superficie de permissões; com mandate o launch segue. Testado os dois caminhos.
- O juiz cru do LLM, medido fora do gate de escopo, respondeu `ask` (“unspecified-target”) para o envelope do conselho — é exatamente o que o gate de escopo agora impede.
- **Boot do motor — corrigido e verificado (commit `01725e91f`).** Seis defeitos de load-time reparados um a um: type-position `typeof import(...)` que o runtime iça para require fora do guard; interface duplicada por merge botizado no `yamlLoader`; optional chain que não cobria `policyTags`; catálogo async (`ToolGroupCatalog.list`) consumido por pipeline sync (adicionado `listSync` com precondição documentada, sem fallback parcial); `body` undefined no reply de aprovação; path de adapter de voz. O motor sobe e serve `/api/experience/ask`.
- **Governança — última pendência real, diagnosticada.** O conselho sobe a *permission request* e o operador aprova (`/api/web/permissions/approve` retorna 200 ok), mas a tabela `grants` no banco continua **vazia**: a aprovação de permissão não concede o *grant* do harness que `evaluateAutoApproval` consulta. O conselho repete o bloqueio a cada rodada. Falta conectar as duas metades.
- **Relocação em massa inacabada (outra lane).** `src/adapters/**` foi quase inteiro movido para `src/domain/**/infrastructure/adapters/` (restaram 3 arquivos) sem atualizar importadores: **258 imports relativos quebrados** em ~150 arquivos. Não derruba o caminho do conselho (módulos lazy/guardados), quebra suítes.
- **Gate determinístico de design:** `ddd-boundary` ✓, `cli-commands:check` ✓, `i18n:ratchet` ✗ — `hardcodedLocaleTags` 97/ceiling 96, todos em arquivos de outras lanes; os arquivos desta fase contribuem 0 tags.

**Ambiente:**
- O host reiniciou/apagou `scratch/` várias vezes; evidência de E2E precisa ser repetida em terminal estável.
- `.env` foi limpo de `LLM_PROVIDER=custom-llm-provider` (provider inexistente).
- Nenhum processo de motor deve ficar órfão; remova `data/runtime/zavorth-runtime.lock.json` antes de reboot.
- 8 falhas em `ConstrainedDecodingDelivery`, `NativeToolCallDelivery` e `ProviderFailure` são **pré-existentes** na árvore (confirmado por stash), não regressão desta rodada.

**Como retomar:**
1. Boot do motor: `node --env-file=.env --import tsx src/index.ts`.
2. Prompt do conselho: `{"text":"antes de commitar, revisa isso com o conselho","intent":"run","surface":"control","userId":"web-user","responseProfile":"dev"}` em `POST /api/experience/ask` com `Authorization: Bearer <data/runtime/web-api-token.txt>`.
3. Validar na resposta: `Council control snapshot for zavorth_show_widget:` e `Dismissals (with reasons):`.
4. Só depois rodar a matriz completa (`scripts/council-e2e-matrix.mjs`).
