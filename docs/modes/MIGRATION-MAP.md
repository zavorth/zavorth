# Mapa de Migração — Modos (Fase 0)

> **Status:** congelado em 21/10/2026. Execução começa na Fase 1; a migração de
> `OperationalMode` acontece na Fase 4; a limpeza na Fase 5.
>
> Princípio: **nenhuma etapa de migração pode deixar duas fontes de verdade
> sem reconciliação observável** (shadow + dual-write com log de divergência).

---

## 1. Tabela de migração (atual → novo)

### Eixo 1 — Agents CLI → Modes

| Hoje | Onde (`INVENTORY.md` §A) | Vira | Fase |
|---|---|---|---|
| CLI `build` | `agent.ts:123` | `core/build` | 1 |
| CLI `plan` | `agent.ts:162` | `core/plan` (bloqueio de shell vira **policy**, não prompt) | 1–2 |
| CLI `compose` | `agent.ts:199` | alias legado de `core/orchestrator` | 1 |
| CLI `max` | `agent.ts:144` | **não é modo** — feature flag de engine | — |
| Subagents `general`/`explore` | `agent.ts:214,229` | subagentes delegáveis; não entram no catálogo primário | — |

### Eixo 2 — OperationalMode → SecurityTier

| Hoje | Vira | Motivo |
|---|---|---|
| `OperationalMode.READ_ONLY` | `SecurityTier.read-only` | 1:1 |
| `OperationalMode.WORKSPACE` | `SecurityTier.workspace` | 1:1 |
| `OperationalMode.BUILD` | `SecurityTier.execute` | **Colisão de nome** com o modo `core/build` ("build" já é um modo); `execute` descreve a permissão |
| `OperationalMode.PRIVILEGED` | `SecurityTier.privileged` | 1:1 |
| `ModeManager` (classe) | Composto por `ModePolicyComposer` + `ExecutionGateway` | Permissão deixa de ter gerenciador global mutável por superfície |

### Eixo 1/2 misto — Telegram

| Hoje | Vira | Fase |
|---|---|---|
| `/mode` handler próprio (`TelegramOpsAdministrationService`) | `ModeSurfaceAdapter` chamando `ModeSwitchService` | 2 |
| `handleOperationalMode` binding direto (`BotGatewayControllerBootstrap:420`) | Comando `ModeCommand` central | 2 |
| `operational_mode` report direto (`TelegramExecutionLifecycleService:72`) | `ModeState` central | 2 |
| Tipos locais `ModeManagerLike` (2 arquivos) | Contrato central único | 2 |

### Eixos que NÃO migram (continuam existindo)

| Conceito | Motivo |
|---|---|
| Engines `lite`/`velocity`/`shield` | Eixo 3 próprio — não são modos |
| Isolation `wasm`/`local-jail`/`container`/`microvm` | Eixo 4 próprio — não são modos |
| Approval com CAS (`expectedVersion`) | Eixo 5 próprio — o `ModeSwitchService` **consome**, não substitui |
| UI Bot Mode/HUD/Sessions | Estado de apresentação |

### Rename pendente (fora do sistema de modos)

| Hoje | Proposta | Janela |
|---|---|---|
| `RemoteModeManager` (+6 consumidores) | `PowerSchemeManager` | Próxima janela de cleanup — ADR própria |

---

## 2. Rollout em 5 etapas

| Etapa | O que acontece | Critério de passagem |
|---|---|---|
| **1. Shadow** | Novo registry lê os modos; superfícies antigas intactas; comparação de resultados | Zero divergência não explicada |
| **2. Dual write** | Troca nova grava no registry; compat com `ModeManager`; log de divergência | Divergências = 0 por 1 semana |
| **3. Read new** | Superfícies leem `ModeState`; Telegram vira adapter; `OperationalMode` vira compat | Todas as superfícies renderizam `ModeState` |
| **4. Write new** | Toda troca passa pelo `ModeSwitchService`; migração enum → SecurityTier | Nenhum caminho de escrita antigo |
| **5. Cleanup** | Remove enums duplicados, `/mode` próprio, caminhos antigos, copy de UI | Uma fonte da verdade; boundary check verde |

**Rollback:** feature flag por etapa; registry versionado; sessões fixam versão
de modo; rollback não altera permissões.

---

## 3. Donos

| Sistema | Dono (subdomínio) | Referência de código |
|---|---|---|
| Mode (catálogo, spec, autoria) | `domain/modes` (novo, Fase 1) | `docs/modes/`, `docs/adr/modes/` |
| SecurityTier / policy | `domain/security` | `OperationalMode.ts`, `ModeGuard.ts` |
| Execução e sandbox | `domain/execution` | `ExecutionGateway.ts`, `LocalExecutor.ts`, `SecurityOrchestratorEngine` |
| Engines | `services/ExecutionEngineRegistryService.ts` | Eixo 3 |
| Isolation | `isolation/*` + `services/sandbox/*` | Eixo 4 |
| Approval (HITL) | fluxo central de aprovação (CAS) | Eixo 5 |
| Superfície Telegram | `domain/channels/.../telegram` | Adapter na Fase 2 |
| CLI/TUI | `packages/code/cli` | Consome contrato central |
| Desktop/UI | `packages/code/ui` | Consome contrato central |

---

## 4. Riscos da migração

| Risco | Mitigação |
|---|---|
| Duas fontes de verdade temporárias | Shadow + dual-write com log de divergência obrigatório |
| Telegram alterando estado global | Etapa 3 remove escrita direta; até lá, flag de leitura nova |
| Prompt cache invalidado na troca | Aceito (ação explícita e rara); registrado no trace |
| Usuários com hábito antigo (`/mode BUILD`) | Aliases + mensagens de deprecação |
| Modo antigo sem equivalente | Mapa acima cobre 100% do inventário §A/§B |
