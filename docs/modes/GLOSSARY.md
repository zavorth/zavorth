# Glossário Oficial de Modos — CONGELADO (Fase 0)

> **Status:** congelado em 21/10/2026. Alterações exigem ADR nova.
>
> **Regra:** nenhum conceito novo chamado "mode" entra no código sem entrada
> neste glossário. Código existente que viola este glossário está listado em
> [`INVENTORY.md`](./INVENTORY.md) com destino de migração em
> [`MIGRATION-MAP.md`](./MIGRATION-MAP.md).

---

## Os 5 eixos (a regra anti-ambiguidade)

O Zavorth tem **cinco eixos independentes**. Cada um responde uma pergunta
diferente. **Nenhum eixo pode responder a pergunta de outro.**

| Eixo | Pergunta | Quem decide | Valores atuais |
|---|---|---|---|
| **Mode** | *Como o agente se comporta?* (persona, prompt, ferramentas, contexto) | Usuário/Agente, via `ModeSwitchService` (futuro) | `build`, `plan`, `compose` (hoje); `core/*`, `user/*` (futuro) |
| **SecurityTier** | *O que o agente tem permissão de fazer?* | `ExecutionGateway` + `ModePolicyComposer` (futuro) | `OperationalMode`: `READ_ONLY`, `WORKSPACE`, `BUILD`, `PRIVILEGED` |
| **Engine** | *Com que política de execução o agente roda?* | `ExecutionEngineRegistryService` | `lite`, `velocity`, `shield` |
| **Isolation** | *Onde o código executa fisicamente?* | `SecurityOrchestratorEngine` + sandbox runtimes | `wasm`, `local-jail`, `container`, `microvm`, `node-host`, `remote-sidecar` |
| **Approval** | *Quem autorizou esta ação específica?* | Fluxo de aprovação central (HITL) | aprovação estruturada com ID, ator, expiração |

### Regra de ouro

> **Mode muda o uniforme. SecurityTier controla o crachá.**
>
> Um modo novo pode mudar comportamento, prompt, ferramentas e contexto. Ele
> **não pode** ganhar permissão além do teto do usuário. Modo **não é**
> sandbox, **não é** permissão, **não é** engine.

### Fórmula do modo efetivo

```text
EffectiveMode =
  ModeSpec ∩ UserAuthority ∩ WorkspacePolicy ∩ SandboxPolicy ∩ ApprovalPolicy
```

Interseção significa: **o menor privilégio vence**.

---

## Eixo 1 — Mode (modo de agente)

| Termo | Definição | Estado |
|---|---|---|
| **Mode** | Personalidade comportamental de uma sessão: prompt, ferramentas expostas, skills, contexto e regras de handoff. **Nunca** carrega permissão própria. | Conceito |
| **ModeSpec** | Contrato declarativo (JSON/YAML versionado) que descreve um modo: capabilities, tools, contexto, teto de segurança, handoff, prompt, evals. Espec é **dado**, nunca código executável. | Fase 1 (ADR-MODES-002) |
| **ModeRegistry** | Catálogo único de modos. Fonte da verdade. Entrada sem plugin registrado = erro de catálogo (fail-closed). | Fase 1 (ADR-MODES-003) |
| **ModeResolver** | Resolve o `ModeSpec` ativo de uma sessão, fixando a versão. | Fase 1 |
| **ModePolicyComposer** | Compõe `ModeSpec ∩ autoridade ∩ policies` → `EffectiveMode` e tier efetivo. | Fase 1 |
| **ModeSwitchService** | Único ponto de troca de modo: valida transição, aplica aprovação, publica eventos. Troca aplicada no limite do turno, nunca no meio de uma tool call. | Fase 2 |
| **ModeAuthoringService** | Criação de modos por linguagem natural: LLM gera `ModeSpec` draft → validador → prévia → aprovação → ativação. O LLM de autoria **não executa tools**. | Fase 3 |
| **ModeEventBus** | Barramento que propaga `mode.changed`, `mode.switch.*`, `mode.created` etc. para todas as superfícies. | Fase 2 |
| **ModeState** | Estado observável por sessão: modo atual, troca pendente, capabilities efetivas, versão. | Fase 2 |
| **ModeSurfaceAdapter** | Contrato obrigatório de toda superfície (desktop, CLI, web, Telegram, API). Superfície **não tem** lógica de modo própria. | Fase 2 (ADR-MODES-009) |
| **Capability** | Contrato agnóstico do que um modo pode fazer (`read_files`, `execute_commands`...). Tools são detalhe; capability é o contrato estável. | Fase 1 (ADR-MODES-006) |
| **Handoff** | Passagem declarada de um modo para outro (`allowedTargets`), sempre sujeita a aprovação quando sobe privilégio. | Fase 1 |
| **Namespaces** | `core/*` (imutável, código), `user/*`, `workspace/*`, `plugin/*` (futuro). Custom **não pode** sobrescrever `core/*`. | Fase 1 |
| **Ciclo de vida do modo** | `draft → validated → preview → approved → active → disabled → archived` | Fase 3 |

## Eixo 2 — SecurityTier (permissão)

| Termo | Definição | Estado |
|---|---|---|
| **SecurityTier** | Teto de permissão. Valores futuros: `read-only`, `workspace`, `execute`, `privileged`. | Migração (Fase 4) |
| **OperationalMode** | Nome **legado** do SecurityTier: `READ_ONLY`, `WORKSPACE`, `BUILD`, `PRIVILEGED` (`src/domain/security/OperationalMode.ts`). Será migrado; `BUILD` colide com o modo `core/build` e vira `execute`. | Legado — migrar |
| **Teto do usuário (ceiling)** | Privilégio máximo do usuário. Modo, subagente ou spec **nunca** excede o teto do criador. | Conceito |
| **Fail-closed** | Na dúvida, negar. Nenhum caminho de "fallback permissivo". Regra já vigente do P0 de segurança. | Vigente |

## Eixo 3 — Engine (política de execução)

| Termo | Definição |
|---|---|
| **Engine** | Política de execução do agente: `lite`, `velocity`, `shield` (`src/services/ExecutionEngineRegistryService.ts`). **Não é modo.** Não aparece no catálogo de modos. `max` (CLI, experimental) é feature flag de engine, **não é modo**. |

## Eixo 4 — Isolation (confinamento físico)

| Termo | Definição |
|---|---|
| **Isolation / Sandbox tier** | Onde o código executa: `wasm`, `local-jail`, `container`, `microvm` (`SandboxExecutionTool`), mais `node-host`/`remote-sidecar` como executores remotos. **Não é modo, não é tier de permissão.** Regra P0 vigente: cascata fail-closed, `local-jail` nunca é fallback. |
| **UserExecutionSandboxMode** | Preferência declarada do usuário: `auto \| local-copy \| container \| microvm` (`src/isolation/userIsolationPreference.ts`). É preferência de isolation, não modo. |

## Eixo 5 — Approval (decisão humana)

| Termo | Definição |
|---|---|
| **Approval** | Decisão **estruturada** (ID, ator, timestamp, expiração), nunca "sim" em texto livre. Aprovada em qualquer superfície; usada uma vez; cancelável. CAS/`expectedVersion` obrigatório (vigente desde o P0). |
| **Aprovação baseada em risco** | Downgrade/read-only automático; aumento de privilégio, escrita/execução em modo novo, ou criação com write/exec → aprovação obrigatória (ADR-MODES-005). |

---

## Armadilhas de homônimo (NÃO são modos)

Estes nomes existem no código **sem relação** com o eixo Mode. Código novo não
pode copiar estes padrões.

| Nome | O que é na verdade | Ação |
|---|---|---|
| `RemoteModeManager` (`src/services/RemoteModeManager.ts`) | Utilitário de **esquema de energia do Windows** (power schemes via PowerShell) usado pelo Telegram ops | Renomear em janela futura (ex. `PowerSchemeManager`); fora do escopo de modos |
| `engineId: 'lite'` em discovery de modelos (`ProviderModelDiscoveryAdapters.ts`) | Token de **nome de modelo** ("flash", "lite", "mini") para classificar velocidade | Nada — coincidência lexical |
| `'fast'` tier no `LlmRoleCatalogService` | Papel de **modelo**, roteamento de LLM | Nada |
| Bot Mode / HUD / Sessions (UI) | **Estado de interface** do desktop | Nada — UI, não modo de agente |
| `node-host` no hardware plane (`HardwareActionPlaneTypes.ts`) | Provedor de **hardware federado** | Nada — conceito de malha de nós |

---

## Vocabulário proibido em código novo

1. ❌ Novo enum `*Mode*` de permissão (o eixo é SecurityTier/OperationalMode até migrar).
2. ❌ Superfície com comando de troca de modo próprio (só via `ModeSwitchService` a partir da Fase 2).
3. ❌ "mode" para engine, isolation, UI ou power scheme.
4. ❌ Nome de modo fora dos namespaces (`core/*`, `user/*`, `workspace/*`, `plugin/*`).
5. ❌ `any` em specs de modo — todo spec é validado por schema versionado.
