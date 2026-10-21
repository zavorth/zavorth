# ADR-MODES-008 — Persistência atrás de repositório

## Status
Proposed (Fase 0 — congelado). Fonte: `docs/modes/PLAN.md` §23 ADR-008.

## Contexto
Modos precisam persistir (builtin + custom). Escolher arquivo vs DB agora é
prematuro e acoplar o domínio a essa escolha seria um erro irreversível.

## Alternativas consideradas
1. Arquivo direto no domínio (acoplado ao formato).
2. DB direto no domínio (acoplado ao schema, dependência nova).
3. **Interface `ModeRepository` — arquivo na v1, DB depois.**

## Decisão
- `ModeRepository` é a única fronteira de persistência:
  `list`, `get(id, version?)`, `save`, `delete`, `watch`.
- v1: builtin em código; custom em JSON/YAML
  (`~/.zavorth/modes/*.json`, `.zavorth/modes/*.json`).
- Registro com versão imutável, `schemaVersion`, checksum sha256, histórico
  preservado; rollback = nova ativação de versão anterior.
- Concorrência: `expectedVersion` + idempotency key + lock por ID.
- Migração de schema: migradores por versão; modo inválido fica `disabled`
  — nunca quebra o registry.

**Garantia de "trocar de coração":** trocar arquivo→DB (ou qualquer storage)
muda apenas o adapter do repository; zero impacto no domínio.

## Consequências
**Positivas:** simples, local-first, reversível.
**Negativas:** concorrência limitada no arquivo na v1; migração futura
necessária.

## Custo de reversão
Baixo — por design.

## Data
21/10/2026 — Fase 0.
