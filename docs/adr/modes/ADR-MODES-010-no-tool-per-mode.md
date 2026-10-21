# ADR-MODES-010 — Nenhuma tool por modo

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-010.

## Contexto
Se cada modo virar uma tool (`mode_build`, `mode_plan`, ...), o schema de
tools no prompt cresce linearmente com o catálogo — e o catálogo cresce sem
limite com modos custom (Fase 3).

## Alternativas consideradas
1. Tool por modo (custo linear, schemas redundantes).
2. **Tools genéricas de modo.**
3. Sem tools (agente não pode descobrir/trocar/criar modo).

## Decisão
Conjunto fechado e genérico de tools: `mode.list`, `mode.get`,
`mode.request_switch`, `mode.create_draft`, `mode.validate_draft`,
`mode.activate_draft`, `mode.rollback`. O agente **não assume** que a troca
aconteceu — espera o evento (`mode.changed`). `mode.request_switch` retorna
`pending` com `approvalRequired`; a troca aplica no limite do turno.

## Consequências
**Positivas:** prompt constante independente do catálogo; escala; descoberta
uniforme.
**Negativas:** uma indireção; depende de descrição clara das tools.

## Custo de reversão
Baixo — é superfície de tools, não domínio.

## Data
21/10/2026 — Fase 0.
