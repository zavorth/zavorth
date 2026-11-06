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

## L1. Escopo = último segmento do caminho `[P0]` — **FECHADO (Fase 1.8.B)**

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:730` (`deriveWorkspaceScope`)
+ usos em `:478`, `:560`, `:578`, `:580`.

**Defeito:** `/work/api` e `D:\outro\api` produzem o mesmo escopo `api`. Escopo não é identidade.

**Substituto:** `MemoryScope` com identidade de projeto / assinatura de repositório / hash de caminho
normalizado (`src/domain/memory/domain/scope/`).

**Fechamento:** `deriveWorkspaceScope` não existe mais na árvore. A identidade do escopo vem do
resolver (`src/domain/memory/domain/scope/`): projeto vinculado à sessão → projeto resolvido pelo
`cwd` → assinatura do repositório → hash do caminho normalizado. O gate 1.8 falha o build se o
literal voltar.

---

## L2. Escopo "mais recente visto" (deriva por turno) `[P0]` — **FECHADO (Fase 1.8.B)**

**Onde:** `src/domain/memory/application/context-engine/ContextEngine.ts:146`
(`workspaceScopeBySession`), atualizado em `:580`.

**Defeito:** o escopo é regravado a cada turno com base na dica que a superfície mandar.
Se a sessão navega para outra pasta, a memória passa a ser gravada em outro escopo **no meio da
sessão** → memória partida.

**Substituto:** âncora resolvida **uma vez** por sessão e imutável (`SessionAnchorResolver`),
com a proveniência registrando o caminho do arquivo (não o escopo).

**Fechamento:** `workspaceScopeBySession` não existe mais. A âncora de sessão é resolvida uma vez
e não muda enquanto a sessão viver: o agente ler uma pasta alheia não move o escopo.

---

## L3. `workspaceHint` — dica solta, não é filtro `[P1]` — **FECHADO (Fase 1.8.B)**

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

## L4. Filtro `NULL = global` + coluna `workspace` semântica antiga `[P1]` — **FECHADO (Fases 1.2/1.8)**

**Onde:** `src/domain/memory/infrastructure/persistence/MemoryService.ts:761`
(`workspaceScopeFilter`), usos em `:218`, `:251`; coluna `workspace` criada por `ensureColumn`
(`:104`) e escrita em `:194`, `:199`.

**Defeito:** `workspace` vazio/nulo **remove o filtro** → a sessão vê tudo. É o caminho exato do
vazamento medido no baseline (61,5% das linhas sem escopo).

**Substituto:** `scope_id` **NOT NULL** + unicidade `(user_id, scope_id, key)` + `scope_identity`
e `scope_label`. Recall sem escopo = consulta inválida (falha explícita), não "vê tudo".

**Fechamento:** o schema novo foi criado (`scope_id` NOT NULL, índice composto por escopo) e a
tabela é recriada, não alterada. `workspaceScopeFilter` não tem chamadores e a coluna `workspace`
com a semântica antiga não existe mais no schema: a única forma de ler é `scopeIds`, que nunca
é vazio.

---

## L5. Histórico sem escopo `[P1]` — **FECHADO (Fase 1.2)**

**Onde:** `CREATE TABLE user_memory_history` em
`src/domain/memory/infrastructure/persistence/MemoryService.ts:107` — **sem coluna de escopo**.

**Defeito:** a memória supersedida perde a perteniência de projeto; o histórico não é auditável
por escopo (medido: 5/5 linhas sem escopo).

**Substituto:** `user_memory_history` com `scope_id` NOT NULL.

**Fechamento:** a tabela é recriada com `scope_id`, `scope_identity` e `scope_label`, e cada
versão arquivada carrega a camada, a expiração e a contagem de recall da linha que substituiu.

---

## L6. Caminho `legacy` do gateway unificado `[P1]` — **FECHADO (Fase 1.8.C)**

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

**Fechamento (Fase 1.8.E):** o adapter de ingresso do gateway unificado deixou de se chamar
`LegacyUnifiedGatewayAdapter`: é `UnifiedGatewayAdapter`, com os tipos `GatewayIncomingEvent` e
`GatewayResult` como nomes únicos. Os aliases `Legacy*` foram apagados. O script órfão
`scripts/legacy-containment-check.mjs` — que apontava para caminhos de arquivo que não existem
mais e não é executado por nenhum script do `package.json` — foi apagado.

---

## L7. Coleção Chroma única sem escopo `[P1]` — **FECHADO (Fase 1.5/1.8)**

**Onde:** `apps/mnemos/server.py` — removida a coleção única compartilhada `mnemos_vault`.

**Defeito:** uma coleção para todos os projetos → busca vetorial cruza projetos.

**Substituto:** Coleções particionadas deterministicamente por hash canônico de escopo (`mnemos_<scope_hash>`), metadados estritos de escopo em cada fragmento indexado e busca em escada (`ladder_scopes`) com isolamento físico total entre projetos.

**Fechamento:** o servidor do Mnemos tem **uma coleção por escopo**
(`mnemos_scope_<hash do scope_id>`, com `scope_id` nos metadados). Uma escrita exige `scope_id`
e uma leitura exige `scope_ids`; sem escopo a requisição é recusada, nunca global. O literal
`mnemos_vault` não existe mais na árvore.

---

## L8. Subsistema de memória paralelo `[P2]` — **FECHADO (Fase 1.8.D)**

**Onde:** tabelas `zavorth_learning_memory` (+ `zavorth_learning_memory_fts`) em `data/zavorth.db`;
eliminadas e unificadas no `user_memory` do `MemoryService`.

**Defeito:** segundo caminho de memória persistente, com regra própria — violava "um só cérebro".

**Substituto:** um único caminho (`MemoryService` + `user_memory` + resolver de escopo por identidade). As camadas de aprendizado (`session`, `persistent`, `skill`) persistem diretamente em `user_memory` sob categorias `learning_session`, `learning_persistent` e `learning_skill` com particionamento estrito por `scope_id`, índice FTS sincronizado em `user_memory_fts`, detecção de prompt injection e classificação de risco sem stubs. As tabelas paralelas `zavorth_learning_memory` e `zavorth_learning_memory_fts` foram eliminadas via `DROP TABLE IF EXISTS`.

**Fechamento (Fase 1.8.D):** o learning loop passou a ler e escrever pelo `MemoryService`
(`user_memory`), e as tabelas paralelas são apagadas do banco vivo. O único lugar onde o nome
`zavorth_learning_memory` aparece é o `DROP TABLE IF EXISTS` que as remove — o gate 1.8 exige
exatamente isso.

**O que morreu com o caminho paralelo** (capacidade sem dono, verificada por busca textual):

| Capacidade do caminho paralelo | Destino |
|---|---|
| `layer` / `expires_at` / `recall_count` | colunas da linha em `user_memory` (+ espelho em `user_memory_history`) |
| `sessionId` / `source` / `confidence` / `risk` / `scopeDecision` | `metadata_json` da linha (camelCase preservado) |
| camada `skill` | **morreu** — a skill é um `candidate`, não um fato persistido |
| `MemoryCurationService` (export/import/summary) | **morreu** — órfão do caminho paralelo; a governança da escada é provada por `tests/domain/memory/application/governance/MemoryPlaneGovernance.test.ts` |
| `buildPromptContext` / `forget` / `correct` | **morreram** — nenhuma superfície os chamava |
| `skippedAsDurable` (gêmeo durável da promoção) | **morreu** — a promoção é a transição de camada do mesmo fato |

**O que mudou de forma (não de nome):**

- O gate de escrita lê o **texto cru**. A redação vale para a persistência, nunca para o gate:
  um gate que lê o texto já higienizado não enxerga a injeção que existe para parar.
- O risco autoritativo é o mais alto entre o scanner e o declarado; uma escrita bloqueada
  (`scan.blocked` ou risco alto) nunca persiste, em qualquer camada.
- O score de skill vem de **evidência** (rotina / procedimento / preferência), não de constantes.
- O relógio e a capacidade de embedding são injetados: o fato é datado pelo plano, e o vetor da
  consulta e o vetor do fato vêm do mesmo espaço.
- A **candidatura** de uma leitura é lexical; o vetor apenas reordena os candidatos.
- O sweep do sonho promove o próprio fato (a transição de camada), sem gêmeo.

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
| `workspaceHint` fora do caminho de memória | nome de variável de outro domínio (rota de voz, contexto de engenharia); o gate só fiscaliza as superfícies de recall |
| `UserModelDocumentImportService` | importa `USER.md` e o perfil dialético no *user model* — não é resíduo do escopo; o nome antigo era herdado do formato de origem |

## Regra de fechamento (gate 1.8)

A Fase 1 **não fecha** enquanto qualquer item L1–L9 tiver resíduo na árvore. Verificação: o gate
textual `scripts/check-memory-legacy-purge.ts` (rodado pelo `npm run gate`) falha o build quando
volta:

- `deriveWorkspaceScope` (L1), `workspaceScopeBySession` (L2), `workspaceHint` nas superfícies de
  recall (L3), `workspaceScopeFilter` (L4), `resolveLegacyUnifiedGatewayWorkspaceContext` (L6),
  `mnemos_vault` (L7), `legacy-global`, `memory-repair` (L9) — em toda a árvore;
- `zavorth_learning_memory` (L8) — em toda a árvore, exceto a linha que apaga a tabela;
- `compat`, `legacy`, `@deprecated` e `TODO-legacy` — dentro do plano de memória
  (`src/domain/memory`, `src/contracts/memory`), inclusive no nome dos arquivos.

O gate lê a **árvore versionada** (`git ls-files`): o código que o repositório entrega. Um build
local deixa `.js` compilados ao lado das fontes (o repositório ignora todo `.js` sob `src/`), e
esses arquivos não são código que alguém publique — nem no workstation, nem no CI. A leitura da
árvore versionada também torna o gate hermético: o mesmo commit dá a mesma resposta em qualquer
máquina. O comportamento é coberto por `tests/memory/MemoryLegacyPurgeGate.test.ts`.
