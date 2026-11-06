# Isolamento de Memória — antes e depois

> Documento de produto da Fase 1 (Contexto Unificado + Âncora de Sessão +
> Memória por Escada).
> Branch: `feat/memory-scope` · ADR: `docs/adr/0002-session-context-and-memory-scope.md`
> Medição do "antes": `docs/memory-audit.md` (tag `memory-audit-baseline`).

Este documento descreve o **comportamento observável** da memória antes e
depois da Fase 1. Ele não descreve a implementação: quem implementou lê o
código; quem usa o produto lê isto.

---

## 1. O problema, medido

No baseline, 61,5% das linhas de `user_memory` **não tinham escopo
nenhum**. Um filtro que trata "sem escopo" como "vale para todos" faz essas
linhas aparecerem em qualquer projeto do mesmo usuário.

| Métrica (baseline) | Valor | Consequência para quem usa |
|---|---|---|
| Linhas sem escopo | 8 de 13 (61,5%) | O que você aprendeu no projeto A aparece no projeto B |
| Escopo = último segmento do caminho | 5 de 5 (100%) | `/work/api` e `D:\outro\api` compartilham o mesmo "escopo" `api` |
| Histórico sem escopo | 5 de 5 | "De qual projeto veio esta versão antiga?" não tem resposta |
| Escopo re-derivado por turno | sim | Ler um arquivo de outra pasta **troca** o escopo no meio da conversa |

---

## 2. O que muda: as cinco situações

### 2.1 Dois projetos, um usuário

**Antes.** O usuário trabalha em `gale` e em `api`. As duas conversas chatter
coisas com a mesma chave (`deploy-command`). A unicidade era `(user_id,
key)`: a segunda escrita **sobrescrevia** a primeira. E, se uma das linhas
não tinha escopo, as duas apareciam nas duas conversas.

**Depois.** Cada projeto tem seu próprio escopo, derivado da **identidade**
do projeto (`profile:<id>/project:<id>`), não do nome da pasta. A chave é
única **dentro** do escopo (`UNIQUE(user_id, scope_id, key)`). Um recall em
`gale` lê `gale` **e** o escopo pessoal do perfil; nunca o escopo de `api`.

### 2.2 O agente abre uma pasta alheia

**Antes.** O escopo vinha de uma dica da superfície (`workspaceHint`) e era
re-derivado a cada turno. Um agente que lia `C:\Users\outro\secretos\api`
passava a escrever no escopo `api` — e a memória da conversa se partia ao
meio.

**Depois.** A âncora é resolvida **uma vez por sessão** e é imutável. O
caminho do arquivo lido aparece na **proveniência** do fato (de onde ele
veio), mas não move o escopo. A escada da âncora é explícita:

```
projeto vinculado à sessão
  → projeto resolvido pelo cwd
    → assinatura do repositório (remote do git)
      → raiz do workspace
        → projeto ativo do perfil
          → escopo pessoal do perfil
```

A primeira regra que produz uma identidade vence, e **nunca** é reavaliada
enquanto a sessão viver.

### 2.3 Renomear ou mover a pasta do projeto

**Antes.** O escopo era o nome da pasta. Renomear `gale` para `gale-v2`
produzia um escopo novo: a memória antiga ficava órfã, invisível.

**Depois.** A identidade do escopo é o **id do projeto** (quando o gateway
conhece) ou a **assinatura do remote** do repositório
(`host/path`, sem credenciais, sem porta, sem esquema). Renomear a pasta não
muda o escopo; mover o repositório para outro disco também não. Para pastas
sem repositório, o hash do caminho serve de identidade e os hashes antigos
ficam registrados como **apelidos** do mesmo escopo.

### 2.4 Um canal sem projeto (Telegram, Discord, WhatsApp)

**Antes.** Sem contexto de projeto, a sessão escrevia em "global" — a mesma
memória de todo mundo, do usuário, visível em qualquer lugar.

**Depois.** Nada de banner, nada de pergunta, nada de configuração. A âncora
de um canal sem projeto é o **projeto ativo do perfil**; sem projeto ativo, é
o **escopo pessoal do perfil**. O canal nunca vaza para fora do perfil e
nunca fica mudo: nos dois casos existe um escopo válido.

### 2.5 O classificador de memória falha

**Antes.** Não havia classificador; havia Herança de "o último lugar que a
superfície mandou".

**Depois.** A classificação é por **evidência** (binding estrutural,
alcançabilidade no grafo, classificador plugável com abstração, acúmulo de
reuso). E a regra que sustenta o sistema inteiro é:

> **Erro de classificação nunca descarta memória.**

O pior caso de uma classificação errada é o **rótulo** errado: o fato fica
num escopo que não era o ideal. Ele continua gravado, continua legível,
continua visível no receipt e é corrigido por acúmulo de reuso ou pelo
doctor. Uma escrita **nunca** é rejeitada por causa do escopo.

---

## 3. A escada de leitura e de escrita

**Leitura (recall).** O anchor da sessão **+** o escopo pessoal do perfil
(o `session`, quando existe). **Nunca** outro perfil. Dentro do escopo
pessoal, um gate de relevância decide o que realmente entra: um fato de
projeto arquivado como pessoal não atravessa a conversação por ser pessoal —
ele apenas **não é relevante** para o anchor atual.

**Escrita.** É assimétrica com a leitura:

| Situação | Onde o fato vai |
|---|---|
| Sem evidência suficiente | fica no **anchor** (o escopo que não vaza) |
| Bound ao projeto (paths tocados, grafo) | fica no **projeto** |
| Reutilizado em 2+ âncoras | **promovido** a `profile`, com receipt |
| Continuação de um fato existente | fica **no escopo daquele fato** (a identidade do fato é a sua origem) |

A promoção para `profile` exige evidência forte; a escrita padrão exige
apenas a âncora. Essa assimetria é deliberada: é muito mais fácil errar ao
promover (vaza para todo o perfil) do que ao não promover (perde visibilidade
dentro do projeto, e o doctor rebaixa/repromove).

---

## 4. O que o usuário **não** vê

Esta fase foi desenhada para que **nenhuma tela de configuração, nenhum
banner e nenhuma aprovação** apareçam no caminho da memória:

- Não existe "escolher o workspace" na interface.
- Não existe "aprovar esta memória?".
- Não existe lista de projetos confiáveis.
- Não existe aviso de "memória compartilhada entre projetos".

A governança é do sistema: ela classifica, isola e repara sozinha, e deixa
o resultado **auditável** — o `zavorth doctor` mostra o que está em cada
escopo, e o receipt de cada memória carrega a origem.

O único momento em que a pessoa aparece é **quando ela abre o doctor** para
ver o estado — e o `--fix` repara sozinho o que é reparável.

---

## 5. O que acontece com a memória que já existia

**Ela foi apagada.** O lançamento do produto começa com a memória zerada.
Não existe migração de dado antigo, não existe caminho de compatibilidade, e
não existe flag de "modo antigo".

A consequência é deliberada: um esquema novo que convive com o dado antigo
exigiria decidir, para cada linha antiga, qual escopo ela pertence — e essa
decisão seria **um palpite**, justamente o que a Fase 1 existe para
eliminar. Como o ambiente local tem 13 linhas (medido), o custo é
desprezível; o ganho é que **nenhuma linha antiga carrega um escopo
inventado**.

O caminho de reversão é `git revert` do commit + recriar o banco. Não há
código de migração para manter.

---

## 6. Como se verifica

| Pergunta | Onde a resposta está |
|---|---|
| O escopo sobrevive a um rename? | `tests/memory/MemoryScope.test.ts`, `tests/memory/SessionAnchorResolver.test.ts` |
| O escopo não deriva durante a sessão? | `tests/memory/SessionAnchorResolver.test.ts` (o primeiro bind vence) |
| A memória não vaza entre projetos? | `tests/memory/MemoryScopeLadder.test.ts`, `tests/memory/ScopedEpisodicMemory.test.ts` |
| Classificação errada não descarta memória? | `tests/memory/MemoryWriteScopeResolver.test.ts`, `tests/memory/MemoryWriteEvidence.test.ts` |
| O que sobrou do sistema antigo? | `npm run memory:legacy-purge:check` (falha o build) |
| O que está errado **agora**? | `zavorth doctor` (`--fix` repara o que é reparável) |

O gate textual (`scripts/check-memory-legacy-purge.ts`) é o que garante que
o "antes" não volta por descuido: `deriveWorkspaceScope`, a semântica "último
escopo visto", `workspaceHint` nas superfícies de recall, o filtro
`NULL = global`, o caminho `legacy` do gateway, a coleção `mnemos_vault`
única, o comando órfão `memory-repair` e a tabela paralela
`zavorth_learning_memory` — todos ausentes, e a ausência é verificada a cada
build. O gate lê a árvore versionada (`git ls-files`): só o código que o
repositório entrega conta, então o `.js` que um build local deixa em `src/`
não vira falso positivo.

---

## 7. Limites conhecidos (declarados, não escondidos)

- A classificação é por evidência e, portanto, **pode errar**. O erro é
  limitado, visível (receipt + doctor) e corrigido automaticamente.
- O resolvedor depende dos fatos do gateway. Um gateway inacessível não
  inventa projeto: a âncora desce a escada até a assinatura do repositório ou
  a raiz do workspace, e o escopo pessoal é o último recurso — sempre um
  escopo válido, nunca um escopo compartilhado.
- O doctor só pode rebaixar um fato para um escopo que ele **consegue ver**:
  um fato de um projeto que ainda não tem outra memória fica onde está, porque
  o escopo de destino não tem identidade conhecida.
- Um check do doctor cujas fatos não puderam ser alcançados é `skipped`,
  **nunca** "saudável".
