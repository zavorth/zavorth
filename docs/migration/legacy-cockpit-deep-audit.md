# Auditoria profunda — Legacy Desktop e Cockpit (ADR-058, 2026-12-13)

Pergunta do operador: “é impossível termos pegado tudo deles já?” Esta auditoria
enumera os dois predecessores inteiros e confere, por subsistema, o que a matriz
de paridade cobre, o que tem sucessor provado por sondagem, e o que **não** está
provado. Método: enumeração completa de diretórios/arquivos dos dois lados;
contagens por prefixo funcional; casamentos de nome (sinal fraco onde houve
reorganização); sondas dirigidas de existência de sucessor no desktop novo e no
core canônico.

## 1. Escala real (o que a matriz nunca afirmou cobrir)

| Predecessor | Total aproximado | Coberto por linhas da matriz |
| --- | --- | --- |
| Legacy `src/app` | 928 arquivos em 52 entradas | sim, por entrada de topo |
| Legacy `src/components` | 527 arquivos | **não** (sem linhas próprias) |
| Legacy `src/lib` | 335 arquivos (286 entradas) | **não** |
| Legacy `src/store` | 364 arquivos (355 entradas) | **não** |
| Legacy `src/plugins` + `sdk` + `domain` + `i18n` + demais | ~350 arquivos | **não**, exceto superfícies |
| Legacy `electron/` | 384 entradas (201 módulos sem testes) | só 3 clusters (`backend-*` 31, `companion*`, `wire-protocol*`) |
| Cockpit `ui/src/pages` | 2.959 arquivos em 42 clusters | sim, por cluster |
| Cockpit `ui/src` (não-pages) | ~3.700 arquivos (`components` 1.195, `lib` 804, `domains` 350, `app` 407…) | **não** |
| Cockpit `src/` | 95 entradas de topo; maiores: `agents` 3.030, `gateway` 2.988, `infra` 1.920, `config` 1.293 | sim, por 12 clusters — com omissões (ver §3) |
| Cockpit `extensions/` e `packages/` | 12 + 36 diretórios | sim, por diretório |

Conclusão estrutural: a matriz prova paridade de **superfícies de usuário** e de
**clusters nomeados**. Ela nunca foi um inventário arquivo-a-arquivo dos
subsistemas internos. Qualquer afirmação de “pegamos tudo” nesse nível seria
falsa sem esta auditoria — e mesmo com ela, ver §4.

## 2. Legacy Desktop — veredito por subsistema interno

Sondagens de sucessor no desktop novo (existência + papel equivalente):

- **Anotação no preview** (`preview-annotate` 12, `preview-act` 9, `annotate-evidence`):
  sucessor real em `core/workspace/previewOverlayStore.ts` (pilha de anotações,
  pins, modo de anotação) + DevPreviewPane. **Coberto.**
- **Ghost streamer** (`store/ghost*`, `lib` correlatos): sucessor em
  `core/workbench/GhostStreamer*`. **Coberto.**
- **Find in page** (`lib/find-in-page*`, `store/find-in-page`): sucessor FindBar
  do shell, exercido no harness live. **Coberto.**
- **PDF** (`components/pdf-viewer`): sucessor `StudioPdfViewer` na zona studio.
  **Coberto.**
- **Branch/fork de sessão** (`lib/session-branch-tree`): `branchSession` no
  SessionBus. **Coberto.**
- **Busca de sessões** (`lib/session-search`): sem biblioteca dedicada nova;
  comportamento absorvido pela busca da sidebar/paleta/Command Center.
  **Absorvido, não portado 1:1.**
- **Idle mount** (`components/idle-mount.tsx`, montagem preguiçosa por ociosidade):
  **nenhum equivalente encontrado** no desktop novo (padrão lazy/Suspense cobre
  parte do efeito). Gap menor de performance, sem impacto funcional direto.
- **Free tier** (`store/free-tier*` 4+, `components/free-tier` 4, billing):
  apenas menção na Statusbar nova; fluxo de setup/sign-in específico do free
  tier **não mapeado** — onboarding/ValueHub absorvem parcialmente.
- **Electron legado além dos 3 clusters** (~350 entradas, 88 prefixos):
  `hud-*` (23), `desktop-*` (16), `window/windows` (24), `update` (11), `ssh` (10),
  `voice` (10), `bootstrap` (9), `connection` (9), `git` (9), `remote` (9),
  `gateway` (8), `oauth` (8), `profile` (8), `pool` (10) etc. O electron novo tem
  66 módulos contra 201 legados: houve **consolidação** em `bridge/` (managers
  por domínio: SystemBridge, TerminalPtyBridge, ProfileBackendManager…) e
  `surfaces/`. Casamento de basename é só 10% — esperado sob consolidação, mas
  significa que a equivalência é por comportamento dos managers, não por arquivo.
  O cluster `backend-*` foi auditado item a item na Fase 2 (parciais nomeados:
  probes, release-gate, serve-support, command sem módulo 1:1). Os demais
  prefixos **não têm auditoria item a item** — têm sucessores plausíveis por
  domínio (updater/, surfaces/, bridge/), sem prova exaustiva.
- **assistant-ui** (170 arquivos em components): substituído pela stack de chat
  do `@zavorth/ui` + zonas conversations. Substituição de biblioteca, não porte.
- **plugins/sdk legados** (158+7): sucessor é o kernel de plugins do desktop novo
  em nível de superfície (matriz `legacy:contrib` etc.); SDK interno não portado
  1:1 (contratos novos em core/plugins).

## 3. Cockpit — veredito por área

- **`src/skills` (152), `src/hooks` (47), `src/utils` (31)**: omitidos dos membros
  dos clusters na matriz (documentação, não ausência de sucessor). Sucessores
  existem: skills em `src/domain/ecosystem/skills`, hooks de lifecycle em
  `src/domain/ecosystem/plugin-sdk` (`registerHook`), utils em `src/utils`.
  Membros corrigidos no gerador nesta auditoria; estados das linhas não mudam.
- **`ui/src` não-pages** (`components`, `domains`, `lib`, `app`, `api`, `features`,
  `sovereign`, `plugins`, `styles`): nenhuma linha própria. Veredito: internos da
  SPA SOLID aposentam com o Cockpit (Fase 6); a lógica equivalente vive nos
  domínios canônicos e nas zonas do desktop — provado por página (matriz), não
  por arquivo interno.
- **`extensions/knowledge` (381 arquivos)**: sucessor substantivo no domínio de
  memória (`ZavorthKnowledgeDistillerService`, `ZavorthWorkspaceKnowledgeService`
  etc.), além do wiki já auditado na Fase 3. Linha segue `ported` por evidência
  de nome; equivalência fina por operação **não** foi refeita nesta auditoria.
- **Cluster infra-gov**: shims `compat`, `docker-healthcheck`, `entry.*` com
  decisão individual registrada na Fase 3 (aposentar na Fase 6). A linha do
  cluster está `ported` via evidência de observability — os shims, individualmente,
  são aposentados, não portados (decisão explícita, não omissão).

## 4. Resposta direta ao operador

1. **Superfícies de usuário: pegamos tudo, com evidência.** Toda entrada de
   `legacy/src/app`, toda página do cockpit e todo diretório de
   extensions/packages têm linha na matriz com sucessor verificado em disco e,
   nos casos `ported`, teste de evidência. Os únicos parciais honestos são
   `deep-research` (contrato não portado, sem consumidor) e os resíduos nomeados
   de `backend-*`/`memory-wiki`.
2. **Subsistemas internos: não está provado que pegamos tudo — e a suspeita é
   procedente.** A matriz não enumerava components/lib/store do legado (~1.250
   arquivos), ~350 arquivos do electron legado fora dos 3 clusters, nem os
   internos do `ui/src` do cockpit (~3.700 arquivos). A incorporação nesses
   níveis se deu por **reorganização e consolidação** (menos arquivos, managers
   maiores, zonas no lugar de pastas), com sucessores sondados e encontrados na
   maioria dos casos — mas com contraexemplos concretos: `idle-mount` sem
   equivalente, fluxo `free-tier` não mapeado, e nenhum item a item para os
   prefixos electron além de `backend-*`.
3. **Consequência prática**: deletar legado+cockpit hoje apagaria subsistemas
   internos cuja equivalência é plausível e amostrada, porém não provada
   exaustivamente. Isso é exatamente o tipo de aposentadoria que a Fase 6 existe
   para evitar por omissão.

## 5. Recomendação antes da Fase 6

1. Expandir o gerador da matriz para enumerar, com linhas próprias: clusters do
   electron legado por prefixo funcional (bootstrap/connection/desktop/gateway/
   hud/oauth/pool/profile/remote/ssh/terminal/update/voice/windows…), grupos de
   `lib`/`store`/`components` do legado, e uma linha de aposentadoria explícita
   para os internos do `ui/src` do cockpit. Estados nascem `partial` até haver
   evidência por grupo — baseline sobe **com justificativa registrada**, nunca em
   silêncio.
2. Fechar ou aposentar formalmente os achados concretos: `idle-mount` (decidir:
   portar helper ou aceitar lazy/Suspense como substituto documentado),
   `free-tier` (mapear para onboarding/ValueHub ou aposentar com razão).
3. Só então reavaliar os gates da Fase 6. A assinatura do operador permanece o
   último passo, fora do escopo desta auditoria.
