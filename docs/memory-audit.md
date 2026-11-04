# Memory Audit — Baseline (Fase 0)

> Documento de linha de base do trabalho de contexto/escopo de memória.
> Branch: `feat/memory-scope` · Tag: `memory-audit-baseline`
> Método: leitura **read-only** dos bancos em `data/` via `better-sqlite3` (nenhum dado alterado).
> Data da medição: 2026-11-03.

## 1. O que foi medido

### 1.1 `user_memory` (memória persistente do usuário)

| Métrica | Valor | Leitura |
|---|---|---|
| Total de linhas | 13 | volume irrisório no ambiente local — o defeito é de **governança**, não de capacidade |
| **Sem escopo** (`workspace` NULL/vazio) | **8 (61,5%)** | maioria da memória é **global por omissão** |
| Com escopo | 5 (38,5%) | |
| `soft-deleted` | 0 | |
| Usuários distintos | 8 | |

Distribuição por escopo:

| Escopo gravado | Linhas |
|---|---|
| `(null)` — global | 8 |
| `zavorth` | 2 |
| `proj-beta` | 1 |
| `proj-alpha` | 1 |
| `api-server` | 1 |

Distribuição por categoria: `episode` 8 · `loop_engineering` 3 · `imported` 1 · `general` 1.

**Diagnóstico confirmado (M2 + M3):**
1. Todo escopo existente é **o último segmento do caminho** (`zavorth`, `proj-beta`, `proj-alpha`, `api-server`).
   → `/work/api` e `D:\outro\api` colidem no mesmo escopo.
2. 61,5% das linhas **não têm escopo** → visíveis em qualquer projeto do mesmo usuário.
3. O usuário `ws-user` tem 3 linhas, duas delas em `zavorth` e uma global — o mesmo usuário já mistura escopo e global.

### 1.2 `user_memory_history` (histórico de superseded)

| Métrica | Valor |
|---|---|
| Total de linhas | 5 |
| Colunas | `id, user_id, key, value, category, embedding, event_type, created_at, updated_at, archived_at` |

**Diagnóstico confirmado (defeito novo — M11):** a tabela de histórico **não tem coluna de escopo**.
Quando uma memória é supersedada, a linha arquivada **perde a perteniência de projeto** — o histórico
não permite auditar "de qual projeto veio" e impede qualquer reconciliação por escopo.

### 1.3 Grafo de memória (MCC)

| Tabela | Linhas |
|---|---|
| `mcc_nodes` | **0** |
| `mcc_edges` | **0** |

O schema do grafo existe (com `type`, `relation_type`, `embedding`) mas está **vazio** no baseline.
Consequência para o plano: a classificação "pessoal vs projeto" **não pode** depender do grafo hoje —
ele precisa ser populado (ou a classificação precisa funcionar sem ele, com degradação declarada).
O plano assume a segunda: binding estrutural primeiro, grafo como reforço quando existir.

### 1.4 Memória vetorial / Mnemos

| Recurso | Linhas |
|---|---|
| `data/memory/memory_vectors.sqlite` → `memory_chunks` | **0** |
| `data/memory/memory_vectors.json` | 2 bytes (array vazio) |

O plano vetorial (FTS + vizinhos) está **vazio** no baseline. A coleção Chroma do Mnemos
(`apps/mnemos/server.py`, `mnemos_vault`) é **única e sem filtro de escopo** — confirmado em código.

### 1.5 Subsistema paralelo encontrado (M12)

| Tabela | Linhas |
|---|---|
| `zavorth_learning_memory` | 1 |

Existe **outro** caminho de memória persistente, separado do `user_memory`, com seu próprio FTS
(`zavorth_learning_memory_fts`). É um subsistema paralelo → entra no inventário de legado
(`docs/legacy-memory-inventory.md`) para decisão única: unificar em um só caminho, não manter dois.

### 1.6 Contexto (para dimensionar a migração)

| Tabela | Linhas |
|---|---|
| `zavorth_sessions` | 44 |
| `zavorth_messages` | 118 |
| `zavorth_receipts` | 50.157 |
| `zavorth_events` | 117.457 |

## 2. Os números que o trabalho precisa mover

| Métrica | Baseline | Alvo (gate da Fase 1) |
|---|---|---|
| Linhas sem escopo | 8 (61,5%) | **0** (`scope_id NOT NULL`) |
| Escopo = último segmento | 5/5 (100%) | **0** (identidade do projeto/assinatura do repo) |
| Histórico sem escopo | 5/5 | **0** |
| Sessões com escopo derivado por turno | sim (código) | **0** (âncora 1x) |
| Intervenção do usuário para governar memória | n/a | **0** |

## 3. Limitações desta medição

- O ambiente local tem **poucos dados** (13 linhas). Os números provam o **defeito de governança**,
  não comportamento em escala. A Fase 1.9 exige bench com 10⁵ entradas antes de declarar escala.
- A medição é um **retrato no tempo**: não detecta sessões abertas no momento da coleta.
- A auditoria não executou o caminho de recall real (só leu o estado persistido); o comportamento de
  vazamento em runtime é coberto pelos testes e2e da Fase 1.3, não por esta linha de base.

## 4. Achado de infraestrutura que afeta a verificação (bloqueia a gate da Fase 1.9)

`jest.config.js` mapeia imports relativos com extensão `.js` pela chave
`'^(\..*/.*?)\.js$': '$1'`. Na prática, a substituição produz o literal `$1`,
então a resolução falha com `Could not locate module ... mapped as: $1`.

Escopo medido do defeito: a 2 níveis (`tests/memory/…`, `tests/domain/…` de
primeiro nível) a resolução funciona; a 3+ níveis ela falha. Um teste
**pré-existente e rastreado** (`tests/domain/actors/ActorPolicies.test.ts`)
 falha por esse motivo, ou seja: não é regressão deste trabalho, é defect
de configuração anterior. Todos os testes novos desta branch foram escritos a
2 níveis (`tests/memory/`) justamente por isso.

Impacto: `npm run typecheck` do repo inteiro excede 15 min no ambiente atual
(não conclui dentro do timeout), e a suíte completa não roda. A gate de
"zero regressões" da Fase 1.9 portanto **não pode ser comprovada** até que
(a) o mapper seja corrigido ou (b) os testes sejam realocados a 2 níveis /
sem extensão. Fica registrado como bloqueio conhecido, não como pendência
silenciosa.

## 5. Decisão de produto registrada

**Memória legada será apagada** (o produto lança zerado). Portanto:
- não existe migração de dado antigo;
- o schema nasce novo (snapshot antes, `DROP`+`CREATE` versionado);
- o código antigo é removido no mesmo passo (ver `docs/legacy-memory-inventory.md`).
