# Decisões de Nomes — Modos (Fase 0, congelado)

> **Status:** congelado em 21/10/2026. Alterações exigem ADR nova.
>
> Regra: estes nomes são **canônicos**. Código novo usa exatamente estes
> identificadores; sinônimos são proibidos.

---

## 1. Identificadores de modos (namespaces)

Formato canônico: `<namespace>/<slug>` — slug em kebab-case ASCII.

| ID canônico | Descrição | Namespace |
|---|---|---|
| `core/plan` | Pesquisa e planejamento; sem edição | `core/*` — imutável, só via código |
| `core/build` | Implementação e entrega | `core/*` |
| `core/orchestrator` | Decomposição e coordenação | `core/*` |
| `user/<slug>` | Modos do usuário (autoria por linguagem natural, Fase 3) | `user/*` |
| `workspace/<slug>` | Modos do workspace/time | `workspace/*` |
| `plugin/<slug>` | Modos de plugin (futuro) | `plugin/*` |

**Regras:**
1. Custom **não pode** sobrescrever `core/*`; pode `extends`.
2. Alias legado `compose` → exibição principal `orchestrator`.
3. `max` **não recebe ID de modo** — é feature flag de engine.

## 2. SecurityTier (substitui OperationalMode)

| Nome canônico | Substitui | Motivo do nome |
|---|---|---|
| `read-only` | `READ_ONLY` | 1:1 |
| `workspace` | `WORKSPACE` | 1:1 |
| `execute` | `BUILD` | `build` já é modo; `execute` descreve a permissão |
| `privileged` | `PRIVILEGED` | 1:1 |

## 3. Termos do sistema (código futuro)

| Nome | Uso |
|---|---|
| `ModeSpec` | Contrato declarativo (nunca `ModeConfig`, `ModeDefinition`) |
| `ModeRegistry` / `ModeRepository` | Catálogo / persistência |
| `ModeResolver` | Resolução de modo ativo por sessão |
| `ModePolicyComposer` | Composição de permissão efetiva |
| `ModeSwitchService` | Troca (nunca `ModeManager` para troca de agente) |
| `ModeAuthoringService` | Criação por linguagem natural |
| `ModeEventBus` | Eventos `mode.*` |
| `ModeSurfaceAdapter` | Contrato de superfície |
| `ModeState` / `ModeView` / `ModeCommand` | DTOs do contrato |
| `SecurityTier` | Eixo de permissão (nunca "mode" novo) |

## 4. Códigos de erro reservados

`MODE_NOT_FOUND`, `MODE_DISABLED`, `MODE_ID_CONFLICT`,
`TRANSITION_NOT_ALLOWED`, `APPROVAL_REQUIRED`, `APPROVAL_TIMEOUT`,
`PERMISSION_CEILING`, `CAPABILITY_MISSING`, `TOOL_NOT_FOUND`, `INVALID_SPEC`,
`UNSAFE_SPEC`, `HANDOFF_CYCLE`, `PROMPT_TOO_LARGE`, `VERSION_CONFLICT`,
`REGISTRY_UNAVAILABLE`, `PENDING_AT_TURN_BOUNDARY`.

## 5. Eventos reservados

`mode.created`, `mode.updated`, `mode.deleted`, `mode.activated`,
`mode.disabled`, `mode.archived`, `mode.switch.requested`,
`mode.switch.pending`, `mode.switch.approved`, `mode.switch.rejected`,
`mode.switch.cancelled`, `mode.changed`, `mode.effective_changed`,
`mode.rollback`.

## 6. Renomes pendentes (homônimos)

| Atual | Proposto | Motivo | Quando |
|---|---|---|---|
| `RemoteModeManager` | `PowerSchemeManager` | É power scheme do Windows; "Mode" induz erro | Janela de cleanup própria |
| `OperationalMode` | `SecurityTier` | Colisão de conceito com Mode | Fase 4 |
| `ModeManager` (classe em `OperationalMode.ts`) | dissolvido em `ModePolicyComposer` + gateway | Gerenciador global mutável é antipadrão | Fase 4 |

## 7. Nomes proibidos

1. ❌ `AgentMode`, `RunMode`, `WorkMode`, `ChatMode` — todo modo novo usa namespace.
2. ❌ `*Mode*` para engine, isolation, power scheme ou estado de UI.
3. ❌ Nomes de modo fora do glossário em prompt, tool ou UI.
4. ❌ Tool por modo (`mode_build`, `mode_plan`...) — só as tools genéricas:
   `mode.list`, `mode.get`, `mode.request_switch`, `mode.create_draft`,
   `mode.validate_draft`, `mode.activate_draft`, `mode.rollback`
   (ADR-MODES-010).
