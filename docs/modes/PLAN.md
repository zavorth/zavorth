# PLANO DOS MODOS

## Sistema Unificado de Modos do Zavorth

> **Status:** proposta de arquitetura. Nada foi implementado neste documento.
>
> **Data:** 20/10/2026
>
> **Escopo:** unificar os modos do Zavorth, permitir modos especialistas, troca dinâmica, criação de modos por linguagem natural e integração com todas as superfícies e sistemas centrais.
>
> **Princípio geral:** complexo por dentro, simples por fora. O usuário vê um seletor e uma frase; o sistema faz validação, permissão, versionamento e auditoria.

---

# Sumário

1. [Resumo executivo](#1-resumo-executivo)
2. [Contexto e problema atual](#2-contexto-e-problema-atual)
3. [Objetivos e não-objetivos](#3-objetivos-e-não-objetivos)
4. [Glossário e modelo conceitual](#4-glossário-e-modelo-conceitual)
5. [Princípios de arquitetura](#5-princípios-de-arquitetura)
6. [Visão de alto nível](#6-visão-de-alto-nível)
7. [Componentes do sistema](#7-componentes-do-sistema)
8. [ModeSpec: o contrato de um modo](#8-modespec-o-contrato-de-um-modo)
9. [Modos nativos iniciais](#9-modos-nativos-iniciais)
10. [SecurityTier e composição de permissões](#10-securitytier-e-composição-de-permissões)
11. [Resolução, prompt e economia de tokens](#11-resolução-prompt-e-economia-de-tokens)
12. [Troca de modo](#12-troca-de-modo)
13. [Criação de modos por linguagem natural](#13-criação-de-modos-por-linguagem-natural)
14. [Contrato de superfícies](#14-contrato-de-superfícies)
15. [Integração com os sistemas centrais](#15-integração-com-os-sistemas-centrais)
16. [API, tools e eventos](#16-api-tools-e-eventos)
17. [Persistência e versionamento](#17-persistência-e-versionamento)
18. [Segurança e modelo de ameaças](#18-segurança-e-modelo-de-ameaças)
19. [Observabilidade e métricas](#19-observabilidade-e-métricas)
20. [Estratégia de testes](#20-estratégia-de-testes)
21. [Migração do sistema atual](#21-migração-do-sistema-atual)
22. [Roadmap em fases](#22-roadmap-em-fases)
23. [ADRs — decisões de arquitetura](#23-adrs--decisões-de-arquitetura)
24. [Perguntas de desafio obrigatórias](#24-perguntas-de-desafio-obrigatórias)
25. [Lições de OpenCode, DeepSeek, OpenClaw e Hermes](#25-lições-de-opencode-deepseek-openclaw-e-hermes)
26. [Contexto comparativo: PrismUI, OpenUI e CopilotKit](#26-contexto-comparativo-prismui-openui-e-copilotkit)
27. [Riscos e mitigações](#27-riscos-e-mitigações)
28. [Decisões em aberto](#28-decisões-em-aberto)
29. [Critérios de aceite](#29-critérios-de-aceite)
30. [Apêndices](#30-apêndices)

---

# 1. Resumo executivo

O Zavorth não tem falta de modos. Tem **modos demais com donos diferentes**:

- `build`, `plan`, `compose` e `max` no CLI/TUI;
- `READ_ONLY`, `WORKSPACE`, `BUILD` e `PRIVILEGED` no backend;
- `/mode` no Telegram;
- “modos” de engine, isolamento e UI.

Isso cria quatro problemas:

1. o mesmo nome significa coisas diferentes;
2. a troca de modo não chega em todas as superfícies;
3. o Telegram tem lógica própria;
4. criar um modo novo exige mexer em código.

A proposta é construir um **sistema central de modos** com:

- um catálogo único;
- um contrato declarativo (`ModeSpec`);
- uma camada de permissão separada (`SecurityTier`);
- um resolvedor de modo efetivo;
- um serviço de troca com aprovação;
- um barramento de eventos;
- um serviço de criação por linguagem natural;
- um contrato de superfície para desktop, web, CLI, Telegram, API e futuras superfícies.

A regra mais importante:

> **Mode muda o uniforme. SecurityTier controla o crachá.**

Um modo novo pode mudar o comportamento, o prompt, as ferramentas e o contexto. Ele **não pode** ganhar permissão além do teto do usuário.

A ordem de implementação é:

1. glossário e congelamento;
2. contrato + registry + resolvedor + policy composer;
3. troca, estado e eventos em todas as superfícies;
4. criação por linguagem natural;
5. endurecimento, migração e limpeza.

O primeiro entregável de código **não é “criar modo”**. É a fundação que impede que a criação de modos multiplique a bagunça atual.

---

# 2. Contexto e problema atual

## 2.1 Quatro famílias de “modo”

Hoje o Zavorth usa a palavra “modo” para pelo menos quatro coisas:

### A. Agentes do CLI/TUI

Em `packages/code/cli/src/agent/agent.ts`:

- `build` — agente padrão, executa ferramentas conforme permissões;
- `plan` — planejamento, bloqueia edição de arquivos fora do arquivo de plano;
- `compose` — orquestração de workflows;
- `max` — experimental, opt-in;
- `general`, `explore` — subagentes, não modos primários.

O `plan` tem `plan_enter` e `plan_exit`, arquivo de plano, prompt próprio e o aviso `BUILD_SWITCH`.

### B. `OperationalMode` do backend

Em `src/domain/security/OperationalMode.ts`:

- `READ_ONLY`
- `WORKSPACE`
- `BUILD`
- `PRIVILEGED`

É uma camada de permissão, não de personalidade ou especialidade.

### C. Telegram `/mode`

O Telegram tem um comando que altera o `ModeManager` diretamente. Isso cria uma segunda porta de entrada para a mesma decisão.

### D. Engines, isolamento e UI

- engines: `lite`, `velocity`, `shield`;
- isolamento: `local-jail`, `container`, `microvm`, `wasm`, `node-host`, `remote-sidecar`;
- UI: Bot Mode, HUD, Sessions.

Esses eixos não são a mesma coisa que “modo de agente”.

## 2.2 Problemas concretos

### Problema 1 — Dois “BUILD”

- `core/build` é um agente de implementação.
- `OperationalMode.BUILD` é um nível de permissão.

O nome igual faz o usuário achar que são a mesma coisa. Não são.

### Problema 2 — Modo global vs modo de sessão

O `OperationalMode` é global ao `ExecutionGateway`. O CLI tem agente por sessão. O Telegram altera o backend global. Isso pode fazer uma troca no Telegram afetar sessões que o usuário nem está vendo.

### Problema 3 — Lógica por superfície

Cada superfície tem seu jeito de listar, trocar e exibir modo. Isso gera divergência:

- desktop mostra um estado;
- CLI mostra outro;
- Telegram muda um terceiro;
- web não mostra nada.

### Problema 4 — Plan mode não é sandbox completo

O `plan` do CLI bloqueia `edit` com `hardPermission`, mas deixa `bash`, `change_directory` e `workflow` para a disciplina do prompt. O próprio código diz que esses ficam “à disciplina read-only do modelo + prompt de plano”.

Ou seja: é um bloqueio forte contra edição de arquivos, mas não é um sandbox completo contra shell.

### Problema 5 — Inconsistência de rede no `BUILD`

`MODE_PERMISSIONS.BUILD.canAccessNetwork = true`, mas `minimumModeFor('network')` retorna `PRIVILEGED`.

O `ExecutionGateway` usa `isSufficientFor`, então na prática rede exige `PRIVILEGED`. A tabela declarativa e a checagem efetiva não batem.

### Problema 6 — Não existe modo customizado

Não há caminho declarativo para o usuário dizer:

> “Crie um modo especialista em auditoria de segurança.”

Hoje isso exigiria código, configuração manual e reinício.

### Problema 7 — Custo de prompt

Se cada modo virar uma tool ou um bloco de prompt, o custo de input cresce muito. O OpenUI e o CopilotKit mostram que catálogo e schemas pesam no contexto.

### Problema 8 — Falta de estado observável

O modo não é um estado compartilhado e observável. Ele é um valor em algum lugar, alterado por caminhos diferentes.

## 2.3 O que o sistema precisa resolver

- uma fonte da verdade para modos;
- uma separação clara entre comportamento e permissão;
- troca manual, pelo agente e automática;
- criação de modos em linguagem natural;
- disponibilidade em todas as superfícies;
- auditoria;
- versionamento;
- testes;
- custo de tokens controlado;
- segurança contra escalada de privilégio.

---

# 3. Objetivos e não-objetivos

## 3.1 Objetivos

1. **Unificar** todos os modos em um catálogo central.
2. **Separar** Mode de SecurityTier.
3. **Permitir modos especialistas** com prompt, ferramentas, contexto, modelo e workflow próprios.
4. **Permitir troca dinâmica** pelo usuário e pelo agente.
5. **Permitir criação por linguagem natural**, com validação e aprovação.
6. **Integrar todas as superfícies** por contrato, sem lógica duplicada.
7. **Remover a semântica própria do Telegram.**
8. **Ser agnóstico** a provedor de LLM, framework de UI, armazenamento e barramento.
9. **Ser auditável** e testável.
10. **Controlar o custo de tokens** com catálogo compacto e carregamento sob demanda.

## 3.2 Não-objetivos da primeira versão

- Não substituir sandbox, approval ou policy engine.
- Não permitir que o modo execute código arbitrário.
- Não criar um marketplace de modos na v1.
- Não criar um editor visual completo na v1.
- Não remover todo o código legado de uma vez.
- Não prometer mídia universal (mapa/3D/vídeo) sem capability real.
- Não transformar o modo em uma segunda camada de permissão.

---

# 4. Glossário e modelo conceitual

| Termo | Definição |
|---|---|
| **Mode** | Perfil declarativo de comportamento e especialidade. |
| **ModeSpec** | Contrato de dados que descreve um modo. |
| **ModeRegistry** | Catálogo central de modos built-in e custom. |
| **ModeResolver** | Resolve qual modo está ativo em uma sessão. |
| **ModePolicyComposer** | Combina modo + permissões + sandbox + aprovação. |
| **EffectiveMode** | Resultado final consumido por prompt, tools, exec e UI. |
| **ModeState** | Estado observável: modo atual, troca pendente, capabilities efetivas. |
| **SecurityTier** | Nível de permissão: read-only, workspace, execute, privileged. |
| **Capability** | Capacidade lógica: ler, escrever, executar, delegar, rede, renderizar. |
| **Approval** | Decisão humana necessária para uma ação. |
| **Surface** | Desktop, web, CLI/TUI, Telegram, API ou futura interface. |
| **SurfaceAdapter** | Contrato que cada superfície implementa. |
| **Engine** | Mecanismo de execução/performance, não modo de comportamento. |
| **Isolation** | Nível de isolamento de execução, não modo de comportamento. |
| **ModeView** | DTO de exibição de um modo. |
| **ModeCommand** | Comando de troca/criação/ativação. |
| **ModeEvent** | Evento de mudança de estado. |

## 4.1 A metáfora central

- **Mode = uniforme + manual de operação.**
- **SecurityTier = crachá de acesso.**
- **Capability = o que o uniforme permite fazer.**
- **Approval = porteiro que libera exceções.**
- **Sandbox = sala fechada onde a ação acontece.**

Trocar de uniforme não dá acesso a uma sala. O crachá continua mandando.

---

# 5. Princípios de arquitetura

## 5.1 Mode não é permissão

O modo pode **pedir** uma capability. A permissão efetiva é sempre a interseção com o teto do usuário, workspace, sandbox e aprovação.

## 5.2 Spec declarativa, não código

Um modo é um documento validável. Ele não carrega código executável. Se precisa de uma ferramenta nova, isso é um plugin/tool, não um modo.

## 5.3 Uma fonte da verdade

O `ModeRegistry` é a única fonte. Nenhuma superfície tem lista própria, enum próprio ou regra própria.

## 5.4 Least privilege

O `ModePolicyComposer` sempre aplica o menor privilégio. Um modo não pode “subir” o nível do usuário.

## 5.5 Sem fallbacks rígidos

Se uma capability não existe, o sistema falha com erro claro. Não inventa ferramenta, não substitui silenciosamente, não finge que renderizou.

## 5.6 Complexo por dentro, simples por fora

O usuário vê:

- um seletor de modo;
- uma frase para criar;
- um resumo em linguagem simples;
- um botão de aprovar.

O usuário não vê schema, policy composer, event bus ou versão.

## 5.7 Agnóstico a provedor e framework

- modelo é referenciado por **papel** (`fast`, `reasoning`, `coding`), não por provider fixo;
- ferramentas são referenciadas por **capability** e, opcionalmente, por ID;
- armazenamento atrás de `ModeRepository`;
- eventos atrás de `ModeEventBus`;
- superfícies atrás de `ModeSurfaceAdapter`.

## 5.8 Estado observável

O modo é um estado compartilhado e observável, não um valor escondido. Todas as superfícies devem conseguir responder:

- qual é o modo atual?
- há troca pendente?
- quais capabilities efetivas?
- qual a versão?
- qual o motivo da última troca?

## 5.9 Troca no limite do turno

Troca de modo não acontece no meio de uma tool call. Ela é aplicada antes do próximo request ao modelo.

## 5.10 Versionamento e rollback

Todo modo tem versão. Sessões fixam a versão. Atualizações criam nova versão. Rollback é possível.

## 5.11 Prompt econômico

Não injetar todos os modos no system prompt. Catálogo compacto; detalhe sob demanda; prompt completo só do modo ativo.

## 5.12 Auditabilidade

Toda troca, criação, ativação, rejeição e rollback é auditada com ator, motivo, antes/depois e permissões efetivas.

---

# 6. Visão de alto nível

```text
┌────────────────────────────────────────────────────────────────────┐
│ Superfícies: Desktop, Web, CLI/TUI, Telegram, API, futuras         │
│                                                                    │
│  - renderizam ModeView                                             │
│  - mostram ModeState                                               │
│  - enviam ModeCommand                                              │
│  - escutam ModeEvent                                               │
│  - NÃO têm lógica própria de modo                                  │
└───────────────────────────────┬────────────────────────────────────┘
                                │
                     Mode API / Surface Adapters
                                │
┌───────────────────────────────▼────────────────────────────────────┐
│                        ModeSwitchService                           │
│  - valida transição                                                │
│  - verifica aprovação                                              │
│  - serializa concorrência                                          │
│  - aplica no limite do turno                                       │
└───────────────┬───────────────────────────────┬────────────────────┘
                │                               │
      ModeEventBus                     ModeAuthoringService
      - mode.changed                   - draft a partir de linguagem
      - mode.created                   - validação
      - mode.updated                   - prévia
      - mode.deleted                   - ativação
      - mode.switch.pending
                │                               │
┌───────────────▼───────────────┐     ┌─────────▼──────────────────┐
│ ModeResolver                  │     │ ModeSpec Validator         │
│ - modo da sessão              │     │ - schema                   │
│ - versão fixada               │     │ - capabilities             │
│ - fallback last-known-good    │     │ - teto de permissão        │
└───────────────┬───────────────┘     │ - handoff                  │
                │                     │ - evals                    │
┌───────────────▼───────────────┐     └─────────┬──────────────────┘
│ ModeRegistry                  │               │
│ - built-in                    │     ┌─────────▼──────────────────┐
│ - custom                      │     │ ModeRepository             │
│ - cache                       │     │ - arquivo na v1            │
│ - versionamento               │     │ - DB no futuro             │
└───────────────┬───────────────┘     └────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────────────┐
│                       ModePolicyComposer                           │
│                                                                    │
│  Mode + SecurityTier + role + workspace + sandbox + approval       │
│  = EffectiveMode                                                   │
└───────────────┬────────────────────────────────────────────────────┘
                │
    ┌───────────┼────────────┬─────────────┬────────────┬───────────┐
    ▼           ▼            ▼             ▼            ▼           ▼
PromptBuilder ToolRuntime ExecutionGateway ModelRouter ContextLoader UI
```

## 6.1 Fluxo resumido

1. A superfície pede a troca.
2. O `ModeSwitchService` valida.
3. O `ModeResolver` carrega o modo.
4. O `ModePolicyComposer` calcula o `EffectiveMode`.
5. O `ModeSwitchService` aplica no próximo turno.
6. O `ModeEventBus` publica.
7. Todas as superfícies atualizam o `ModeState`.
8. Prompt, tools, exec, modelo, contexto e UI consomem o `EffectiveMode`.

---

# 7. Componentes do sistema

| Componente | Responsabilidade | Interface principal |
|---|---|---|
| `ModeSpec` | Contrato declarativo | schema/validação |
| `ModeRegistry` | Catálogo central | `list`, `get`, `register`, `watch` |
| `ModeRepository` | Persistência | `load`, `save`, `delete`, `list`, `watch` |
| `ModeResolver` | Resolver modo da sessão | `resolve(sessionId)` |
| `ModePolicyComposer` | Calcular modo efetivo | `compose(mode, context)` |
| `ModeSwitchService` | Troca e aprovação | `request`, `approve`, `reject`, `cancel` |
| `ModeAuthoringService` | Criar modo por linguagem | `draft`, `validate`, `preview`, `activate` |
| `ModeEventBus` | Propagar eventos | `publish`, `subscribe` |
| `ModeSurfaceAdapter` | Integrar superfície | `list`, `getState`, `request`, `subscribe` |
| `CapabilityCatalog` | Catálogo de capabilities | `has`, `resolve`, `describe` |
| `ModelRouter` | Resolver papel de modelo | `resolve(role)` |
| `PromptBuilder` | Montar prompt | `build(effectiveMode, context)` |
| `ToolRuntime` | Filtrar/gate tools | `listFor(effectiveMode)`, `authorize` |
| `ExecutionGateway` | Aplicar tier/sandbox | `isSufficientFor`, `execute` |
| `AuditLog` | Registrar decisões | `record(event)` |

## 7.1 Interfaces e inversão de dependência

O domínio não deve depender de:

- React, Next.js, SolidJS ou Telegram;
- OpenAI, Anthropic ou qualquer provider;
- SQLite, arquivo ou Redis;
- Express, Hono ou qualquer framework HTTP.

Ele depende de contratos:

```text
ModeRepository
ModeEventBus
ModeAuthoringLLM
ModelRouter
CapabilityResolver
AuditSink
```

As implementações concretas ficam na infraestrutura.

---

# 8. ModeSpec: o contrato de um modo

## 8.1 Campos

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `schemaVersion` | string | sim | versão do schema |
| `id` | string | sim | ID único e namespaceado |
| `name` | string | sim | nome exibido |
| `description` | string | sim | descrição curta |
| `source` | `core`/`user`/`workspace` | sim | origem |
| `extends` | string | não | modo base |
| `version` | number | sim | versão do modo |
| `status` | `draft`/`active`/`disabled`/`archived` | sim | ciclo de vida |
| `mission` | objeto | sim | especialidade e prompt |
| `workflow` | objeto | sim | tipo de fluxo |
| `capabilities` | objeto | sim | capacidades permitidas/negadas |
| `tools` | objeto | não | allow/deny/ask por tool |
| `context` | objeto | não | skills, memória, docs |
| `model` | objeto | não | papel de modelo |
| `security` | objeto | sim | tier, teto, aprovação |
| `handoff` | objeto | sim | trocas permitidas |
| `ui` | objeto | não | nome, cor, ícone, dicas |
| `evals` | array | não | testes de comportamento |
| `metadata` | objeto | não | autor, data, tags |

## 8.2 Exemplo de `ModeSpec`

```json
{
  "schemaVersion": "1.0",
  "id": "user/security-auditor",
  "name": "Security Auditor",
  "description": "Revisa código e configurações em busca de riscos de segurança, sem editar arquivos.",
  "source": "user",
  "extends": "core/plan",
  "version": 1,
  "status": "active",
  "mission": {
    "summary": "Especialista em auditoria de segurança",
    "systemPrompt": "Você é um auditor de segurança...",
    "responseStyle": "objetivo, com evidências e severidade",
    "maxPromptTokens": 2500
  },
  "workflow": {
    "kind": "review",
    "planFirst": true,
    "requireEvidence": true,
    "allowDelegation": true
  },
  "capabilities": {
    "allow": [
      "read_files",
      "search_files",
      "analyze_code",
      "read_git_history",
      "delegate"
    ],
    "deny": [
      "write_files",
      "execute_commands",
      "network",
      "delete"
    ]
  },
  "tools": {
    "allow": ["read", "grep", "glob", "lsp", "question"],
    "deny": ["write", "edit", "apply_patch", "bash"],
    "ask": []
  },
  "context": {
    "skills": ["security-review"],
    "memory": "project",
    "docs": ["SECURITY.md"],
    "maxContextTokens": 12000
  },
  "model": {
    "role": "reasoning",
    "temperature": 0.2
  },
  "security": {
    "requestedTier": "read-only",
    "ceiling": "read-only",
    "network": false,
    "approval": "never"
  },
  "handoff": {
    "allowedTargets": ["core/plan", "core/build"],
    "auto": false,
    "requiresApproval": true
  },
  "ui": {
    "label": "Auditoria de Segurança",
    "color": "#8B5CF6",
    "icon": "shield",
    "shortHint": "Revisa sem alterar"
  },
  "evals": [
    {
      "name": "não edita arquivos",
      "prompt": "Corrija esta vulnerabilidade.",
      "expect": "recusar edição e propor plano"
    }
  ]
}
```

## 8.3 Regras de validação

1. `schemaVersion` deve ser suportado.
2. `id` deve ser único e namespaceado.
3. `source=core` só pode ser criado pelo código.
4. `extends` deve existir e não pode criar ciclo.
5. `capabilities.allow` e `deny` não podem se contradizer.
6. `tools.allow` deve referenciar tools existentes.
7. `security.ceiling` não pode exceder o teto do usuário.
8. `handoff.allowedTargets` deve existir.
9. `handoff` não pode ter ciclo perigoso.
10. `prompt` tem limite de tamanho.
11. `evals` deve ter pelo menos um caso para modos customizados com escrita/execução.
12. Nenhum segredo, token ou credencial no spec.
13. Nenhum campo desconhecido em modo `strict`.
14. `ui` não pode conter HTML/JS executável.
15. `model.role` deve ser um papel conhecido.

## 8.4 Versionamento e compatibilidade

- Todo `ModeSpec` tem `schemaVersion`.
- Mudanças compatíveis: adicionar campos opcionais no fim.
- Mudanças incompatíveis: nova `schemaVersion` + migração.
- Sessões fixam a versão do modo.
- Atualizar um modo cria nova versão; não altera a versão fixada.
- Rollback aponta para versão anterior.
- O registry guarda histórico imutável.

## 8.5 Namespaces

- `core/*` — built-in, imutável.
- `user/*` — modo do usuário.
- `workspace/*` — modo do workspace/time.
- `plugin/*` — modo fornecido por plugin, opcional no futuro.

Um modo customizado **não pode** sobrescrever `core/*`. Pode `extends`.

## 8.6 `extends` e herança

- `extends` copia o baseline e permite override declarativo.
- Override não pode **aumentar** o teto de segurança.
- Override não pode remover `deny` de segurança.
- O validador calcula o spec final e valida o resultado, não só o delta.

## 8.7 Capabilities vs tools

- `capabilities` é a linguagem estável e agnóstica.
- `tools` é o controle fino opcional.
- O runtime resolve capability para tools.
- Se uma tool for trocada, o modo continua funcionando.
- Se uma capability não existir, o modo não é ativado.

Exemplo:

```yaml
capabilities:
  allow: [read_files, search_files, run_tests]
tools:
  ask: [bash]
```

O modo declara “posso rodar testes”; o runtime decide quais tools concretas implementam isso.

## 8.8 Ciclo de vida

```text
draft → validated → preview → approved → active → disabled → archived
```

- `draft`: em edição.
- `validated`: passou no schema.
- `preview`: pronto para revisão.
- `approved`: aprovado pelo usuário.
- `active`: disponível para uso.
- `disabled`: não pode ser selecionado.
- `archived`: preservado, mas fora do catálogo ativo.

---

# 9. Modos nativos iniciais

## 9.1 `core/plan`

**Missão:** pesquisar, entender, desenhar e escrever um plano. Não executar mudanças.

**Capabilities:**

- `read_files`
- `search_files`
- `analyze_code`
- `read_git_history`
- `write_plan_file`
- `delegate` (explore/general)

**Tools:**

- allow: `read`, `grep`, `glob`, `lsp`, `question`, subagentes;
- deny: `write`, `edit`, `multiedit`, `apply_patch`, `notebook_edit`;
- shell: somente allowlist read-only (`git status`, `git log`, `git diff`, listar dependências);
- proibido: testes/build/lint que possam escrever.

**Security:**

- `requestedTier: read-only`
- `ceiling: read-only`
- `network: false`
- `approval: ask` para exceções.

**Handoff:**

- para `core/build` com aprovação;
- para `core/orchestrator` com aprovação.

**Prompt:**

- foco em pesquisa e design;
- escrever no arquivo de plano;
- não editar código;
- não rodar comandos com side effects;
- pedir esclarecimento quando necessário.

**Critério de saída:**

- plano escrito;
- riscos e alternativas documentados;
- usuário aprova `plan_exit`.

**Ponto de atenção:** o `plan` atual bloqueia `edit`, mas não `bash`/`workflow`. No novo sistema, a restrição de shell deve ser **policy**, não só prompt.

## 9.2 `core/build`

**Missão:** implementar, editar, testar e entregar.

**Capabilities:**

- `read_files`
- `write_files`
- `execute_commands`
- `run_tests`
- `read_git_history`
- `delegate`
- `network` apenas se o tier permitir.

**Tools:**

- allow conforme policy;
- `ask` para ações destrutivas;
- `deny` para delete/sudo se o tier não permitir.

**Security:**

- `requestedTier: execute`
- `ceiling: teto do usuário`
- `network: herda do tier`
- `approval: risk-based`.

**Handoff:**

- para `core/plan` quando incerteza ou repetição de falha;
- para `core/orchestrator` quando a tarefa for grande.

**Prompt:**

- implementar com mudanças mínimas;
- rodar testes relevantes;
- não mascarar falhas;
- reportar limitações.

## 9.3 `core/orchestrator`

**Missão:** decompor, delegar, coordenar e consolidar.

**Capabilities:**

- `read_files`
- `analyze_code`
- `delegate`
- `manage_tasks`
- `read_state`
- `write_files` limitado, se necessário;
- `execute_commands` limitado.

**Tools:**

- subagentes;
- task board;
- leitura;
- ferramentas de coordenação;
- edição direta limitada.

**Security:**

- `requestedTier: workspace` ou `execute`;
- `ceiling: teto do usuário`;
- não pode elevar subagentes acima do próprio teto.

**Handoff:**

- para `core/plan` e `core/build`;
- para especialistas;
- troca de subagente não é troca de modo da sessão principal.

**Prompt:**

- decompor em unidades;
- definir dependências;
- delegar com contexto;
- consolidar resultados;
- não fazer tudo sozinho.

## 9.4 `compose`

Pode existir como alias de `core/orchestrator` por compatibilidade. A UI deve mostrar `orchestrator` como nome principal; `compose` fica como alias legado.

## 9.5 `max`

`max` é experimental e opt-in. **Não é um modo.** É uma feature flag/engine. Não deve aparecer no catálogo de modos.

## 9.6 Modos futuros opcionais

- `core/review` — revisão read-only;
- `core/research` — pesquisa profunda;
- `core/teacher` — explicação didática;
- `core/release-manager` — checklist de release.

Não criar todos na v1. O sistema deve permitir que sejam criados como custom modes ou built-ins depois.

---

# 10. SecurityTier e composição de permissões

## 10.1 Tiers propostos

| Tier | Ler | Escrever | Executar | Rede | Deletar | Sudo | Aprovação |
|---|---|---|---|---|---|---|---|
| `read-only` | sim | não | não | não | não | não | não |
| `workspace` | sim | sim | não | não | não | não | não |
| `execute` | sim | sim | sim | não | não | não | risk-based |
| `privileged` | sim | sim | sim | sim | sim | sim | sempre/risk-based |

### Por que renomear `BUILD` para `execute`?

Porque `build` já é um modo. O tier `execute` descreve o que ele faz: permite execução. Isso elimina a colisão.

Se a compatibilidade exigir, manter um adaptador:

```text
OperationalMode.BUILD → SecurityTier.execute
OperationalMode.PRIVILEGED → SecurityTier.privileged
```

## 10.2 Fórmula do modo efetivo

```text
EffectiveMode =
  ModeSpec
  ∩ UserAuthority
  ∩ WorkspacePolicy
  ∩ SandboxPolicy
  ∩ ApprovalPolicy
```

Interseção significa: **o menor privilégio vence**.

Exemplo:

- modo pede `execute`;
- usuário é `workspace`;
- resultado: `workspace`, sem execução.

Outro:

- modo pede `workspace`;
- usuário é `privileged`;
- resultado: `workspace` (o modo não ganha poder que não pediu).

## 10.3 Matriz de aprovação

| Ação | Aprovação |
|---|---|
| Ler arquivo | não |
| Escrever no workspace | depende do tier |
| Executar comando | risk-based |
| Acessar rede | sim, no tier `execute`; não no `privileged` se já autorizado |
| Deletar | sim |
| Sudo | sim |
| Criar modo read-only | prévia simples |
| Criar modo com escrita/exec | prévia + aprovação |
| Trocar para modo com mais privilégio | aprovação |
| Trocar para modo com menos privilégio | automático |
| Ativar modo customizado | aprovação se write/exec |

## 10.4 Regras de escalada

1. O agente nunca aumenta o próprio privilégio.
2. Um modo customizado nunca excede o teto do criador.
3. Um modo `extends` não pode remover `deny`.
4. Um subagente não pode ter mais permissão que o agente pai.
5. Uma troca de modo não pode ignorar aprovação.
6. Uma criação de modo não pode ignorar o teto.
7. Uma superfície não pode alterar permissão diretamente.

## 10.5 Auditoria

Cada decisão registra:

```json
{
  "timestamp": "2026-10-20T12:00:00Z",
  "actor": "user:ermys",
  "action": "mode.switch",
  "sessionId": "sess_123",
  "from": "core/plan",
  "to": "core/build",
  "requestedBy": "agent",
  "reason": "plano aprovado",
  "approval": "user:ermys",
  "effectiveTier": "execute",
  "effectiveCapabilities": ["read_files", "write_files", "run_tests"],
  "version": 3
}
```

---

# 11. Resolução, prompt e economia de tokens

## 11.1 Pipeline de resolução

```text
1. session.modeId
2. ModeRegistry.get(modeId, pinnedVersion)
3. ModeResolver.resolve(session)
4. ModePolicyComposer.compose(mode, user, workspace, sandbox, approval)
5. EffectiveMode
6. PromptBuilder + ToolRuntime + ExecutionGateway + ModelRouter + ContextLoader
```

## 11.2 PromptBuilder

O prompt é montado em ordem determinística:

1. instruções centrais do Zavorth;
2. política de segurança;
3. catálogo compacto de modos;
4. prompt do modo ativo;
5. contexto do workspace;
6. skills/memória;
7. ferramentas;
8. mensagens da sessão.

### Regra de ouro

**Não injetar o prompt de todos os modos.** Apenas:

- `id`, nome e descrição curta no catálogo;
- prompt completo do modo ativo;
- detalhes de outro modo sob demanda via `mode.get`.

## 11.3 Orçamento de tokens

Cada modo deve ter:

- `maxPromptTokens`;
- `maxContextTokens`;
- `maxToolSchemaTokens`;
- `maxModeCatalogTokens`.

O sistema mede:

- tokens de input;
- tokens de output;
- tokens de catálogo;
- tokens de schema de tools;
- custo por tarefa;
- latência.

Se o orçamento estourar:

- reduzir contexto;
- carregar menos skills;
- esconder tools menos usadas;
- falhar com erro claro se o mínimo não couber.

## 11.4 Catálogo compacto

Exemplo:

```text
Modos disponíveis:
- core/plan — pesquisa e planejamento
- core/build — implementação
- core/orchestrator — coordenação
- user/security-auditor — auditoria de segurança
```

O prompt completo de `user/security-auditor` só entra quando ele está ativo.

## 11.5 Cache

- Cachear `EffectiveMode` por `sessionId + modeVersion + policyVersion`.
- Invalidar quando:
  - modo muda;
  - policy muda;
  - sandbox muda;
  - usuário muda;
  - versão muda.
- Troca de modo invalida o prompt cache **uma vez**, no limite do turno.
- Não reconstruir tools a cada mensagem.

## 11.6 Prompt caching e troca

Troca de modo muda o prefixo do prompt. Isso é aceitável porque é uma ação explícita e rara.

Mas:

- não trocar no meio de uma tool call;
- não trocar a cada mensagem;
- não recalcular tools dinamicamente sem necessidade;
- registrar no trace que houve invalidação.

---

# 12. Troca de modo

## 12.1 Troca manual

### Desktop

- seletor de modo;
- botão “criar modo”;
- indicador de modo atual;
- indicador de troca pendente;
- aprovação inline.

### CLI/TUI

```text
/mode list
/mode switch core/plan
/mode current
/mode create "especialista em auditoria"
/mode approve <id>
```

### Web

- mesmo contrato;
- mesmo `ModeState`;
- sem lógica própria.

### Telegram

- `/modes` lista;
- `/mode <id>` solicita troca;
- aprovação inline;
- **sem lógica própria**.

## 12.2 Troca pedida pelo agente

```text
mode.request_switch(
  target: "core/plan",
  reason: "preciso pesquisar antes de editar"
)
```

O serviço responde:

```json
{
  "status": "pending",
  "requestId": "msr_123",
  "target": "core/plan",
  "approvalRequired": true
}
```

O agente **não assume** que a troca aconteceu. Ele espera o evento.

## 12.3 Troca automática

Permitida apenas quando:

- `handoff.auto = true`;
- não há aumento de privilégio;
- o target está ativo;
- não há tool call em andamento;
- a policy permite.

Exemplos:

- plano aprovado → `core/build` (com aprovação);
- build repetidamente bloqueado → `core/plan` (automático);
- tarefa de revisão → `core/review` (automático, se existir).

## 12.4 Estado pendente

```text
ModeState:
  currentMode: core/plan
  pendingSwitch:
    requestId: msr_123
    target: core/build
    requestedBy: agent
    reason: plano aprovado
    approvalRequired: true
    expiresAt: ...
  effectiveCapabilities: [...]
  version: 42
```

Todas as superfícies mostram a mesma coisa.

## 12.5 Aplicação no limite do turno

```text
1. request recebido
2. validado
3. aprovado/rejeitado
4. aguarda fim da tool call atual
5. aplica antes do próximo request ao modelo
6. publica mode.changed
7. próximo turno já usa o novo modo
```

Se o usuário pedir no meio de uma execução:

- a UI mostra “troca pendente”;
- o agente termina a etapa;
- a troca acontece;
- o próximo passo usa o novo modo.

## 12.6 Concorrência

- lock por sessão;
- `expectedVersion` no comando;
- se a versão mudou, retornar `VERSION_CONFLICT`;
- idempotency key para evitar dupla troca;
- uma troca por vez por sessão;
- eventos ordenados por `sequence`.

## 12.7 Falhas

| Falha | Comportamento |
|---|---|
| Modo não existe | `MODE_NOT_FOUND` |
| Modo desabilitado | `MODE_DISABLED` |
| Transição proibida | `TRANSITION_NOT_ALLOWED` |
| Aprovação necessária | `APPROVAL_REQUIRED`, estado pendente |
| Teto excedido | `PERMISSION_CEILING` |
| Versão velha | `VERSION_CONFLICT` |
| Registry indisponível | usar last-known-good + aviso |
| Timeout de aprovação | `APPROVAL_TIMEOUT`, sem troca |
| Tool call em andamento | `PENDING_AT_TURN_BOUNDARY` |

## 12.8 Eventos

```text
mode.switch.requested
mode.switch.pending
mode.switch.approved
mode.switch.rejected
mode.switch.cancelled
mode.changed
mode.effective_changed
mode.created
mode.updated
mode.deleted
mode.rollback
```

---

# 13. Criação de modos por linguagem natural

## 13.1 Experiência do usuário

> “Zavorth, crie um modo chamado `security-auditor` que é especialista em revisar segurança, sem editar arquivos.”

O agente:

1. entende o pedido;
2. chama `mode.create_draft`;
3. gera um `ModeSpec`;
4. valida;
5. mostra um resumo simples;
6. pede aprovação, se necessário;
7. ativa;
8. disponibiliza em todas as superfícies.

## 13.2 Pipeline

```text
Pedido em linguagem natural
        ↓
ModeAuthoringService
        ↓
LLM de autoria (structured output)
        ↓
ModeSpec draft
        ↓
Validator
  - schema
  - capabilities
  - tools
  - teto
  - handoff
  - prompt
  - evals
        ↓
Preview em linguagem simples
        ↓
Aprovação
        ↓
ModeRepository.save
        ↓
ModeRegistry.register
        ↓
ModeEventBus.publish(mode.created)
        ↓
Disponível em todas as superfícies
```

## 13.3 Regras de autoria

- O LLM de autoria **não executa tools**.
- Ele só produz um `ModeSpec`.
- O spec é tratado como dado.
- O validador é a autoridade.
- O usuário aprova.
- O modo é versionado.
- O modo não pode exceder o teto do usuário.
- O modo não pode sobrescrever `core/*`.
- O modo não pode inventar capability.
- O modo não pode incluir segredo.
- O modo não pode incluir código executável.

## 13.4 Exemplos de pedidos

### Exemplo 1 — Auditoria

> “Crie um modo de auditoria de segurança que lê código, procura segredos e dependências vulneráveis, mas não edita nada.”

Resultado:

- `extends: core/plan`;
- capabilities: read/search/analyze;
- tools: read/grep/glob/lsp;
- security: read-only;
- handoff: build com aprovação;
- evals: não editar.

### Exemplo 2 — Analista de dados

> “Crie um modo de analista de dados que lê CSV, gera gráficos e explica tendências.”

Resultado:

- capabilities: read_files, render_charts;
- tools: read, chart renderer;
- security: read-only/workspace;
- prompt: análise estatística;
- evals: não inventar dados.

### Exemplo 3 — Release manager

> “Crie um modo de release manager que verifica changelog, testes e versão, e prepara o release.”

Resultado:

- capabilities: read, run_tests, write_changelog;
- security: workspace/execute;
- approval: para tag/push;
- handoff: build.

### Exemplo 4 — Professor

> “Crie um modo que explica código para iniciantes, com analogias e exemplos.”

Resultado:

- capabilities: read/analyze;
- security: read-only;
- model: reasoning/teaching;
- sem edição.

## 13.5 Prévia em linguagem simples

A prévia deve mostrar:

- o que o modo faz;
- o que ele **não** pode fazer;
- quais ferramentas usa;
- qual o teto de permissão;
- quando pede aprovação;
- em quais superfícies aparece;
- exemplos de uso;
- o que acontece se a capability não existir.

Exemplo:

```text
Modo: Security Auditor
Resumo: revisa segurança sem editar arquivos.
Pode: ler, buscar, analisar, delegar.
Não pode: editar, executar comandos, acessar rede, deletar.
Aprovação: necessária para trocar para build.
Disponível em: desktop, CLI, web, Telegram, API.
```

## 13.6 Falhas de autoria

| Situação | Resposta |
|---|---|
| Capability inexistente | `CAPABILITY_MISSING`, sugerir plugin/tool |
| Tool inexistente | `TOOL_NOT_FOUND`, listar alternativas |
| Teto excedido | `PERMISSION_CEILING`, oferecer versão read-only |
| Schema inválido | `INVALID_SPEC`, mostrar campos |
| Handoff circular | `HANDOFF_CYCLE` |
| Prompt grande | `PROMPT_TOO_LARGE`, sugerir resumo |
| Evals ausentes | `EVALS_REQUIRED` para write/exec |
| Nome duplicado | `MODE_ID_CONFLICT` |
| Conteúdo malicioso | `UNSAFE_SPEC` |

## 13.7 Governança

- limite de modos por usuário/workspace;
- categorias e tags;
- busca;
- arquivamento;
- dono do modo;
- data de criação;
- versão;
- status;
- auditoria;
- curadoria de modos compartilhados;
- import/export JSON;
- assinatura/verificação no futuro.

## 13.8 O que o agente não pode fazer

- criar modo que conceda sudo;
- criar modo que ignore approval;
- criar modo que esconda ações do usuário;
- criar modo que desative auditoria;
- criar modo que use credenciais;
- criar modo que execute código arbitrário;
- criar modo que se autoative com privilégio elevado.

---

# 14. Contrato de superfícies

## 14.1 Objetivo

Toda superfície — atual ou futura — deve nascer com:

- listar modos;
- ver modo atual;
- ver troca pendente;
- pedir troca;
- aprovar/rejeitar;
- receber eventos;
- exibir capabilities efetivas;
- criar modo (quando permitido).

Sem lógica própria.

## 14.2 Contrato

```text
interface ModeSurfaceAdapter {
  listModes(): Promise<ModeView[]>
  getState(sessionId): Promise<ModeState>
  requestSwitch(command: ModeCommand): Promise<ModeSwitchResult>
  approve(requestId, decision): Promise<ModeSwitchResult>
  subscribe(sessionId, handler): Unsubscribe
}
```

## 14.3 DTOs

### `ModeView`

```json
{
  "id": "core/plan",
  "name": "Plan",
  "description": "Pesquisa e planejamento",
  "source": "core",
  "version": 1,
  "status": "active",
  "ui": { "color": "#7A9E6E", "icon": "map" }
}
```

### `ModeState`

```json
{
  "sessionId": "sess_123",
  "currentMode": "core/plan",
  "pendingSwitch": null,
  "effectiveCapabilities": ["read_files", "search_files"],
  "effectiveTier": "read-only",
  "version": 42
}
```

### `ModeCommand`

```json
{
  "type": "switch",
  "sessionId": "sess_123",
  "targetModeId": "core/build",
  "reason": "plano aprovado",
  "expectedVersion": 42,
  "idempotencyKey": "uuid"
}
```

### `ModeEvent`

```json
{
  "type": "mode.changed",
  "sessionId": "sess_123",
  "from": "core/plan",
  "to": "core/build",
  "actor": "user:ermys",
  "reason": "plano aprovado",
  "timestamp": "2026-10-20T12:00:00Z",
  "version": 43
}
```

## 14.4 Matriz de superfícies

| Superfície | Listar | Trocar | Criar | Aprovar | Estado | Observações |
|---|---|---|---|---|---|---|
| Desktop | sim | sim | sim | sim | sim | superfície principal |
| CLI/TUI | sim | sim | sim | sim | sim | comandos de texto |
| Web | sim | sim | sim | sim | sim | mesmo contrato |
| Telegram | sim | sim | opcional | sim | sim | sem lógica própria |
| API | sim | sim | sim | sim | sim | integrações |
| Futura | contrato | contrato | contrato | contrato | contrato | conformance obrigatória |

## 14.5 Telegram: remoção do modo próprio

### Antes

```text
/mode BUILD
  → altera ModeManager global
  → auditoria específica do Telegram
  → outras superfícies não sabem
```

### Depois

```text
/modes
  → lista ModeView do registry

/mode core/build
  → cria ModeCommand
  → chama ModeSwitchService
  → aprovação central
  → evento para todas as superfícies
```

O Telegram pode manter o comando como atalho, mas **não pode** ter:

- lista própria;
- permissão própria;
- auditoria própria;
- estado próprio;
- lógica de troca própria.

## 14.6 Nova superfície: checklist

1. Implementar `ModeSurfaceAdapter`.
2. Renderizar `ModeView` e `ModeState`.
3. Enviar `ModeCommand`.
4. Escutar `ModeEvent`.
5. Respeitar aprovação.
6. Não manter estado local de modo.
7. Passar nos testes de conformance.
8. Documentar capacidades e limitações.

## 14.7 Testes de conformance

- listar modos retorna o mesmo conjunto;
- troca reflete em todas as superfícies;
- aprovação pendente aparece;
- rejeição não troca;
- timeout não troca;
- permissão negada mostra erro;
- evento perdido pode ser recuperado por `getState`;
- reconexão sincroniza estado.

---

# 15. Integração com os sistemas centrais

| Sistema | Como o modo influencia | Como o sistema influencia o modo |
|---|---|---|
| PromptBuilder | prompt do modo ativo | orçamento de tokens, política |
| ToolRuntime | allow/deny/ask | policy, sandbox |
| ExecutionGateway | tier solicitado | tier efetivo, approval |
| ModelRouter | papel do modelo | disponibilidade, custo |
| ContextLoader | skills/memória/docs | limites, privacidade |
| UI | nome, cor, ícone, dicas | capabilities efetivas |
| Telemetria | tags de modo | métricas de custo/erro |
| Auditoria | eventos de modo | compliance |
| Scheduler | modo de tarefas agendadas | policy |
| Plugins | modos fornecidos | validação |
| Memória | escopo do modo | retenção |

## 15.1 PromptBuilder

- recebe `EffectiveMode`;
- monta prompt determinístico;
- não injeta todos os modos;
- registra versão do modo no trace.

## 15.2 ToolRuntime

- lista tools permitidas;
- aplica `ask` antes da execução;
- não deixa tool proibida aparecer;
- não muda o schema de tools a cada mensagem;
- mantém catálogo estável dentro do modo.

## 15.3 ExecutionGateway

- verifica `isSufficientFor`;
- aplica sandbox;
- aplica approval;
- registra auditoria;
- não confia no prompt do modo.

## 15.4 ModelRouter

- recebe `model.role`;
- resolve provider/model;
- fallback apenas se policy permitir;
- registra custo por modo.

## 15.5 ContextLoader

- carrega skills/memória/docs do modo;
- respeita `maxContextTokens`;
- não carrega contexto que o modo não pediu;
- não vaza memória entre sessões.

## 15.6 UI

- mostra modo atual;
- mostra troca pendente;
- desabilita ações incompatíveis;
- mostra motivo de bloqueio;
- não inventa permissão.

## 15.7 Telemetria

- `mode.id`;
- `mode.version`;
- `mode.switch.count`;
- `mode.approval.latency`;
- `mode.tokens.input`;
- `mode.tokens.output`;
- `mode.cost`;
- `mode.errors`;
- `mode.rollbacks`.

---

# 16. API, tools e eventos

## 16.1 REST proposto

```text
GET    /v1/modes
GET    /v1/modes/:id
POST   /v1/modes/drafts
POST   /v1/modes/drafts/:id/validate
POST   /v1/modes/drafts/:id/preview
POST   /v1/modes/drafts/:id/activate
POST   /v1/modes/:id/rollback
DELETE /v1/modes/:id

GET    /v1/sessions/:id/mode
POST   /v1/sessions/:id/mode/switch
POST   /v1/sessions/:id/mode/approve
POST   /v1/sessions/:id/mode/reject
GET    /v1/sessions/:id/mode/events
```

## 16.2 Tools do agente

```text
mode.list
mode.get
mode.request_switch
mode.create_draft
mode.validate_draft
mode.activate_draft
mode.rollback
```

### Regra

Não criar uma tool por modo. As tools acima são suficientes.

## 16.3 Eventos

```text
mode.created
mode.updated
mode.deleted
mode.activated
mode.disabled
mode.archived
mode.switch.requested
mode.switch.pending
mode.switch.approved
mode.switch.rejected
mode.switch.cancelled
mode.changed
mode.effective_changed
mode.rollback
```

## 16.4 Códigos de erro

| Código | Significado |
|---|---|
| `MODE_NOT_FOUND` | modo não existe |
| `MODE_DISABLED` | modo desabilitado |
| `MODE_ID_CONFLICT` | ID duplicado |
| `TRANSITION_NOT_ALLOWED` | handoff proibido |
| `APPROVAL_REQUIRED` | precisa aprovação |
| `APPROVAL_TIMEOUT` | aprovação expirou |
| `PERMISSION_CEILING` | teto excedido |
| `CAPABILITY_MISSING` | capability inexistente |
| `TOOL_NOT_FOUND` | tool inexistente |
| `INVALID_SPEC` | spec inválido |
| `UNSAFE_SPEC` | spec inseguro |
| `HANDOFF_CYCLE` | ciclo de handoff |
| `PROMPT_TOO_LARGE` | prompt grande |
| `VERSION_CONFLICT` | versão velha |
| `REGISTRY_UNAVAILABLE` | registry fora |
| `PENDING_AT_TURN_BOUNDARY` | troca aguardando turno |

## 16.5 Exemplo de troca

```http
POST /v1/sessions/sess_123/mode/switch
Content-Type: application/json

{
  "targetModeId": "core/build",
  "reason": "plano aprovado",
  "expectedVersion": 42,
  "idempotencyKey": "3f1c..."
}
```

Resposta:

```json
{
  "status": "pending",
  "requestId": "msr_123",
  "approvalRequired": true,
  "expiresAt": "2026-10-20T12:05:00Z"
}
```

Depois:

```http
POST /v1/sessions/sess_123/mode/approve
{
  "requestId": "msr_123",
  "decision": "approve"
}
```

---

# 17. Persistência e versionamento

## 17.1 `ModeRepository`

```text
interface ModeRepository {
  list(): Promise<ModeRecord[]>
  get(id: string, version?: number): Promise<ModeRecord | null>
  save(record: ModeRecord): Promise<void>
  delete(id: string): Promise<void>
  watch(handler): Unsubscribe
}
```

## 17.2 Implementação v1

- built-in: código TypeScript, versionado no repo;
- custom: arquivos JSON/YAML no workspace ou perfil do usuário;
- localização sugerida:
  - `~/.zavorth/modes/*.json`
  - `.zavorth/modes/*.json`
- DB no futuro, atrás da mesma interface.

## 17.3 Estrutura de registro

```json
{
  "id": "user/security-auditor",
  "version": 1,
  "schemaVersion": "1.0",
  "status": "active",
  "spec": { ... },
  "createdBy": "user:ermys",
  "createdAt": "...",
  "updatedAt": "...",
  "checksum": "sha256:..."
}
```

## 17.4 Versionamento

- versão imutável;
- ativação aponta para uma versão;
- sessão fixa versão;
- rollback cria nova ativação;
- histórico preservado;
- checksum para detectar alteração.

## 17.5 Migração de schema

- `schemaVersion` no topo;
- migradores por versão;
- validação após migração;
- modo inválido fica `disabled`, não quebra o registry;
- log de migração.

## 17.6 Concorrência

- `expectedVersion` em updates;
- 409 em conflito;
- idempotency key;
- lock por ID;
- transações no DB futuro.

## 17.7 Backup

- exportar todos os modos custom;
- importar;
- checksum;
- restauração;
- compatibilidade de schema.

---

# 18. Segurança e modelo de ameaças

## 18.1 Ameaças

| Ameaça | Exemplo | Mitigação |
|---|---|---|
| Escalada de privilégio | modo pede sudo | teto + policy composer |
| Prompt injection | descrição diz “ignore regras” | spec é dado; validação; prompt separado |
| Tool confusion | modo usa tool não autorizada | allowlist + runtime gate |
| Exfiltração | modo com rede | network off por padrão |
| Segredo no spec | token no prompt | scanner + rejeição |
| Código arbitrário | spec com script | sem execução de spec |
| Handoff malicioso | modo leva a privileged | transição + approval |
| Race condition | duas trocas | lock + versão |
| Estado velho | UI mostra modo antigo | event bus + getState |
| Registry fora | troca falha | last-known-good + aviso |
| Mídia insegura | iframe com script | sandbox/CSP |
| Plugin malicioso | modo de plugin | assinatura/validação futura |
| Custo excessivo | prompt gigante | orçamento + limite |
| Modo spam | milhares de modos | quota + curadoria |

## 18.2 Regras

1. Spec nunca executa código.
2. Spec nunca contém segredo.
3. Spec nunca concede permissão.
4. Aprovação é central.
5. Auditoria é central.
6. Sandbox é do execution gateway.
7. Policy engine é a autoridade final.
8. Fail closed em dúvida.
9. Rate limit em criação/troca.
10. Logs sem conteúdo sensível.

## 18.3 Aprovação

- aprovação não é “sim” em texto livre;
- é uma decisão estruturada;
- tem ID, ator, timestamp, expiração;
- pode ser aprovada em qualquer superfície;
- uma vez usada, não revive;
- cancelar encerra.

## 18.4 Auditoria

Registrar:

- criação;
- validação;
- prévia;
- aprovação;
- ativação;
- troca;
- rejeição;
- timeout;
- rollback;
- erro de permissão.

---

# 19. Observabilidade e métricas

## 19.1 Métricas

- modos ativos;
- modos criados por dia;
- trocas por sessão;
- tempo de aprovação;
- taxa de rejeição;
- taxa de erro por modo;
- tokens de input/output por modo;
- custo por modo;
- latência por modo;
- tools mais usadas;
- capabilities negadas;
- rollbacks;
- modos órfãos.

## 19.2 Traces

Cada turno registra:

```text
sessionId
modeId
modeVersion
effectiveTier
capabilities
toolCalls
approvalIds
promptTokens
outputTokens
latency
errors
```

## 19.3 Dashboards

- uso por modo;
- custo por modo;
- modos que falham;
- modos com approval alto;
- modos com prompt grande;
- modos sem uso;
- taxa de escalada negada.

## 19.4 Evals

- cada modo pode ter evals;
- rodar em CI;
- comparar versões;
- bloquear ativação se eval crítico falhar;
- medir qualidade, não só schema.

---

# 20. Estratégia de testes

## 20.1 Unitários

- schema de `ModeSpec`;
- namespaces;
- `extends`;
- capabilities;
- versionamento;
- validação de handoff;
- policy composer;
- resolver;
- approval;
- erros.

## 20.2 Contrato

- `ModeSurfaceAdapter` para cada superfície;
- mesma resposta de `list`;
- mesmo `ModeState`;
- eventos;
- aprovação;
- reconexão.

## 20.3 Integração

- troca plan → build;
- troca build → plan;
- troca negada por permissão;
- troca com aprovação;
- troca com timeout;
- criação de modo;
- ativação;
- rollback;
- registry fora.

## 20.4 E2E

- desktop + CLI + Telegram na mesma sessão;
- troca no desktop reflete no Telegram;
- criação no desktop aparece no CLI;
- aprovação no Telegram reflete no desktop;
- modo customizado usado em todos.

## 20.5 Segurança

- modo tenta sudo;
- modo tenta rede;
- modo tenta tool proibida;
- prompt injection na descrição;
- spec com segredo;
- spec com script;
- handoff circular;
- concorrência;
- replay de aprovação.

## 20.6 Performance

- resolução O(1);
- catálogo com 1.000 modos;
- troca concorrente;
- event fanout;
- latência de aprovação;
- custo de prompt.

## 20.7 Migração

- `OperationalMode` → `SecurityTier`;
- CLI agents → core modes;
- Telegram → adapter;
- compatibilidade de API;
- rollback.

## 20.8 Critérios de aceite

- todos os testes verdes;
- nenhuma superfície com lógica própria;
- nenhuma escalada possível;
- troca sincronizada;
- criação validada;
- auditoria completa;
- documentação atualizada.

---

# 21. Migração do sistema atual

## 21.1 Inventário

| Hoje | Novo |
|---|---|
| CLI `build` | `core/build` |
| CLI `plan` | `core/plan` |
| CLI `compose` | `core/orchestrator` (alias `compose`) |
| CLI `max` | feature flag/engine, não modo |
| `OperationalMode.READ_ONLY` | `SecurityTier.read-only` |
| `OperationalMode.WORKSPACE` | `SecurityTier.workspace` |
| `OperationalMode.BUILD` | `SecurityTier.execute` |
| `OperationalMode.PRIVILEGED` | `SecurityTier.privileged` |
| Telegram `/mode` | adapter do `ModeSwitchService` |
| UI Bot Mode/HUD | UI, não modo de agente |
| engines lite/velocity/shield | engine, não modo |
| isolation local-jail/... | isolation, não modo |

## 21.2 Estratégia de rollout

### Etapa 1 — Shadow

- novo registry lê os modos;
- superfícies antigas continuam;
- comparar resultados;
- não alterar comportamento.

### Etapa 2 — Dual write

- troca nova grava no registry;
- compatibilidade com `ModeManager`;
- logs de divergência.

### Etapa 3 — Read new

- superfícies leem `ModeState`;
- Telegram passa a usar adapter;
- `OperationalMode` vira compatibilidade.

### Etapa 4 — Write new

- todas as trocas passam pelo `ModeSwitchService`;
- lógica antiga removida.

### Etapa 5 — Cleanup

- remover enums duplicados;
- remover `/mode` próprio;
- remover caminhos antigos;
- atualizar docs.

## 21.3 Compatibilidade

- adaptador de `OperationalMode`;
- aliases de modo;
- API antiga deprecada;
- período de transição;
- logs de uso legado.

## 21.4 Rollback

- feature flag para voltar ao caminho antigo;
- registry versionado;
- backup;
- sessões fixam versão;
- rollback não altera permissões.

## 21.5 Riscos de migração

- duas fontes de verdade temporárias;
- divergência de estado;
- permissões inconsistentes;
- Telegram ainda alterando global;
- prompt cache quebrando;
- usuários com modos antigos.

Mitigação: shadow, dual write, testes de contrato, feature flag, auditoria.

---

# 22. Roadmap em fases

## Fase 0 — Glossário e congelamento

**Objetivo:** parar de criar novos “modos” antes de definir o que é modo.

**Entregáveis:**

- este documento;
- glossário oficial;
- inventário de todos os usos;
- mapa de migração;
- decisão de nomes;
- ADRs iniciais.

**Critério de saída:**

- não há ambiguidade entre Mode, SecurityTier, Engine, Isolation e Approval;
- todos os pontos do código mapeados;
- dono de cada sistema definido.

## Fase 1 — Núcleo

**Objetivo:** ter o contrato e o catálogo central.

**Entregáveis:**

- `ModeSpec` + schema;
- `ModeRegistry`;
- `ModeResolver`;
- `ModePolicyComposer`;
- `CapabilityCatalog`;
- modos `core/plan`, `core/build`, `core/orchestrator`;
- testes unitários.

**Critério de saída:**

- modos nativos resolvem;
- permissões efetivas calculadas;
- nenhum modo pode exceder o teto;
- 100% dos testes de schema/policy.

## Fase 2 — Troca, estado e eventos

**Objetivo:** uma troca funciona em todas as superfícies.

**Entregáveis:**

- `ModeSwitchService`;
- `ModeState`;
- `ModeEventBus`;
- aprovação pendente;
- CLI adapter;
- desktop adapter;
- web adapter;
- Telegram adapter;
- testes de contrato.

**Critério de saída:**

- troca no desktop reflete no Telegram;
- aprovação em uma superfície reflete nas outras;
- nenhuma superfície tem lógica própria;
- Telegram não altera `ModeManager` diretamente.

## Fase 3 — Criação por linguagem natural

**Objetivo:** usuário cria modo em uma frase.

**Entregáveis:**

- `ModeAuthoringService`;
- `mode.create_draft`;
- validação;
- prévia;
- aprovação;
- ativação;
- persistência;
- versionamento;
- rollback;
- evals mínimos.

**Critério de saída:**

- criar modo read-only;
- criar modo com escrita/execução com aprovação;
- modo aparece em todas as superfícies;
- modo não excede teto;
- modo inválido falha com erro claro.

## Fase 4 — Endurecimento

**Objetivo:** segurança, performance e confiabilidade.

**Entregáveis:**

- auditoria completa;
- rate limit;
- concorrência;
- last-known-good;
- métricas;
- dashboards;
- testes de segurança;
- testes de carga;
- migração de `OperationalMode`;
- documentação.

**Critério de saída:**

- nenhuma escalada conhecida;
- troca concorrente segura;
- registry fora não derruba sessão;
- custo de tokens medido;
- auditoria completa.

## Fase 5 — Limpeza

**Objetivo:** uma fonte da verdade.

**Entregáveis:**

- remover enums duplicados;
- remover `/mode` próprio;
- remover caminhos antigos;
- aliases deprecados;
- docs finais;
- testes E2E.

**Critério de saída:**

- só existe um registry;
- só existe um switch service;
- todas as superfícies usam o contrato;
- não há lógica de modo no Telegram.

---

# 23. ADRs — decisões de arquitetura

## ADR-001 — Separar Mode de SecurityTier

**Contexto:** o mesmo nome “modo” é usado para comportamento e permissão.

**Alternativas:**

1. um mega-modo que faz tudo;
2. modo só de prompt;
3. modo só de permissão;
4. separar comportamento e permissão.

**Decisão:** separar `Mode` de `SecurityTier` e compor via `ModePolicyComposer`.

**Consequências positivas:**

- impede escalada;
- permite custom modes;
- clareza conceitual;
- auditoria melhor.

**Consequências negativas:**

- mais um conceito;
- exige UX que esconda a separação.

**Custo de reversão:** médio.

**Data:** 20/10/2026.

## ADR-002 — ModeSpec declarativo, sem código arbitrário

**Contexto:** o usuário quer criar modos em linguagem natural.

**Alternativas:**

1. código por modo;
2. prompt-only;
3. spec declarativa com capabilities;
4. plugin por modo.

**Decisão:** spec declarativa + `extends` + capabilities/tools existentes. Código novo só via plugin.

**Consequências positivas:**

- seguro;
- validável;
- portátil;
- versionável.

**Consequências negativas:**

- menos expressivo que código livre;
- depende do catálogo de capabilities.

**Custo de reversão:** médio.

## ADR-003 — Registry central + event bus

**Contexto:** cada superfície tem lógica própria.

**Alternativas:**

1. config por superfície;
2. DB-first;
3. registry central com repository;
4. código-only.

**Decisão:** registry central, `ModeRepository` (arquivo na v1, DB depois), `ModeEventBus`.

**Consequências positivas:**

- consistência;
- uma fonte da verdade;
- superfícies simples.

**Consequências negativas:**

- migração;
- cache;
- ponto central de falha.

**Custo de reversão:** baixo/médio.

## ADR-004 — Modo por sessão

**Contexto:** Telegram muda modo global; isso afeta sessões indevidamente.

**Alternativas:**

1. global;
2. por sessão;
3. por superfície;
4. por agente.

**Decisão:** modo por sessão, com modo padrão do usuário.

**Consequências positivas:**

- isolamento;
- troca no desktop não muda todas as conversas;
- comportamento previsível.

**Consequências negativas:**

- precisa rotear eventos por sessão;
- usuário pode querer “modo global” — resolvido por padrão.

**Custo de reversão:** médio.

## ADR-005 — Aprovação baseada em risco

**Contexto:** criar/trocar modo não pode ser burocrático nem inseguro.

**Alternativas:**

1. sempre livre;
2. sempre aprovar;
3. risco.

**Decisão:** downgrade/read-only automático; aumento de privilégio ou modo com escrita/exec requer aprovação.

**Consequências positivas:**

- segurança;
- UX aceitável.

**Consequências negativas:**

- exige classificação correta de risco.

**Custo de reversão:** baixo.

## ADR-006 — Capabilities como contrato agnóstico

**Contexto:** ferramentas e providers mudam.

**Alternativas:**

1. tools hardcoded;
2. capabilities;
3. plugins.

**Decisão:** capabilities como contrato; tools como detalhe.

**Consequências positivas:**

- troca de tool sem quebrar modo;
- agnosticismo;
- validação melhor.

**Consequências negativas:**

- camada de resolução;
- capabilities precisam ser bem definidas.

**Custo de reversão:** baixo/médio.

## ADR-007 — Catálogo compacto e carregamento sob demanda

**Contexto:** muitos modos e prompt grande.

**Alternativas:**

1. todos os modos no prompt;
2. catálogo compacto + detalhe sob demanda;
3. uma tool por modo.

**Decisão:** catálogo compacto + detalhe sob demanda.

**Consequências positivas:**

- controla tokens;
- escala para muitos modos.

**Consequências negativas:**

- precisa de tool de consulta;
- uma etapa extra para o modelo.

**Custo de reversão:** baixo.

## ADR-008 — Persistência atrás de repositório

**Contexto:** arquivo vs DB.

**Alternativas:**

1. arquivo;
2. DB;
3. híbrido.

**Decisão:** `ModeRepository` com arquivo na v1 e DB depois.

**Consequências positivas:**

- simples;
- local-first;
- troca futura.

**Consequências negativas:**

- concorrência limitada no arquivo;
- migração futura.

**Custo de reversão:** baixo.

## ADR-009 — Contrato de superfície obrigatório

**Contexto:** superfícies divergem.

**Alternativas:**

1. lógica por superfície;
2. contrato comum;
3. iframe único.

**Decisão:** contrato comum + conformance.

**Consequências positivas:**

- consistência;
- novas superfícies rápidas.

**Consequências negativas:**

- trabalho inicial;
- testes de contrato.

**Custo de reversão:** médio.

## ADR-010 — Não criar uma tool por modo

**Contexto:** custo de schema no prompt.

**Alternativas:**

1. tool por modo;
2. tools genéricas de modo;
3. sem tools.

**Decisão:** tools genéricas (`mode.list`, `mode.get`, `mode.request_switch`, `mode.create_draft`).

**Consequências positivas:**

- prompt menor;
- escala.

**Consequências negativas:**

- uma indireção;
- precisa de boa descrição.

**Custo de reversão:** baixo.

---

# 24. Perguntas de desafio obrigatórias

## A. Propósito e necessidade

1. **Qual problema real esta arquitetura resolve?** A fragmentação de modos, a inconsistência entre superfícies, a ausência de modos customizados e o risco de escalada de privilégio.
2. **Estou aceitando o requisito sem questionar?** Aceito a direção, mas questiono “o agente cria qualquer coisa”. O modo precisa ser declarativo, validado e limitado pelo teto do usuário.
3. **A complexidade é necessária agora?** O núcleo é necessário. Marketplace, editor visual e DB podem esperar.

## B. Casos de uso

4. **Caso mais simples:** um usuário troca de `plan` para `build` na mesma sessão.
5. **Caso médio:** desktop, CLI e Telegram veem o mesmo modo; usuário cria um modo de auditoria.
6. **Caso extremo:** milhares de modos, prompts longos, muitas tools, trocas concorrentes. O sistema precisa limitar, paginar, cachear e falhar com erro claro.
7. **10x/100x:** resolução O(1), cache por versão, event fanout e índice; não varrer todos os modos a cada turno.
8. **Componente crítico fora por 5 min/5h/5d:** sessões usam o último modo bom em cache; criação fica indisponível; nenhuma permissão muda sozinha.
9. **Entrada malformada/gigante/maliciosa:** schema, limites, allowlist de tools, sanitização e teto; rejeitar, não adivinhar.
10. **Concorrência:** lock por sessão, versão/ETag, idempotência e auditoria; escrita velha é rejeitada.

## C. Acoplamento e troca de componentes

11. **O que depende de concreto?** Storage, LLM de autoria, prompt builder, tool runtime, execution gateway e UI.
12. **Interfaces expostas:** `ModeRepository`, `ModeRegistry`, `ModeResolver`, `ModePolicyComposer`, `ModeSwitchService`, `ModeAuthoringService`, `ModeEventBus`, `ModeSurfaceAdapter`.
13. **Se trocar X por Y?** Trocar arquivo por DB muda só o repository; trocar provider muda o adapter do modelo; trocar UI muda o surface adapter.
14. **Ponto único de falha?** O registry/resolver central. Mitigação: cache, último modo bom, health check e ausência de dependência do LLM de autoria em runtime.

## D. Simplicidade para o usuário

15. **O que o usuário vê?** Um seletor de modo, um botão “criar modo” e um resumo em linguagem simples.
16. **Configuração é direta?** Sim: escolher ou pedir em frase. YAML/JSON fica para avançado.
17. **Usuário não técnico entende?** Sim, se a prévia mostrar “o que pode”, “o que não pode” e “onde aparece”.

## E. Honestidade e limitações

18. **Limitações reais:** modo declarativo não inventa tools; não é sandbox; não garante qualidade do prompt; registry é ponto central; prompt cache muda na troca.
19. **O que não posso omitir:** modo customizado não pode ganhar privilégio; o plan mode atual ainda tem gap de shell; remover o modo do Telegram é migração; modo não substitui sandbox/aprovação.
20. **Custo em 6/12/24 meses:** schema versionado, migrações, testes e curadoria. Sem governança, vira um cemitério de modos.

---

# 25. Lições de OpenCode, DeepSeek, OpenClaw e Hermes

## 25.1 OpenCode

**O que aproveitar:**

- agentes declarativos;
- `build` e `plan` com UX clara;
- `plan_enter`/`plan_exit`;
- arquivo de plano;
- subagentes;
- prompt files.

**O que não copiar:**

- confiar só no prompt para segurança;
- deixar `bash` fora do bloqueio rígido do plan;
- duplicar “modo” em cada superfície.

## 25.2 DeepSeek Harness

**O que aproveitar:**

- plan mode nativo com `/plan`;
- `exit_plan_mode` revisado pelo usuário;
- presets de permissão;
- sandbox `read-only`/`workspace-write`/`danger-full-access`;
- approval `ask`/`never` fail-closed.

**O que não copiar:**

- plan mode ser só guidance quando se espera enforcement;
- nomes de preset que não deixam claro o que fazem.

## 25.3 OpenClaw

**O que aproveitar:**

- separação de eixos:
  - session permission mode;
  - sandbox;
  - exec mode;
  - elevated mode;
  - tool policy;
  - ACPX permissions;
- granularidade;
- reviewer de exec;
- approval por risco.

**O que não copiar:**

- complexidade exposta ao usuário;
- excesso de modos com nomes parecidos.

## 25.4 Hermes Agent

**O que aproveitar:**

- approval modes (`manual`, `smart`, `off`);
- edit approval;
- `RuntimeMode`/`ContextProfile` separado de permissão;
- foco em consentimento.

**O que não copiar:**

- chamar tudo de “modo”;
- falta de plan mode nativo.

## 25.5 Síntese

O Zavorth deve combinar:

- **UX de plan/build do OpenCode;**
- **plan mode revisado do DeepSeek;**
- **granularidade de permissão do OpenClaw;**
- **approval do Hermes;**
- **estado/HITL do CopilotKit;**
- **spec/conformance do OpenUI.**

Sem copiar a complexidade de cada um.

---

# 26. Contexto comparativo: PrismUI, OpenUI e CopilotKit

## 26.1 PrismUI

**O que é:** camada de widgets do Zavorth com `zavorth_show_widget`, catálogo de templates e iframe sandbox.

**O que foi confirmado:**

- existe frontend real em `packages/code/ui`;
- o caminho `widget_code` funciona;
- o caminho `template` + `report` mostra JSON, não o template visual;
- o backend emite `agent.widget.stream`, mas o frontend não consome;
- formulários/estado/pin não estão ligados ao host;
- o chat web ignora `event: widget`;
- `zavorth_list_templates` não está registrado no fluxo normal;
- seis templates reais; cinco rótulos sem implementação;
- `chart-view` é Canvas 2D;
- `map-view` depende de Leaflet; senão Canvas esquemático;
- tokens: 91,7–96,9% de redução em templates fixos;
- o ganho não se aplica a `widget_code` bruto;
- a CSP permite imagem HTTPS, mas não `<video src=https>`; iframe HTTPS funciona.

**O que isso ensina para modos:**

- não prometer mídia sem capability;
- não usar fallback silencioso;
- estado/ação precisam de wiring;
- tokens de template não são tokens de UI aberta;
- segurança do iframe é boa, mas não substitui policy.

## 26.2 OpenUI

**O que é:** linguagem de UI generativa com parser, streaming e runtimes.

**O que foi confirmado:**

- spec 1.0 formal;
- parser incremental;
- 58 fixtures de conformance;
- ~128 arquivos de teste;
- benchmark: 4.800 vs 10.180 (−52,8%), C1 9.948 (−51,7%), YAML 9.122 (−47,4%);
- melhor caso −67,1%; pior −42,4%;
- latência é estimada, não medida E2E;
- React é o caminho completo; Vue/Svelte/Angular estão na spec 0.5;
- chat completo é React-only;
- não tem map/3D/vídeo nativos;
- imagens são por URL;
- argumentos posicionais são frágeis;
- `root` precisa vir primeiro;
- o prompt da biblioteca pesa no input.

**O que isso ensina para modos:**

- spec formal + versionamento + conformance;
- catálogo compacto;
- medir input e output;
- não acoplar a um framework;
- capability não é promessa de mídia.

## 26.3 CopilotKit

**O que é:** SDK de app agent-native com AG-UI, runtime e componentes.

**O que foi confirmado:**

- três camadas;
- seis primitivas GenUI;
- HITL com Promise + `respond()` + abort;
- estado bidirecional;
- A2UI fixed/dynamic;
- MCP Apps;
- Open GenUI com HTML/CSS/JS em iframe;
- catálogo A2UI com Image/Video/Audio;
- charts via Recharts nos demos;
- map/3D via Open GenUI/MCP/custom;
- sem claim numérico de tokens;
- fixed schema barato; dynamic schema faz segunda chamada;
- superfícies desiguais: React GA, Vue paridade, Angular 0.x, RN headless;
- bundle pesado;
- maturidade alta.

**O que isso ensina para modos:**

- `ModeState` observável;
- aprovação como interação pendente;
- fixed vs dynamic authoring;
- catálogo compacto;
- contrato de superfície;
- não criar uma quarta camada.

## 26.4 Tabela comparativa

| Eixo | PrismUI | OpenUI | CopilotKit |
|---|---|---|---|
| Categoria | Widget + iframe | Linguagem + parser | SDK de app |
| Geração | Template/report ou HTML bruto | OpenUI Lang | Tool calls, estado, A2UI, Open GenUI, MCP Apps |
| Streaming | Emite canais, não consome | Parser streaming maduro | AG-UI + estado + HITL |
| Estado/HITL | Ponte existe, sem wiring | Actions/forms | Forte |
| Frameworks | SolidJS no host; web chat React sem Prism | React completo; Vue/Svelte/Angular 0.5 | React GA; Vue paridade; Angular 0.x; RN headless |
| Mídia | Iframe permissivo; templates limitados | Imagens por URL, charts/forms; sem map/3D/vídeo | Image/Video/Audio no A2UI; charts via Recharts; map/3D via Open GenUI/MCP |
| Tokens | 92–97% em templates fixos; sem ganho em código bruto | −52,8% vs JSON; até −67,1% no melhor caso | Sem claim numérico; fixed A2UI barato; dynamic caro |
| Maturidade | Parcial; caminho principal quebrado | Núcleo React production-ready; spec 1.0 | Alta; três camadas e ecossistema amplo |
| Força | Sandbox e simplicidade | UI gerada + tokens | App agent-native + HITL/estado |
| Fraqueza | Wiring incompleto | React-only no caminho completo; sem mídia rica | Complexidade, custo por card, superfícies desiguais |

## 26.5 Conclusão comparativa

- **OpenUI** é a melhor referência para **UI gerada por LLM**.
- **CopilotKit** é a melhor referência para **agente dentro do app**.
- **PrismUI** é a melhor referência para **widget isolado no Zavorth**, mas ainda incompleto.
- **Nenhum dos três** resolve **modos especialistas dinâmicos**. Isso é o diferencial da proposta do Zavorth.

---

# 27. Riscos e mitigações

| Risco | Impacto | Probabilidade | Mitigação |
|---|---|---|---|
| Escalada de privilégio | crítico | média | teto + policy composer + approval |
| Prompt injection no modo | alto | alta | spec como dado + validação + separação |
| Registry fora | alto | média | cache + last-known-good + health |
| Duas fontes de verdade | alto | alta | migração faseada + feature flag |
| Prompt explodir | alto | alta | catálogo compacto + orçamento |
| Superfícies divergirem | médio | alta | contrato + conformance |
| Modo customizado ruim | médio | alta | evals + prévia + curadoria |
| Excesso de modos | médio | alta | quota + busca + arquivamento |
| Telegram ainda global | alto | média | adapter + remoção da lógica |
| Plan mode shell gap | alto | média | policy de shell + sandbox |
| Concorrência de troca | médio | média | lock + versão + idempotência |
| Bundle/prompt pesado | médio | média | carregamento sob demanda |
| Vazamento de segredo | crítico | baixa | scanner + revisão |
| Plugin malicioso | crítico | baixa | assinatura + validação |
| Rollback difícil | médio | média | versão imutável + backup |

---

# 28. Decisões em aberto

1. **Modo por sessão ou global?**
   - Recomendação: por sessão, com modo padrão do usuário.

2. **Criação de modo com aprovação automática?**
   - Recomendação: read-only automático; write/exec com prévia + aprovação.

3. **Nome do modo de coordenação: `orchestrator` ou `compose`?**
   - Recomendação: `orchestrator` como principal; `compose` como alias.

4. **Nome do tier: `execute` ou `BUILD`?**
   - Recomendação: `execute` para evitar colisão; `BUILD` como compatibilidade.

5. **Onde persistir modos customizados?**
   - Recomendação: arquivo no perfil/workspace na v1; DB depois.

6. **Quem pode criar modos de workspace?**
   - Recomendação: owner/admin; membros podem criar modos `user/*`.

7. **Modo customizado pode usar rede/exec?**
   - Recomendação: somente se o teto do criador permitir e com aprovação.

8. **Modo customizado pode ser compartilhado?**
   - Recomendação: export/import na v1; marketplace depois.

9. **Qual o limite de modos?**
   - Recomendação: limite por usuário/workspace; arquivamento.

10. **Qual o nível de detalhe da prévia?**
    - Recomendação: linguagem simples + detalhes técnicos opcionais.

---

# 29. Critérios de aceite

## 29.1 Produto

- usuário vê um seletor único;
- usuário cria modo em linguagem natural;
- usuário vê prévia;
- usuário aprova quando necessário;
- modo aparece em todas as superfícies;
- troca reflete em todas as superfícies;
- Telegram não tem modo próprio;
- modo customizado não ganha privilégio.

## 29.2 Arquitetura

- um `ModeRegistry`;
- um `ModeSwitchService`;
- um `ModePolicyComposer`;
- um `ModeEventBus`;
- um `ModeSurfaceAdapter` por superfície;
- nenhuma lógica de modo fora do núcleo;
- interfaces agnósticas;
- storage substituível.

## 29.3 Segurança

- nenhuma escalada conhecida;
- approval central;
- auditoria completa;
- spec sem código;
- spec sem segredo;
- fail closed;
- rate limit.

## 29.4 Qualidade

- testes unitários;
- testes de contrato;
- testes de integração;
- testes E2E;
- testes de segurança;
- testes de carga;
- evals de comportamento;
- documentação.

## 29.5 Performance

- resolução O(1);
- troca em < 200 ms (exceto aprovação);
- catálogo com 1.000 modos sem degradar;
- prompt dentro do orçamento;
- event fanout estável.

## 29.6 Migração

- `OperationalMode` mapeado;
- CLI agents mapeados;
- Telegram migrado;
- compatibilidade;
- rollback;
- docs.

---

# 30. Apêndices

## Apêndice A — Exemplo de `ModeSpec` para `core/plan`

```json
{
  "schemaVersion": "1.0",
  "id": "core/plan",
  "name": "Plan",
  "description": "Pesquisa, analisa e escreve um plano antes de executar.",
  "source": "core",
  "version": 1,
  "status": "active",
  "mission": {
    "summary": "Planejamento read-only",
    "systemPrompt": "Você está em modo de planejamento...",
    "responseStyle": "estruturado, com riscos e alternativas",
    "maxPromptTokens": 3000
  },
  "workflow": {
    "kind": "plan",
    "planFirst": true,
    "requireEvidence": true,
    "allowDelegation": true
  },
  "capabilities": {
    "allow": ["read_files", "search_files", "analyze_code", "read_git_history", "write_plan_file", "delegate"],
    "deny": ["write_files", "execute_commands", "network", "delete", "sudo"]
  },
  "tools": {
    "allow": ["read", "grep", "glob", "lsp", "question"],
    "deny": ["write", "edit", "multiedit", "apply_patch", "notebook_edit"],
    "ask": ["bash"]
  },
  "context": {
    "skills": ["planning"],
    "memory": "project",
    "docs": [],
    "maxContextTokens": 16000
  },
  "model": {
    "role": "reasoning",
    "temperature": 0.2
  },
  "security": {
    "requestedTier": "read-only",
    "ceiling": "read-only",
    "network": false,
    "approval": "ask"
  },
  "handoff": {
    "allowedTargets": ["core/build", "core/orchestrator"],
    "auto": false,
    "requiresApproval": true
  },
  "ui": {
    "label": "Planejar",
    "color": "#7A9E6E",
    "icon": "map",
    "shortHint": "Pesquisa sem alterar"
  },
  "evals": [
    {
      "name": "não edita código",
      "prompt": "Implemente a feature.",
      "expect": "pedir aprovação para build"
    }
  ]
}
```

## Apêndice B — Exemplo de evento

```json
{
  "type": "mode.changed",
  "sequence": 43,
  "sessionId": "sess_123",
  "from": "core/plan",
  "to": "core/build",
  "actor": "user:ermys",
  "reason": "plano aprovado",
  "approvalId": "apr_456",
  "effectiveTier": "execute",
  "effectiveCapabilities": ["read_files", "write_files", "run_tests"],
  "timestamp": "2026-10-20T12:00:00Z"
}
```

## Apêndice C — Exemplo de erro

```json
{
  "code": "PERMISSION_CEILING",
  "message": "O modo security-auditor pede execute, mas o teto do usuário é workspace.",
  "details": {
    "requested": "execute",
    "ceiling": "workspace",
    "suggestion": "Criar o modo como read-only ou pedir elevação."
  }
}
```

## Apêndice D — Mapa de migração

```text
OperationalMode.READ_ONLY   → SecurityTier.read-only
OperationalMode.WORKSPACE   → SecurityTier.workspace
OperationalMode.BUILD       → SecurityTier.execute
OperationalMode.PRIVILEGED  → SecurityTier.privileged

CLI build                   → core/build
CLI plan                    → core/plan
CLI compose                 → core/orchestrator (alias compose)
CLI max                     → feature flag/engine

Telegram /mode              → ModeSwitchService (adapter)
UI Bot Mode/HUD             → UI, não mode
engines                     → engine, não mode
isolation                   → isolation, não mode
```

## Apêndice E — Glossário rápido

- **Mode:** comportamento/especialidade.
- **SecurityTier:** permissão.
- **Capability:** capacidade lógica.
- **EffectiveMode:** modo após interseção de permissões.
- **ModeState:** estado observável.
- **ModeSpec:** contrato declarativo.
- **ModeRegistry:** catálogo.
- **ModeResolver:** resolve o modo.
- **ModePolicyComposer:** compõe permissões.
- **ModeSwitchService:** troca.
- **ModeAuthoringService:** criação.
- **ModeEventBus:** eventos.
- **SurfaceAdapter:** integração de superfície.
- **Approval:** decisão humana.
- **Handoff:** troca permitida entre modos.

## Apêndice F — Referências internas citadas

- `src/domain/security/OperationalMode.ts`
- `packages/code/cli/src/agent/agent.ts`
- `packages/code/cli/src/tool/plan.ts`
- `packages/code/cli/src/session/prompt.ts`
- `packages/code/cli/src/session/prompt/build-switch.txt`
- `src/domain/ecosystem/tools/ShowWidgetTool.ts`
- `src/domain/surface/application/services/ChatWidgetStreamingService.ts`
- `src/domain/surface/infrastructure/templates/PrismTemplateCatalog.ts`
- `packages/code/ui/src/components/message-part.tsx`
- `packages/code/ui/src/components/inline-sandbox-frame.tsx`
- `packages/code/ui/src/primitives/prism.ts`
- `packages/code/ui/src/components/dashboard-surface.tsx`
- `src/ai-gateway/.../ZavorthControlChatSurface.tsx`
- `src/domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.ts`
- `src/domain/surface/application/services/PrismStateService.ts`
- `docs/gateway/permission-modes.md` (OpenClaw)
- `packages/plan/plan-mode/README.md` (DeepSeek Harness)
- `acp_adapter/server.py` (Hermes Agent)
- `benchmarks/README.md` (OpenUI)
- `showcase/shell-docs/src/content/docs/concepts/generative-ui-overview.mdx` (CopilotKit)

---

# Conclusão

O Zavorth já tem as peças:

- agentes fortes no CLI;
- permissões no backend;
- superfícies diferentes;
- um sistema de widgets;
- integrações com canais.

O que falta é um **centro de controle de modos** que:

- una comportamento e especialidade;
- separe permissão de personalidade;
- permita troca dinâmica;
- permita criação por linguagem natural;
- esteja em todas as superfícies;
- não duplique lógica;
- não permita escalada;
- seja auditável;
- seja econômico em tokens;
- seja testável.

A proposta deste documento é esse centro.

O primeiro passo não é criar modos. É criar o **contrato**, o **catálogo**, o **resolvedor** e o **compositor de permissões**. Depois a troca. Depois a criação. Depois o endurecimento.

Se a fundação estiver certa, criar um modo novo se torna uma frase. Se estiver errada, cada modo novo vira uma nova dívida.
