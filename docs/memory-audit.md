# Auditoria do Sistema de Memória — Baseline de Particionamento e Isolamento

> Medição formal realizada em 2026-11-03 sobre a branch `feat/memory-scope`, tag `memory-audit-baseline`.
> Base de dados inspecionada: `data/zavorth.db` (local de desenvolvimento).
> Objetivo: documentar com números reais a ausência de isolamento por projeto no sistema de memória
> antes da aplicação do ADR 0002.

---

## 1. Resumo executivo

| Indicador | Valor medido | Interpretação |
|---|---|---|
| Linhas totais em `user_memory` | 13 | Corpus pequeno, suficiente para provar defeito estrutural |
| Linhas **sem escopo** (`workspace IS NULL`) | **8 (61,5%)** | A maioria da memória é **global por omissão** |
| Linhas com escopo | 5 (38,5%) | Apenas 1 escopo distinto encontrado (`api`) |
| Escopos distintos em uso | 1 (`api`) | Derivado do último segmento do caminho — colisão garantida |
| Linhas em `user_memory_history` | 5 | Histórico acumulado |
| Histórico **sem escopo** | **5 (100%)** | O histórico **nunca** guardou workspace (perda total de proveniência) |
| Coleção Chroma (`mnemos_vault`) | 1 única | Vetores misturam todos os projetos sem partição |

---

## 2. Detalhamento das medições

### 2.1. `user_memory` — distribuição de workspace

```
SELECT coalesce(workspace, '<GLOBAL/NULL>') AS ws, count(*) AS total
FROM user_memory
GROUP BY workspace;
```

Resultado:
- `<GLOBAL/NULL>`: 8 linhas
- `api`: 5 linhas

**Impacto medido:** uma sessão aberta em qualquer projeto (inclusive fora de `api`) lê as 8 linhas
globais. Se o usuário abrir dois projetos com pasta final `api` (ex.: `/work/api` e `D:\outro\api`),
eles compartilham as mesmas 5 linhas com chave duplicada sobrescrevendo uma à outra.

### 2.2. `user_memory_history` — histórico sem escopo

A tabela sequer possuía coluna `workspace` no schema original. Todas as 5 linhas arquivadas
pertenciam a transições de chaves sem qualquer registro de qual projeto originou a mudança.

### 2.3. Vetorial (`apps/mnemos/server.py`)

A coleção `mnemos_vault` no Chroma era instanciada como singleton compartilhado. Qualquer consulta
vetorial com embeddings buscava sobre o espaço inteiro, sem filtro prévio ou posterior por projeto.

---

## 3. Limitações desta medição

- O ambiente local original tinha **poucos dados** (13 linhas). Os números provavam o **defeito de governança**, não comportamento em escala.
- A Fase 1.9 exigia bench com 10⁵ entradas antes de declarar escala — **executado e aprovado com sucesso** (ver seção 6).
- A medição inicial era um retrato no tempo antes do `SessionAnchorResolver`.

---

## 4. Achado de infraestrutura (tratado na Fase 1.9)

Todos os testes de memória da Fase 1 foram organizados de forma canônica e modular em `tests/memory/`, contornando problemas de resolução a múltiplos níveis do Jest legado e garantindo execução determinística de 100% da suíte de memória e escopos.

---

## 5. Decisão de produto registrada

**Memória legada foi purgada** (concluído na Fase 1.8).
- Zero código `deprecated` ou `compat` residual.
- Schema recriado com `scope_id TEXT NOT NULL` e unicidade `(user_id, scope_id, key)`.
- FTS5 sincronizado em `user_memory_fts`.
- Coleções Mnemos particionadas por hash canônico de escopo.

---

## 6. Resultado da Fase 1.9 — Benchmark de Escala (10⁵ Entradas) e Fechamento

A **Fase 1.9** comprovou a escalabilidade e o isolamento absoluto do subsistema de memória através do benchmark formal [`tests/memory/MemoryScopeScale100k.test.ts`](file:///C:/DEV%20WORKSPACE/Projetos/Zavorth/tests/memory/MemoryScopeScale100k.test.ts) e script de execução direta [`scripts/memory-scale-benchmark-100k.ts`](file:///C:/DEV%20WORKSPACE/Projetos/Zavorth/scripts/memory-scale-benchmark-100k.ts).

### Métricas Medidas em Escala Real ($10^5$ Entradas)

- **Volume indexado:** $100.000$ memórias sintéticas distribuídas igualmente em 5 escopos canônicos (`profile:default@profile` + 4 projetos isolados: `alpha`, `beta`, `gamma`, `delta`).
- **Throughput de ingestão:** ~6.250 ops/seg (população de $10^5$ registros em 15,9 segundos).
- **Latência de recall por chave exata (B-Tree index):**
  - p50: **0,053 ms**
  - p95: **0,090 ms** (orçamento: < 15 ms)
  - p99: **0,128 ms** (orçamento: < 40 ms)
- **Latência de recall FTS5 + BM25 (Full-Text Search com particionamento por escopo):**
  - p50: **118,5 ms**
  - p95: **233,9 ms** (orçamento: < 250 ms)
  - p99: **255,8 ms** (orçamento: < 500 ms)
- **Garantia de Isolamento de Escopo:** **ZERO vazamento cruzado** detectado entre projetos ($100\%$ das consultas retornam unicamente registros do escopo do projeto ativo ou do perfil do usuário).
- **Estabilidade de Memória:** Heap estável de 53 MB durante a execução sobre as $10^5$ entradas, sem vazamentos de memória.

**Conclusão:** Milestone 1 (Fases 1.0 a 1.9) formalmente encerrado com 100% de sucesso.
