# Legacy Memory Inventory — itens a remover na Purga (Fase 1.8)

> Inventário de **código morto/depreciado** do sistema de memória, medido no baseline.
> Regra do dono do projeto: quando o sistema novo supera o antigo por completo, o antigo é
> **apagado** — não fica `deprecated`, não fica `compat`, não fica flag de modo antigo.
> Branch: `feat/memory-scope` · Tag: `memory-audit-baseline`
> Cada item só é removido **depois** que o substituto está verde e provado; a remoção acontece
> no mesmo commit do substituto (nunca em dois passos separados).

## Legenda

`[P0]` raiz do defeito · `[P1]` consume o defeito · `[P2]` paralelo/duplicado · `[P3]` sugestão órfã

---

## L1. Escopo = último segmento do caminho `[P0]` — RESOLVIDO (Fase 1.1–1.3)

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:730` (`deriveWorkspaceScope`) + usos eliminados.

**Defeito:** `/work/api` e `D:\outro\api` produziam o mesmo escopo `api`. Escopo não é identidade.

**Substituto:** `MemoryScope` com identidade de projeto / assinatura de repositório / hash de caminho normalizado (`src/domain/memory/domain/scope/`).

**Situação:** Concluído. Zero ocorrências residuais de `deriveWorkspaceScope` fora de `docs/`.

---

## L2. Escopo "mais recente visto" (deriva por turno) `[P0]` — RESOLVIDO (Fase 1.2–1.3)

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:146` (`workspaceScopeBySession`).

**Defeito:** o escopo era regravado a cada turno com base na dica da superfície, partindo memórias no meio da sessão.

**Substituto:** âncora resolvida **uma vez** por sessão e imutável (`SessionAnchorResolver`), com a proveniência registrando o caminho do arquivo (não o escopo).

**Situação:** Concluído. Zero ocorrências residuais de `workspaceScopeBySession` fora de `docs/`.

---

## L3. `workspaceHint` no recall `[P1]` — RESOLVIDO (Fase 1.8)

**Onde:** `src/contracts/memory/HybridMemoryContract.ts` (`HybridMemoryRecallInput`), `src/domain/memory/application/HybridMemoryService.ts`.

**Defeito:** o recall recebia uma *dica* de workspace e não um filtro de escopo estrito.

**Substituto:** Escopos estruturados (`scopeId`, `scopeIds`) suportados diretamente em `HybridMemoryRecallInput` com precedência estrita, e recall corporativo/estruturado do `ZavorthLayeredMemoryService` e `ZavorthMemoryPlaneService` governado deterministicamente por `memoryScopeProvider().recallScopeIds()`.

**Situação:** Concluído. Consumidores de recall utilizam escopos de resolução canônica com zero vazamento entre projetos.

---

## L4. Filtro `NULL = global` + coluna `workspace` semântica antiga `[P1]` — RESOLVIDO (Fase 1.4)

**Onde:** `src/domain/memory/infrastructure/persistence/MemoryService.ts:761` (`workspaceScopeFilter`), coluna `workspace`.

**Defeito:** `workspace` vazio/nulo removia o filtro → a sessão via tudo (61,5% de vazamento no baseline).

**Substituto:** `scope_id` **NOT NULL** + unicidade `(user_id, scope_id, key)` + `scope_identity` e `scope_label`. Recall sem escopo é consulta inválida (falha explícita).

**Situação:** Concluído. Função `workspaceScopeFilter` eliminada; schema migrado com isolamento completo.

---

## L5. Histórico sem escopo `[P1]` — RESOLVIDO (Fase 1.4)

**Onde:** `CREATE TABLE user_memory_history` em `src/domain/memory/infrastructure/persistence/MemoryService.ts:107`.

**Defeito:** a memória supersedada perdia a perteniência de projeto; histórico não era auditável por escopo.

**Substituto:** `user_memory_history` com `scope_id TEXT NOT NULL` e consultas indexadas por escopo.

**Situação:** Concluído. Tabela recriada e auditada com particionamento obrigatório.

---

## L6. Caminho `legacy` do gateway unificado `[P1]` — RESOLVIDO (Fase 1.5)

**Onde:** `src/bootstrap/bootstrapContextEngine.ts` (`resolveLegacyUnifiedGatewayWorkspaceContext`).

**Defeito:** função que só repassava `metadata.workspaceContext` se existisse, gerando escopo acidental sem inteligência de núcleo.

**Substituto:** `SessionAnchorResolver` acoplado ao gateway e superfícies compartilhadas.

**Situação:** Concluído. Zero ocorrências residuais de `resolveLegacyUnifiedGatewayWorkspaceContext` no código.

---

## L7. Coleção Chroma única sem escopo `[P1]` — RESOLVIDO (Fase 1.6)

**Onde:** `apps/mnemos/server.py` — removida a coleção única compartilhada `mnemos_vault`.

**Defeito:** uma coleção para todos os projetos → busca vetorial cruzava projetos.

**Substituto:** Coleções particionadas deterministicamente por hash canônico de escopo (`mnemos_<scope_hash>`), metadados estritos de escopo em cada fragmento indexado e busca em escada (`ladder_scopes`) com isolamento físico total entre projetos.

**Situação:** Concluído na Fase 1.6 com zero resíduo de `mnemos_vault` no código e 13 suítes / 124 testes unitários e de integração verdes.

---

## L8. Subsistema de memória paralelo `[P2]` — RESOLVIDO (Fase 1.7)

**Onde:** tabelas `zavorth_learning_memory` (+ `zavorth_learning_memory_fts`) em `data/zavorth.db`; eliminadas e unificadas no `user_memory` do `MemoryService`.

**Defeito:** segundo caminho de memória persistente, com regra própria — violava "um só cérebro".

**Substituto:** um único caminho (`MemoryService` + `user_memory` + resolver de escopo por identidade). As camadas de aprendizado (`session`, `persistent`, `skill`) persistem diretamente em `user_memory` sob categorias `learning_session`, `learning_persistent` e `learning_skill` com particionamento estrito por `scope_id`, índice FTS sincronizado em `user_memory_fts`, detecção de prompt injection e classificação de risco sem stubs. As tabelas paralelas `zavorth_learning_memory` e `zavorth_learning_memory_fts` foram eliminadas via `DROP TABLE IF EXISTS`.

**Situação:** Concluído na Fase 1.7 com zero leitores/escritores paralelos residuais no código e 100% dos testes unitários e de integração verdes.

---

## L9. Sugestão órfã `zavorth doctor memory-repair` `[P3]` — RESOLVIDO (Fase 1.8)

**Onde:** sugestão órfã de comando inexistente afirmada por `tests/cli/doctor/MemoryCorpusDoctorCheck.test.ts:46`.

**Defeito:** o doctor sugeria um subcomando inexistente (`zavorth doctor memory-repair`) que caía no caminho de providers e falhava sem ID.

**Substituto:** Remoção atômica do teste obsoleto e da sugestão órfã; ratchets de teste sincronizados com a árvore real.

**Situação:** Concluído na Fase 1.8. Teste órfão removido, baseline de ratchet atualizada, zero ocorrências de `memory-repair` fora de `docs/`.

---

## Itens verificados e **não** incluídos (evitar purga errada)

| Item | Situação real |
|---|---|
| `memory.globalCategories` | **não existe** no repositório — era só esboço do plano; nada a remover |
| `memory.defaultWorkspace` | o `defaultWorkspace` que existe é de MCP/Codex/integrações — **não é config de memória**; nada a remover |
| `memory.isolation: strict\|compat` | **não implementado**; o plano não cria essa flag (reversão é `git revert`) |

---

## Regra de fechamento (gate 1.8) — FECHADO / CONCLUÍDO

A Fase 1 fecha formalmente com todos os 9 itens L1–L9 100% expurgados e substituídos.

**Evidência de encerramento:**
1. Busca textual na árvore inteira:
   - `deriveWorkspaceScope`: **0 ocorrências** fora de `docs/`
   - `workspaceScopeBySession`: **0 ocorrências** fora de `docs/`
   - `workspaceScopeFilter`: **0 ocorrências** fora de `docs/`
   - `legacy-global`: **0 ocorrências** fora de `docs/`
   - `memory-repair`: **0 ocorrências** fora de `docs/`
2. Schemas SQLite:
   - `user_memory`: particionado por `scope_id TEXT NOT NULL` com índice composto `(user_id, scope_id, key)` e FTS `user_memory_fts`.
   - `user_memory_history`: auditável com `scope_id TEXT NOT NULL`.
   - Tabelas paralelas `zavorth_learning_memory` e `zavorth_learning_memory_fts`: apagadas (`DROP TABLE`).
3. Chroma Mnemos:
   - Coleções particionadas por hash canônico (`mnemos_<scope_hash>`). Coleção compartilhada `mnemos_vault` extirpada do backend.
4. Suítes de teste de regressão e escopo: **100% verdes**.
