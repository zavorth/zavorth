# ADR-MODES-003 — Registry central + event bus

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-003.

## Contexto
Cada superfície tem lógica própria de modo (padrão Telegram mapeado em
`docs/modes/INVENTORY.md` §C). Não existe estado observável: o modo é um valor
em algum lugar, alterado por caminhos diferentes.

## Alternativas consideradas
1. Config por superfície (status quo — divergência garantida).
2. DB-first (prematuro, acopla persistência).
3. **Registry central + `ModeRepository` (arquivo na v1, DB depois) +
   `ModeEventBus`.**
4. Código-only (sem catálogo dinâmico).

## Decisão
Registry central é a única fonte da verdade. Fail-closed de catálogo:
entrada sem plugin registrado = erro; exatamente um plugin primário;
registrado fora do catálogo = não habilitado (aviso). Eventos ordenados por
`sequence` propagam mudanças para todas as superfícies.

## Consequências
**Positivas:** consistência; uma fonte da verdade; superfícies simples.
**Negativas:** migração com duas fontes temporárias; registry é ponto central
de falha.

**Mitigação do ponto único de falha:** cache last-known-good por sessão;
health check; criação indisponível não derruba sessões existentes; zero
dependência de LLM de autoria em runtime.

## Custo de reversão
Baixo/médio — repository é interface; trocar arquivo→DB muda só o adapter.

## Data
21/10/2026 — Fase 0.
