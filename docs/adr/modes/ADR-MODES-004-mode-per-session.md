# ADR-MODES-004 — Modo por sessão

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-004.

## Contexto
O `OperationalMode`/`ModeManager` é global ao `ExecutionGateway`. O Telegram
altera esse estado global (mapeado em `docs/modes/INVENTORY.md` §B/§C), o que
afeta sessões que o usuário nem está vendo. O CLI tem agente por sessão —
inconsistência estrutural.

## Alternativas consideradas
1. Modo global (status quo — efeito colateral entre sessões).
2. **Modo por sessão, com modo padrão do usuário.**
3. Modo por superfície (diverge por definição).
4. Modo por agente (subagentes mudando modo da sessão pai).

## Decisão
Modo é por sessão. `ModeState` por `sessionId`; eventos roteados por sessão;
usuário tem modo padrão (que resolve o caso "quero mudar tudo"). Subagente
não muda o modo da sessão principal — handoff é declarado no spec.

## Consequências
**Positivas:** isolamento; troca no desktop não muda outras conversas;
comportamento previsível.
**Negativas:** roteamento de eventos por sessão; usuário que esperava modo
global usa o padrão.

## Custo de reversão
Médio — mudaria o roteamento de eventos e o `ModeState`; contratos de
superfície permanecem.

## Data
21/10/2026 — Fase 0.
