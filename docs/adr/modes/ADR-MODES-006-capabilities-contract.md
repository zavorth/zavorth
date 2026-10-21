# ADR-MODES-006 — Capabilities como contrato agnóstico

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-006.

## Contexto
Ferramentas e providers mudam com frequência no Zavorth. Se um modo nomear
tools concretas, toda troca de tool quebra o modo.

## Alternativas consideradas
1. Tools hardcoded no spec (frágil).
2. **Capabilities como contrato estável; tools como detalhe opcional.**
3. Só plugins (expressivo demais para a maioria).

## Decisão
- `capabilities` (ex.: `read_files`, `execute_commands`, `run_tests`) é a
  linguagem estável e agnóstica do spec.
- `tools` é o controle fino opcional (allow/deny/ask).
- O runtime resolve capability → tools concretas.
- Capability inexistente no catálogo = modo não valida (fail-closed,
  `CAPABILITY_MISSING`) — não há invenção silenciosa.

**Garantia de "trocar de coração":** trocar uma tool por outra não quebra
nenhum modo; trocar provider não muda nenhum spec.

## Consequências
**Positivas:** modos sobrevivem a trocas de infraestrutura; validação melhor.
**Negativas:** camada de resolução a manter; capabilities precisam de
definição rigorosa.

## Custo de reversão
Baixo/médio — o mapeamento capability→tool vive em um único ponto.

## Data
21/10/2026 — Fase 0.
