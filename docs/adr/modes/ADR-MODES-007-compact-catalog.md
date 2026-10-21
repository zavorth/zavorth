# ADR-MODES-007 — Catálogo compacto e carregamento sob demanda

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-007.

## Contexto
Com modos customizados (Fase 3), o catálogo cresce sem limite. Injetar o
prompt de todos os modos em cada turno explode o custo de input (lição
documentada do OpenUI/CopilotKit em `docs/modes/PLAN.md` §26).

## Alternativas consideradas
1. Todos os modos no prompt (custo linear no número de modos).
2. **Catálogo compacto (id + nome + descrição curta) + prompt completo só do
   modo ativo; detalhe de outro modo sob demanda via `mode.get`.**
3. Uma tool por modo (multiplica schema no prompt).

## Decisão
Catálogo compacto no prompt; prompt completo apenas do modo ativo; orçamento
de tokens por modo (`maxPromptTokens`, `maxContextTokens`,
`maxToolSchemaTokens`, `maxModeCatalogTokens`); estouro de orçamento degrada
contexto/skills, nunca segurança — e falha com erro claro se o mínimo não
couber. Resolução é O(1) com cache por `sessionId + modeVersion + policyVersion`.

## Consequências
**Positivas:** custo controlado; escala para centenas/milhares de modos.
**Negativas:** uma indireção a mais (tool de consulta); etapa extra para o
modelo.

## Custo de reversão
Baixo — é estratégia de montagem de prompt, não contrato.

## Data
21/10/2026 — Fase 0.
