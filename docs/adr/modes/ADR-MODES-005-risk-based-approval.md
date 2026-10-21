# ADR-MODES-005 — Aprovação baseada em risco

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-005.

## Contexto
Trocar/criar modo não pode ser burocrático (aprovar tudo) nem inseguro
(liberar tudo). O fluxo de aprovação central já existe com CAS/`expectedVersion`
(P0 de segurança).

## Alternativas consideradas
1. Sempre livre (escalada trivial).
2. Sempre aprovar (UX quebrada, usuários aprovam por reflexo).
3. **Baseada em risco.**

## Decisão
- Downgrade ou troca para modo read-only: automático.
- Aumento de privilégio, ou ativação/criação de modo com escrita/execução:
  aprovação obrigatória.
- Aprovação é decisão estruturada (ID, ator, timestamp, expiração, uso único,
  cancelável) — nunca "sim" em texto livre. CAS obrigatório.
- Timeout de aprovação = sem troca (fail-closed).

## Consequências
**Positivas:** segurança sem atrito no caso comum; UX aceitável.
**Negativas:** exige classificação de risco correta; falso negativo abre buraco,
falso positivo gera atrito.

## Custo de reversão
Baixo — a matriz de risco é dado; ajustar classificação não quebra contratos.

## Data
21/10/2026 — Fase 0.
