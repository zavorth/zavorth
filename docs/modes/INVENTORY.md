# Inventário de Usos de "Mode" — Zavorth (Fase 0)

> **Status:** mapeamento congelado em 21/10/2026. Referências de linha são do
> branch `feat/phase-31-consolidation-hangar` na data do congelamento.
>
> Cada entrada tem: **arquivo:linha**, o que é, e a **classificação** no
> glossário (Eixo 1–5, legado, ou armadilha de homônimo).

---

## A. Agents do CLI/TUI — `packages/code/cli/src/agent/agent.ts`

**Classificação: Eixo 1 (Mode) — virarão `core/*` na Fase 1.**

| Ref | O que é |
|---|---|
| `agent.ts:123-124` | Agent `build` — implementação padrão |
| `agent.ts:140-145` | Agent `max` — **experimental**, gated por `cfg.experimental.maxMode`; mesmo permissionamento de build. É **feature flag de engine**, não modo (decisão: fica fora do catálogo) |
| `agent.ts:162-193` | Agent `plan` — planning; bloqueio **hard** de escrita fora do plano (`plans/*`, `.zavorth/plans/*.md`) |
| `agent.ts:184` | ⚠️ Gap documentado: `bash`/`change_directory`/`workflow` ficam à disciplina read-only do **prompt** — não é bloqueio de policy. Na Fase 2 vira policy (ver ADR-MODES-002) |
| `agent.ts:199-202` | Agent `compose` — orquestração; futuro alias de `core/orchestrator` |
| `agent.ts:214-215` | Subagent `general` — não é modo primário |
| `agent.ts:229-230` | Subagent `explore` — não é modo primário |
| `agent.ts:42` | Comentário do invariant: config não pode relaxar o edit-block do plan |
| `agent.ts:452-454` | Listagem de agents (`build`, `plan`, `compose`) |

## B. `OperationalMode` / `ModeManager` — `src/domain/security/OperationalMode.ts`

**Classificação: Eixo 2 (SecurityTier) — legado, migrar na Fase 4.**

| Ref | O que é |
|---|---|
| `OperationalMode.ts:3` | `enum OperationalMode { READ_ONLY, WORKSPACE, BUILD, PRIVILEGED }` |
| `OperationalMode.ts:20` | `MODE_PERMISSIONS` — tabela declarativa por modo |
| `OperationalMode.ts:63` | `class ModeManager` (mesmo arquivo) — gerenciador global com persistência |
| `OperationalMode.ts:85` | `minimumModeFor(operationType)` — mínimo por operação |
| `OperationalMode.ts:116` | `isSufficientFor` — checagem efetiva usada pelo gateway |
| `OperationalMode.ts:170-173` | `isValid` — validação de valor |
| `src/security/OperationalMode.ts:1` | Re-export legado do caminho antigo |
| ⚠️ Inconsistência conhecida | `MODE_PERMISSIONS.BUILD.canAccessNetwork = true` vs `minimumModeFor('network') = PRIVILEGED` — tabela declarativa e checagem efetiva divergem (resolvido na prática pelo gateway; será sanado na migração para SecurityTier) |

**Consumidores do eixo 2:**

| Ref | Uso |
|---|---|
| `src/domain/execution/infrastructure/gateway/ExecutionGateway.ts:22,97,626` | Import, default `WORKSPACE`, checagem `BUILD \|\| PRIVILEGED` |
| `src/domain/security/ModeGuard.ts:2,82,93,159,210,219` | Gate de policy (P0): `WORKSPACE` default, `minimumModeFor('exec')` |
| `src/domain/channels/.../telegram/controllers/TelegramOpsAdministrationService.ts:4,46,57,90` | Import, handler `/mode`, `risk_level` 2 para `PRIVILEGED` |
| `src/domain/channels/.../telegram/bot-gateway/BotGatewayControllerBootstrap.ts:420` | Binding `handleOperationalMode` — superfície tocando modo diretamente (violação do contrato futuro) |

## C. Superfície Telegram — caminhos de troca de modo

**Classificação: Eixo 1/2 mistos na superfície — virar adapter na Fase 2.**

| Ref | O que é |
|---|---|
| `.../telegram/controllers/TelegramExecutionLifecycleService.ts:72` | Reporta `operational_mode` ao exterior |
| `.../telegram/controllers/TelegramExecutionController.ts:169` | Pega `modeManager` do gateway |
| `.../telegram/controllers/TelegramExecutionPlanningService.ts:40` | Lê `modeManager` para planning |
| `.../telegram/controllers/TelegramExecutionDirectService.ts:20,58,79,130` | Tipo local `ModeManagerLike` (duplicação estrutural) |
| `.../telegram/bot-gateway/support/TelegramPolicyContext.ts:4,22` | Outro `ModeManagerLike` local |
| `.../telegram/BotGateway.ts:176` | Expõe `modeManager` para a superfície |
| `.../telegram/TelegramPriorityCommandService.ts:3` | Importa comando remoto de "modo" |

**Padrão a extinguir:** a superfície Telegram lê e altera o `ModeManager`
global diretamente, com handler próprio e auditoria própria. Na Fase 2 todo
este caminho vira `ModeSurfaceAdapter` + `ModeSwitchService` (ADR-MODES-009).

## D. Engines — `src/services/ExecutionEngineRegistryService.ts`

**Classificação: Eixo 3 (Engine) — não é modo; permanece como está.**

| Ref | O que é |
|---|---|
| `ExecutionEngineRegistryService.ts:22,37,52` | Engines `lite`, `velocity`, `shield` (`ENGINE_POLICIES`) |
| `ExecutionEngineRegistryService.ts:69` | Lock admin `ZAVORTH_ENGINE_ADMIN_LOCK=shield` |
| `ExecutionEngineRegistryService.ts:86,90` | Default `lite`; lista canônica |
| `ExecutionEngineRegistryService.ts:140,144,152` | Fallback `shield`; flags `shieldOnly`/`disableVelocity` |
| `src/services/CanvasSessionService.ts:153,158,178,207` | Default `lite` (create) e `shield` (runtime sync) |
| `src/services/CanvasRuntimeSyncService.ts:48` | Default `shield` |
| `src/services/design/CanvasShareLinkService.ts:91,171` / `ChannelStudioBridgeService.ts:138` | Persistem `engineId` |
| `src/domain/governance/infrastructure/sandbox/SandboxProcessRuntime.ts:193,219,306,375` | `engineId: 'velocity'` |
| `src/domain/surface/.../WebAppConversationPureHelpers.ts:16` | Validação `'lite' \| 'velocity' \| 'shield'` |

## E. Isolation / Sandbox

**Classificação: Eixo 4 (Isolation) — não é modo; permanece como está.**

| Ref | O que é |
|---|---|
| `src/domain/ecosystem/tools/SandboxExecutionTool.ts:20,85` | Security levels: `auto \| wasm \| local-jail \| container \| microvm` |
| `SandboxExecutionTool.ts:148-158` | Regra de downgrade: `microvm` só desce para `container`; `container` **nunca** desce para `local-jail` (fail-closed do P0) |
| `src/isolation/userIsolationPreference.ts:11` | `UserExecutionSandboxMode = 'local-copy' \| 'container' \| 'microvm' \| 'auto'` |
| `userIsolationPreference.ts:21,31-32,86` | Aliases (`docker`→container, `firecracker`→microvm); config `trust.executionSandbox` |
| `src/isolation/executionAdvisor.ts:4,36` | Advisor de tier: `host \| container \| microvm` |
| `src/domain/security/.../SecurityOrchestratorEngine` (P0) | Fail-closed: cascata para `local-jail` eliminada; aborta `SANDBOX_UNAVAILABLE` |
| `src/domain/execution/infrastructure/executors/LocalExecutor.ts` (P0) | Fail-closed sem guard; killswitch ligado; destrutivos antes de modo |
| `src/services/sandbox/DockerSandboxRuntime` (P0) | `--name` determinístico + `docker rm -f` no `finally` |

## F. UI (desktop)

**Classificação: estado de UI — não é modo.** Bot Mode, HUD e Sessions são
conceitos de apresentação do pacote desktop. Sem impacto no sistema de modos.

## G. Armadilhas de homônimo (não são modos)

| Ref | O que é | Ação |
|---|---|---|
| `src/services/RemoteModeManager.ts:3-45` | **Power schemes do Windows** (`status/activate/restore` via PowerShell) | Renomear em janela própria (ex. `PowerSchemeManager`); proibido usar em contexto de modos |
| `.../telegram/controllers/TelegramOpsController.ts:9,10,67,97` e `TelegramOpsRuntimeCommandService.ts:4,5,38,416-418` | Consomem `RemoteModeManager` (power scheme) | Seguem o rename |
| `.../telegram/bot-gateway/BotGatewayFoundationBootstrap.ts:24,68,131`, `BotGatewayState.ts:8,82`, `BotGatewayControllerBootstrap.ts:53,90,183` | Idem | Idem |
| `src/domain/providers/.../ProviderModelDiscoveryAdapters.ts:72` | Token `'lite'` no **nome de modelos** (flash/lite/mini) | Nada |
| `src/domain/providers/.../LlmRoleCatalogService.ts:24,150` | Token `'lite'`/`'fast'` para papel de modelo | Nada |
| `src/hardware/hardware-action-plane/HardwareActionPlaneTypes.ts:26,150,281` | `node-host` = provedor federado de hardware | Nada |
| `src/domain/surface/presentation/.../MeshSecurityScript.ts:31,113,116` | Strings de apresentação citando local-jail/microvm/node-host | Atualizar copy na Fase 5 |

---

## Resumo por eixo

| Eixo | Pontos mapeados | Situação |
|---|---|---|
| 1 — Mode (agents CLI) | 6 agents + subagents | Migra para `core/*` na Fase 1 |
| 2 — SecurityTier (OperationalMode) | 1 enum + 1 classe + 4 consumidores diretos + 8 pontos Telegram | Migra para SecurityTier na Fase 4 |
| 3 — Engine | 1 registry + 8 consumidores | Permanece |
| 4 — Isolation | 3 módulos + runtime P0 | Permanece |
| 5 — Approval | Fluxo central com CAS (P0) | Integra com `ModeSwitchService` na Fase 2 |
| Armadilhas | `RemoteModeManager` + 6 consumidores + 3 coincidências lexicais | Rename/nada |
