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

## L1. Escopo = último segmento do caminho `[P0]`

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:730` (`deriveWorkspaceScope`)
+ usos em `:478`, `:560`, `:578`, `:580`.

**Defeito:** `/work/api` e `D:\outro\api` produzem o mesmo escopo `api`. Escopo não é identidade.

**Substituto:** `MemoryScope` com identidade de projeto / assinatura de reositório / hash de caminho
normalizado (`src/domain/memory/domain/scope/`).

**Remove quando:** o resolver passar a ser a única origem de escopo e os testes de colisão
(duas pastas com mesmo nome folha → escopos distintos) estarem verdes.

---

## L2. Escopo "mais recente visto" (deriva por turno) `[P0]`

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:146`
(`workspaceScopeBySession`), atualizado em `:580`.

**Defeito:** o escopo é regravado a cada turno com base na dica que a superfície mandar.
Se a sessão navega para outra pasta, a memória passa a ser gravada em outro escopo **no meio da
sessão** → memória partida.

**Substituto:** âncora resolvida **uma vez** por sessão e imutável (`SessionAnchorResolver`),
com a proveniência registrando o caminho do arquivo (não o escopo).

**Remove quando:** o teste de não-drift (agente lê pasta alheia → escopo intacto) estiver verde.

---

## L3. `workspaceHint` — dica solta, não é filtro `[P1]`

**Onde:** `src/contracts/memory/HybridMemoryContract.ts:36` (`HybridMemoryRecallInput.workspaceHint`),
`src/services/HybridMemoryService.ts:219`, `:344`.

**Defeito:** o recall recebe uma *dica* de workspace e não um filtro de escopo. Nada garante
isolamento; a superfície decide o que mandar (ou não manda nada).

**Substituto:** `MemoryScopeRef` obrigatório no input de recall + filtro composto
(`scope_id`, `scope_level`) aplicado no repositório.

**Remove quando:** todo consumidor de recall passar `scope` (não `workspaceHint`) e o e2e de
zero vazamento entre 2 projetos/1 usuário estiver verde.

**Fechamento (Fase 1.8.B):** `workspaceHint` saiu de todo o caminho de memória — contrato
(`HybridMemoryRecallInput`), serviços (`HybridMemoryService`, `ZavorthMemoryPlaneService`,
`ZavorthLayeredMemoryService`, `ZavorthWorkspaceMemoryOsService`, `MemoryRecallPipelineService`),
API pública (`CanonicalPublicApiService`, `endpoints.ts`), web-app, power packs e SDK
TypeScript. O isolamento vem sempre do escopo: `memoryScopeProvider().recallScopeIds()` para
ler, `memoryScopeProvider().workspaceRoot()` para saber a raiz do projeto. O `workspace`
sobrevive apenas onde a semântica é explicitamente por workspace (o learning plane, via
`readOpsQuality({ workspace })`).

---

## L4. Filtro `NULL = global` + coluna `workspace` semântica antiga `[P1]`

**Onde:** `src/domain/memory/infrastructure/persistence/MemoryService.ts:761`
(`workspaceScopeFilter`), usos em `:218`, `:251`; coluna `workspace` criada por `ensureColumn`
(`:104`) e escrita em `:194`, `:199`.

**Defeito:** `workspace` vazio/nulo **remove o filtro** → a sessão vê tudo. É o caminho exato do
vazamento medido no baseline (61,5% das linhas sem escopo).

**Substituto:** `scope_id` **NOT NULL** + unicidade `(user_id, scope_id, key)` + `scope_identity`
e `scope_label`. Recall sem escopo = consulta inválida (falha explícita), não "vê tudo".

**Remove quando:** o schema novo estiver criado e `workspaceScopeFilter` não tiver chamadores.

---

## L5. Histórico sem escopo `[P1]`

**Onde:** `CREATE TABLE user_memory_history` em
`src/domain/memory/infrastructure/persistence/MemoryService.ts:107` — **sem coluna de escopo**.

**Defeito:** a memória supersedada perde a perteniência de projeto; o histórico não é auditável
por escopo (medido: 5/5 linhas sem escopo).

**Substituto:** `user_memory_history` com `scope_id` NOT NULL.

**Remove quando:** o schema novo for aplicado (a tabela é recriada, não alterada).

---

## L6. Caminho `legacy` do gateway unificado `[P1]`

**Onde:** `src/bootstrap/bootstrapContextEngine.ts:152` (chamada) e `:182`
(`resolveLegacyUnifiedGatewayWorkspaceContext`).

**Defeito:** função que só repassa `metadata.workspaceContext` se existir; é o ponto onde o
escopo "aparece por acidente" quando a superfície lembra de mandar. Zero decisão de núcleo.

**Substituto:** `SessionContextResolver` consultando o gateway (`projects.for_cwd`,
`projects.project_sessions`, `projects.set_active`).

**Remove quando:** o resolver for a única origem de contexto de sessão.

**Fechamento (Fase 1.8.C):** `resolveLegacyUnifiedGatewayWorkspaceContext` foi apagado do
bootstrap, e com ele o prompt `CONTEXTO DE WORKSPACE:` do `ContextEngine`.
`ContextWindow.workspaceContext` e o parâmetro `workspaceContext` de `prepare`/`prepareAsync`/
`getContextWindow` não existem mais. O `ConversationalAgent` carrega `sessionContext`
(`SessionAnchorRequest`), e o bootstrap monta `{ sessionId, surface, profileId }`: a âncora é
derivada pelo núcleo, nunca nomeada por uma superfície.

---

## L7. Coleção Chroma única sem escopo `[P1]`

**Onde:** `apps/mnemos/server.py` — `get_or_create_collection(name="mnemos_vault", ...)`
e `MNEMOS_CHROMA_DB_DIR`/`MNEMOS_VAULT_DIR` sem dimensão de escopo.

**Defeito:** uma coleção para todos os projetos → busca vetorial cruza projetos.

**Substituto:** coleção por `scope_id` (ou filtro obrigatório por metadado de escopo).

**Remove quando:** as coleções por escopo existirem e nenhuma consulta passar pela coleção única.

---

## L8. Subsistema de memória paralelo `[P2]`

**Onde:** tabelas `zavorth_learning_memory` (+ `zavorth_learning_memory_fts`) em `data/zavorth.db`;
serviços que as leem/escrevem a localizar na Fase 0 da implementação.

**Defeito:** segundo caminho de memória persistente, com regra própria — viola "um só cérebro".

**Substituto:** um único caminho (`MemoryService` + resolver). Se houver capacidade sem dono,
ela migra para o caminho único; se não houver, a tabela morre com o schema novo.

**Remove quando:** não existir leitor/escidor ativo; confirmado por busca textual + typecheck.

---

## L9. Sugestão órfã `zavorth doctor memory-repair` `[P3]` — **FECHADO na Fase 1.6**

**Onde:** `src/presentation/cli/doctor/ZavorthDoctorCheckRegistry.ts` (`fixCommand`), afirmado pelo
teste `tests/cli/doctor/MemoryCorpusDoctorCheck.test.ts:46`.

**Defeito:** o doctor sugere um subcomando que **não existe** — `zavorth doctor` no topo cai no
caminho de providers e falha sem ID. O usuário recebe uma instrução que não funciona.

**Substituto:** ligado ao handler real do premium doctor (ou removida).

**Remove quando:** o comando existir e o teste verificar o comportamento real (não a string).

**Fechamento (Fase 1.6):** o comando real é `zavorth doctor --fix` (também `--repair`), ligado ao
`MemoryScopeDoctorService` — o reparo rebaixa, esconde e re-homed, nunca apaga. O registro que
sugeria `zavorth doctor memory-repair` não existe mais na árvore, e o teste que afirmava a
string foi removido: o comportamento real é provado por
`tests/cli/doctor/MemoryDoctorCommand.test.ts` (o `--fix`/`--repair` chega ao reparo) e por
`tests/memory/MemoryScopeDoctorService.test.ts` (o que o reparo faz).

---

## Itens verificados e **não** incluídos (evitar purga errada)

| Item | Situação real |
|---|---|
| `memory.globalCategories` | **não existe** no repositório — era só esboço do plano; nada a remover |
| `memory.defaultWorkspace` | o `defaultWorkspace` que existe é de MCP/Codex/integrações — **não é config de memória**; nada a remover |
| `memory.isolation: strict\|compat` | **não implementado**; o plano não cria essa flag (reversão é `git revert`) |

## Regra de fechamento (gate 1.8)

A Fase 1 **não fecha** enquanto qualquer item L1–L9 tiver resíduo na árvore. Verificação:
busca textual por `deriveWorkspaceScope`, `workspaceScopeBySession`, `workspaceHint`,
`workspaceScopeFilter`, `mnemos_vault`, `legacy-global`, `memory-repair` órfã →
zero ocorrências fora de `docs/` (histórico) + testes que provam o comportamento novo.
