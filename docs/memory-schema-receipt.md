# Schema receipt — the memory plane

> This file is **generated** by `scripts/memory-schema-receipt.ts` and verified
> against the engine on every run. Do not edit it by hand: edit the schema in
> `src/domain/memory/infrastructure/persistence/MemoryService.ts` and regenerate.
>
> Regenerate: `npm run memory:schema:receipt -- --write`
> Verify:    `npm run memory:schema:receipt`

- Schema read back from SQLite at: `2026-11-19T18:26:36.193Z`
- Tables the plane owns: user_memory, user_memory_history, mcc_nodes, mcc_edges
- A table outside that list is a second owner of the facts and breaks the `single-owner` invariant.

## Invariants

| Invariant | Promise | Status |
|---|---|---|
| `scope-not-null` | A fact cannot exist without a scope: `scope_id` is NOT NULL. | holds |
| `scope-identity-not-null` | The identity a fact belongs to is mandatory: `scope_identity` is NOT NULL. | holds |
| `scope-label-not-null` | The display label is present on every fact: `scope_label` is NOT NULL. | holds |
| `history-scope-not-null` | A superseded version keeps its belonging: `user_memory_history.scope_id` is NOT NULL. | holds |
| `layer-not-null` | Every fact belongs to a layer: `layer` is NOT NULL with a default. | holds |
| `recall-count-not-null` | Importance is earned, never declared: `recall_count` is NOT NULL with a default. | holds |
| `last-recall-nullable` | The last use is recorded when it happens and unknown when it never did: `last_recalled_at` is nullable with no default. | holds |
| `unique-per-scope` | A key is unique inside its scope and free to repeat across scopes: UNIQUE(user_id, scope_id, key). | holds |
| `scoped-index` | A scoped read is served by an index that carries the scope. | holds |
| `history-scoped-index` | The history is queried by scope, so it carries a scoped index. | holds |
| `single-owner` | The plane has one owner: the engine holds exactly the tables it owns and no second store. | holds |

## `user_memory`

| Column | Type | Constraints |
|---|---|---|
| `id` | `INTEGER` | PK |
| `user_id` | `TEXT` | NOT NULL |
| `scope_id` | `TEXT` | NOT NULL |
| `scope_identity` | `TEXT` | NOT NULL |
| `scope_label` | `TEXT` | NOT NULL |
| `key` | `TEXT` | NOT NULL |
| `value` | `TEXT` | NOT NULL |
| `category` | `TEXT` | NOT NULL DEFAULT 'general' |
| `layer` | `TEXT` | NOT NULL DEFAULT 'persistent' |
| `expires_at` | `TEXT` | — |
| `recall_count` | `INTEGER` | NOT NULL DEFAULT 0 |
| `last_recalled_at` | `TEXT` | — |
| `embedding` | `TEXT` | — |
| `metadata_json` | `TEXT` | — |
| `citation_json` | `TEXT` | NOT NULL |
| `created_at` | `TEXT` | NOT NULL DEFAULT datetime('now') |
| `updated_at` | `TEXT` | NOT NULL DEFAULT datetime('now') |
| `deleted_at` | `TEXT` | — |

| Index | Definition |
|---|---|
| `idx_user_memory_deleted_at` | `CREATE INDEX idx_user_memory_deleted_at ON user_memory(user_id, deleted_at)` |
| `idx_user_memory_scope` | `CREATE INDEX idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC)` |
| `idx_user_memory_layer` | `CREATE INDEX idx_user_memory_layer ON user_memory(user_id, scope_id, layer, updated_at DESC)` |

## `user_memory_history`

| Column | Type | Constraints |
|---|---|---|
| `id` | `INTEGER` | PK |
| `user_id` | `TEXT` | NOT NULL |
| `scope_id` | `TEXT` | NOT NULL |
| `scope_identity` | `TEXT` | NOT NULL |
| `scope_label` | `TEXT` | NOT NULL |
| `key` | `TEXT` | NOT NULL |
| `value` | `TEXT` | NOT NULL |
| `category` | `TEXT` | NOT NULL DEFAULT 'general' |
| `layer` | `TEXT` | NOT NULL DEFAULT 'persistent' |
| `expires_at` | `TEXT` | — |
| `recall_count` | `INTEGER` | NOT NULL DEFAULT 0 |
| `last_recalled_at` | `TEXT` | — |
| `embedding` | `TEXT` | — |
| `metadata_json` | `TEXT` | — |
| `citation_json` | `TEXT` | NOT NULL |
| `event_type` | `TEXT` | NOT NULL DEFAULT 'superseded' |
| `created_at` | `TEXT` | NOT NULL |
| `updated_at` | `TEXT` | NOT NULL |
| `archived_at` | `TEXT` | NOT NULL DEFAULT datetime('now') |

| Index | Definition |
|---|---|
| `idx_user_memory_history_scope` | `CREATE INDEX idx_user_memory_history_scope ON user_memory_history(user_id, scope_id, key)` |
| `idx_user_memory_history_archived_at` | `CREATE INDEX idx_user_memory_history_archived_at ON user_memory_history(archived_at DESC)` |

## Why the table is recreated instead of migrated

The scope columns are part of the identity contract, so the schema is
recreated rather than altered:

- a row without a scope must not be able to exist, and `ALTER TABLE` cannot make
  a column `NOT NULL` on a table that already holds rows without one;
- the previous `(user_id, key)` uniqueness silently collapsed different scopes
  onto the same key, so the old index had to go;
- the launch starts with an empty memory, so there is no data worth migrating.

Reversal is `git revert` plus recreating the database. There is no migration
code to maintain, and no compatibility path left behind.

