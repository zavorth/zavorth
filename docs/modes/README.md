# Sistema Unificado de Modos — Fase 0 (congelamento)

> **Status:** Fase 0 concluída. Nenhum código de runtime foi alterado nesta fase.
>
> **Data:** 21/10/2026
>
> **Documento-fonte:** [`PLAN.md`](./PLAN.md) (proposta de arquitetura, 20/10/2026)

## Objetivo da Fase 0

Parar de criar novos "modos" antes de definir o que é modo. Esta fase **congela o
vocabulário**, **inventa todos os usos atuais** no código e **fixa as decisões de
nome** antes de qualquer implementação (Fase 1+).

## Entregáveis

| Documento | Conteúdo |
|---|---|
| [`PLAN.md`](./PLAN.md) | Proposta de arquitetura completa (documento-fonte) |
| [`GLOSSARY.md`](./GLOSSARY.md) | Glossário oficial congelado — os 5 eixos e os termos do sistema futuro |
| [`INVENTORY.md`](./INVENTORY.md) | Inventário de todos os pontos de código que usam "mode" hoje |
| [`MIGRATION-MAP.md`](./MIGRATION-MAP.md) | Mapa de migração atual → novo, rollout em 5 etapas e donos |
| [`NAMING.md`](./NAMING.md) | Decisões de nomes oficiais e armadilhas de homônimos |
| [`../adr/modes/`](../adr/modes/) | ADR-MODES-001 a ADR-MODES-010 — decisões arquiteturais iniciais |

## Critérios de saída (verificação)

- [x] **Sem ambiguidade** entre Mode, SecurityTier, Engine, Isolation e Approval — ver `GLOSSARY.md`
- [x] **Todos os pontos de código mapeados** — ver `INVENTORY.md` (cada entrada com arquivo e linha)
- [x] **Dono de cada sistema definido** — ver `MIGRATION-MAP.md`, seção "Donos"
- [x] **ADRs iniciais registradas** — ver `docs/adr/modes/` (10 ADRs, formato do repo)
- [x] **Decisão de nomes** — ver `NAMING.md`

## Regra de ouro

> **Mode muda o uniforme. SecurityTier controla o crachá.**

Um modo pode mudar comportamento, prompt, ferramentas e contexto. Ele **nunca**
ganha permissão além do teto do usuário. A fórmula do modo efetivo é uma
interseção — o menor privilégio vence:

```text
EffectiveMode = ModeSpec ∩ UserAuthority ∩ WorkspacePolicy ∩ SandboxPolicy ∩ ApprovalPolicy
```

## Congelamento (o que esta fase proíbe)

Até a Fase 1 entregar o `ModeRegistry`, **nenhum novo código** pode:

1. introduzir um novo conceito chamado "mode" que não esteja no glossário;
2. adicionar um novo enum de permissão paralelo ao `OperationalMode`;
3. criar uma superfície com lógica de troca de modo própria (padrão Telegram);
4. chamar engine ou isolation de "mode" em código novo;
5. remover ou adicionar valores de `OperationalMode` sem ADR.
