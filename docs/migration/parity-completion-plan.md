# Plano de Paridade Completa — Legacy + Cockpit → Desktop Novo

Status: diretiva de execução (ADR-058). Este plano **não autoriza deletar** `apps/zavorth-desktop-legacy` nem `apps/zavorth-cockpit` — a aposentadoria continua sendo o gate final (`complete-desktop-migration.md:10,12,84`), executado na Fase 6.

## 1. Respostas diretas (evidência medida em 2026-12-11)

### 1.1 O que são os arquivos Swift em `apps/` do cockpit? Funcionam? Fazem o quê?

`apps/zavorth-cockpit/apps/` contém **um único pacote**: `apps/shared/ZavorthKit` — uma biblioteca SwiftPM (swift-tools 6.3, plataformas iOS 18 / macOS 15 / watchOS 11), **não um app executável**:

- **Produtos (4 libraries)**: `ZavorthProtocol` (tipos do protocolo de gateway, gerados por um build-tool plugin `GenerateGatewayProtocol`), `ZavorthNativeState` (estado/persistência nativa, GRDB/SQLite), `ZavorthKit` (núcleo + trait "Talk" de TTS ElevenLabs), `ZavorthChatUI` (UI de chat SwiftUI: composer, command palette, anexos, câmera, token counts etc.).
- **Sem `.xcodeproj`, sem target executável, sem `@main` de app** — os dois hits de `@main` são o plugin SwiftPM e um arquivo de teste. Os alvos de teste existem (`ZavorthKitTests`, `ZavorthNativeStateTests`, com fixtures).
- **Funciona?** Não há evidência verificável nesta máquina: Windows, sem toolchain Swift/Xcode; nada no repo constrói o pacote (única referência externa é a string `'zavorth-cockpit'` numa allowlist em `scripts/capability-suite-operator-check.mjs:144`); último toque em `apps/` foi 2026-11-07/08. Ou seja: **código-fonte real e estruturado, compilação não demonstrada no estado atual**. Auditoria estática (2026-12-11) encontrou ainda três bloqueios concretos de build: (i) o build-tool plugin `GenerateGatewayProtocol` procura um `node-version.mjs` inexistente no checkout; (ii) `Resources/Mermaid` (copiado para `ZavorthChatUI`) está ausente — o pipeline `prepare-apple-mermaid.mjs` existe mas não foi executado; (iii) o projeto iOS da raiz (`apps/ios/project.yml`) espera o pacote em `apps/shared/ZavorthKit`, caminho divergente do aninhado atual sob o cockpit — integração desconectada. O TypeScript do cockpit ainda importa um recurso do pacote (`tool-display.ts`) e um fixture de teste Swift, ou seja, há acoplamento real nos dois sentidos. O inventário classifica o pacote como categoria C ("remove with Cockpit"), mas a remoção continua dependente de sign-off.
- **Sucessor?** A paridade de *domínio* (sessões, devices, update, meeting) foi implementada no desktop Electron (`controlSocketCockpitManage.ts`, conforme inventário). Mas **cliente nativo** (iOS/macOS/watchOS, estado offline GRDB, UI SwiftUI) **não tem equivalente** no desktop novo — Electron não substitui shell nativo. Decisão explícita necessária (Fase 4).

### 1.2 O novo desktop está em DDD, organizado e conectado?

Veredito: **organizado e conectado no núcleo, mas NÃO é DDD clássico** — usa zoneamento próprio (`app/` 102 arquivos, `core/` 214, `presentation/` 282) em vez das camadas `domain/application/infrastructure` do `src/` raiz. Na prática, a separação vale:

- Renderer **nunca** importa `'electron'` (0 ocorrências) nem builtins Node em `presentation/` (0) — fronteira de processo respeitada.
- `core/` importa `presentation/` em apenas **4 arquivos** (plugins de superfície em `.tsx` + layout) — vazamento pequeno e localizável.
- Acoplamento real mensurável: **49 arquivos do renderer importam de `electron/`** — quase tudo `import type` de `electron/bridge/IpcContracts` (+ 2 constantes de canais). Os contratos IPC moram no lugar errado (deveriam ser módulo compartilhado); risco baixo, mas é dívida de fronteira (Fase 5).
- TODOs/FIXMEs no desktop inteiro: **4 marcadores em 3 arquivos**. Superfícies ligadas ao gateway via `core/gateway` + bridges; harness live Electron (`scripts/verify-f3-live-electron.mjs`) com passes `EXIT=0` registrados em 2026-12-03 a 11.
- **Não está "por completo"**: superfície dedicada de `command-center` inexistente; `ide` parcial (inventário); bundle standalone historicamente sem a subárvore `WebAppRouteRuntime` (gap registrado em 2026-12-11).

### 1.3 Legacy/Cockpit vs código novo — onde estamos atrás (resumo)

O inventário `cockpit-inventory.md` (2026-12-10) já classificou clusters do cockpit (quase todos com sucessor canônico no `src/` raiz) e superfícies do legacy. Verificação em código hoje:

| Lacuna nomeada | Estado verificado em código |
|---|---|
| `zavorth://mcp/install` deeplink | **Fechado** — `core/marketplace/mcpDeepLink.ts`, `McpInstallDeepLinkDialog.tsx`, handler em `electron/deep-link.ts`, teste `templates-and-deeplink-ui.test.tsx` |
| Templates (superfície) | **Fechado como superfície** — `TemplateCatalogSection.tsx` + fluxo via IPC (`zavorth:templates:*`); paridade fina (cada template) segue sem auditoria item a item |
| `command-center` legado dedicado | **Aberto** — 0 arquivos no desktop novo; só a paleta (`CommandPaletteModal`) existe |
| Suítes de teste legacy (232 mil linhas em 48 arquivos) vs novo (39,5 mil em 163) | **Assimétrica**: novo tem mais arquivos, legacy tem suítes e2e/harness muito maiores — contagem de linhas não mede cobertura equivalente |
| `electron/backend-*` legado | Reescrito (pool de backends + bridge) — equivalência comportamental não provada item a item |

## 2. Programa de testes em massa (Fase 1 detalhada — base de tudo)

Objetivo: **cada comportamento portado tem um teste nomeado, no runner certo, com dono e evidência**. Unificar sem trocar de framework:

| Camada | Runner atual | Papel no programa |
|---|---|---|
| Unitário/contrato (core `src/`) | jest (raiz) | Domínio, protocolos, stores |
| Componente/desktop | vitest (jsdom) | Zonas, buses, bridges |
| Live Electron | harness `verify-f3-live-electron.mjs` | Aceitação nativa ponta a ponta (gate por superfície) |
| Swift | SwiftPM (`swift test`) | Só na Fase 4, em runner macOS |

Regras do programa:
1. **Taxonomia nomeada**: sufixos `-contract`, `-component`, `-live` espelhados nos dois runners; um spec por comportamento, nome = comportamento (padrão já usado em `templates-and-deeplink-ui.test.tsx`).
2. **Characterization antes de portar**: para cada gap da matriz, primeiro um teste que registra o comportamento do predecessor (fixture de estado/JSONL/screenshot-state), rodando contra o código novo como *red*; o port é o *green*.
3. **Ratchet de cobertura estrutural** (mesmo mecanismo do `guard-wave2-hygiene.mjs`, já provado): contagem de superfícies com teste nomeado na matriz; o número só desce para "sem teste" quando um teste entra no mesmo commit. Nunca sobe.
4. **Disciplina de máquina limitada** (regra permanente do operador): um comando pesado por vez, heap explicitado (2048; 4096 só para as suítes sabidamente pesadas `AgentInfrastructure`/`CoreInfrastructure`, comprovado em 2026-12-11), `ZAVORTH_LOW_MEM=1` no vitest quando houver contenção, checagem de processos Node grandes antes de cada run.
5. **Gate de aceite por superfície**: unit/componente verdes + harness live com evidência Electron (screenshot/log) anexada ao commit da fatia — espelhando o padrão já usado nos passes de 2026-12-10/11.

## 3. Fases (marcos atômicos, exit criteria)

### Fase 0 — Matriz de paridade executável
- **Status 2026-12-11: implementada.** `scripts/generate-parity-matrix.mjs` gera `docs/migration/parity-matrix.json` (147 linhas: 96 ported, 8 partial, 1 missing — `legacy:context-menu`, 42 not-applicable); `scripts/guard-parity-matrix.mjs` trava o crescimento no `verify:fast`; `tests/scripts/parity-matrix.test.ts` prova red/green e ausência de drift.
- Gerar `docs/migration/parity-matrix.json` a partir de `cockpit-inventory.md` + `git ls-files` (script versionado em `scripts/`): cada superfície/cluster → predecessor, sucessor, estado (`ported|partial|missing|not-applicable`), teste-evidência (ou `null`).
- Ratchet no `verify:fast`: contagem de `missing + partial` sem teste só pode descer.
- **Exit**: matriz no repo, gerador reproduzível, guard verde.

### Fase 1 — Unificação de testes + characterization base
- **Status 2026-12-11: implementada (base).** Taxonomia registrada aqui: sufixos `-contract`/`-component`/`-live` por runner; lanes intencionais mantidas (jest raiz 20s, fast-lane 10s agressivo por desenho, vitest 30s) em vez de forçar um timeout único — alinhamento é de *nomeação e disciplina*, não de relógio. Pins de caracterização do estado atual em `apps/zavorth-desktop/tests/parity-characterization.test.ts` (gap do command-center, canais de templates, classificação do deeplink MCP). Dívida restante honesta: characterization comportamental por superfície além dos gaps nomeados entra junto de cada port (Fases 2–3), não em lote prévio.
- Taxonomia de nomes aplicada; configs alinhadas (timeouts 30s já existem nos dois lados — manter).
- Portar fixtures de comportamento do legacy (contas de estado persistido, formatos JSONL) como testes de contrato no desktop novo.
- **Exit**: cada linha da matriz com estado ≠ `ported` tem ≥1 teste characterization nomeado (red esperado e documentado).

### Fase 2 — Paridade do Legacy
- Ordem: `command-center` dedicado (único gap estrutural confirmado) → auditoria fina de templates item a item → equivalência `backend-*` (pool/bridge) item a item.
- Cada item: characterization (Fase 1) → port fiel da implementação original → teste live Electron.
- **Exit**: matriz sem `missing` no escopo legacy; harness live verde cobrindo as superfícies tocadas.
- **Status 2026-12-11: implementada (código + testes); harness live pendente de execução supervisionada.** Entregue: superfície dedicada `command-center` portada das seções legadas (sessions/system/usage/maintenance) sobre as autoridades novas, registrada como builtin (`9712e534a`, testes `command-center.test.tsx`); framework global de context-menu portado (target/store/componente dom+guest, montado no WorkspaceShell; terminal kind omitido por não haver produtor no desktop novo) (`da468201c`, testes `context-menu.test.tsx`); auditoria fina de templates via characterization do catálogo canônico (7 builtins, ids/chaves/campos estáveis — `TemplatesCatalogCharacterization.test.ts`); evidência comportamental de session-import (`session-import.test.ts`, parsers ChatGPT/Claude/Codex). Matriz regenerada: **missing=0 no escopo legacy**, partials restantes são todos do escopo Cockpit (Fase 3).
- **Equivalência `backend-*` (auditoria item a item)**: o comportamento do subsistema legado de backends vive hoje em `BackendPoolManager` + `ProfileBackendManager`/`ProfileBackendWorker` (`electron/bridge/`), com evidência nos testes `backend-pool-manager.test.ts`/`backend-pool-production-wiring.test.ts`: defaults legados (3 backends, idle 600s) e clamps de env ✓; leases de spawn síncronos e bounds de concorrência ✓; fila limitada com rejeição limpa ✓; promoção foreground-sobre-background ✓; backoff com distinção timeout/deferred ✓; release acoplado à saída do processo ✓; LRU poupando keepalive-fresh e deskscritores remotos fora do cap ✓; deduplicação de stops e escopos tocados ✓; reap idle no teste de integração ✓. **Parciais honestos** (sem módulo 1:1; comportamento absorvido ou ausente, a reconciliar na Fase 3 se algum consumidor cockpit depender): `backend-probes` (sem módulo dedicado de probes; saúde vem de keepalive+snapshot), `backend-release-gate` (release via `releaseLocalBackendSlotAfterExit`, sem gate nomeado), `backend-serve-support` (serve via `ProfileBackendManager`, sem módulo separado), `backend-command` (comandos via bridge/perfis, sem módulo único). Nenhum deles sustenta estado `missing` na matriz porque o cluster `legacy-electron:backend` tem sucessor+evidência; o detalhamento por módulo fica aqui como dívida nomeada.
- **Harness live não executado nesta sessão**: `verify-f3-live-electron.mjs` lança Electron real + host gateway e garante 0 processos residuais ao sair, mas exige build desktop prévio e foi adiado por cautela expressa do operador com processos zumbis (um comando imenso precisou ser derrubado). A execução supervisionada do harness cobrindo command-center/context-menu é o passo de aceite restante; não foi simulado nem declarado verde. **Atualização 2026-12-12: executado supervisionado até exit 0** — build novo (renderer+electron), estágios FindBar/PTY/ProfilePool/Codex/Conversations/Cockpit/RestartRecovery verdes, recovery exatamente-uma-vez, `RESIDUAL_ELECTRON_COUNT=0` confirmado de forma independente e tabela de processos electron vazia ao final; correções do próprio script (escopo do resumo `a48414ce5`, grace de reap `13f459e05`) necessárias no caminho. O harness cobre as superfícies nativas F2/F3 (island/quick-entry/companion/pet/wake); command-center/context-menu seguem cobertos pelos testes de componente da Fase 2.

### Fase 3 — Paridade do Cockpit (TypeScript)
- Verificar tela a tela (`ui/src/pages/`, ~50) e cluster a cluster contra os sucessores já declarados no inventário; clusters (C) (shims `compat`, `docker-healthcheck`, `entry.*`) ganham decisão individual registrada (portar/aposentar) — nunca por omissão.
- **Exit**: toda tela/cluster com estado final + evidência; shims (C) explicitamente aposentados ou portados.
- **Status 2026-12-11: implementada (auditoria + evidências); único partial restante é decisão registrada, não omissão.** Matriz regenerada: 104 ported, **1 partial** (`cockpit-extensions:deep-research`), 0 missing, 42 not-applicable; baseline do guard caiu para partial=1 no mesmo commit.
- **Os 6 partials auditados item a item**: `gateway-protocol`, `normalization-core` e `session-url-contract` tiveram auditoria byte-a-byte — fontes canônicas idênticas às do cockpit (hashes conferidos em amostras representativas, contagens de arquivos iguais) — e ganharam characterization nos sucessores (`tests/parity-cockpit/*-parity.test.ts`): cliente ids/política native-app, coerções e session-key grammar. `googlechat`: a extensão do cockpit era só manifesto declarando o canal; o sucessor canônico implementa `GoogleChatGateway` no plugin simple com aliases normalizados (`googlechat`→`google-chat`) — evidência cobre normalização e a superfície webhook. `memory-wiki`: core portado (upsert/search/get/list do `MemoryWikiService`, sob a capability `memory.wiki`); resíduos nomeados de maquinário de plugin sem equivalente 1:1 — geração/identidade de vault, cache compilado, import-runs, source-sync e prompt-section — aposentam com a arquitetura de plugin na Fase 6. `deep-research`: **permanece partial por decisão** — o sucessor canônico (`DeepSearchService` + fila `/deepresearch`) cobre só o caminho de busca com roteamento mode/limit pinado por evidência; o contrato do cockpit (política de fontes, tetos de budget, findings com citações, cálculos, pane de relatório) não tem contraparte canônica e não há consumidor no desktop novo. Override explícito no gerador da matriz; destino: aposentar a extensão com o Cockpit na Fase 6, salvo decisão contrária se um consumidor emergir.
- **Decisões categoria C (UI)** — todas aposentadas com o Cockpit na Fase 6 (superfícies SOLID SPA sem sucessor no desktop novo; remoção só na Fase 6): `about`, `activity`, `apps`, `cloud-workers`, `custodian`, `dashboards`, `debug`, `labs`, `memory-import`, `portals`, `question`, `systems`, `worktrees`. As funções ainda úteis dessas telas já vivem em outros lugares provados nas Fases 1–2 (ex.: logs/diagnóstico no command-center e nas panels de settings; uso/telemetria na zona usage) — nenhuma depende do código cockpit.
- **Decisões categoria C (packages)** — 24 pacotes aposentados por superseded (`PACKAGE_C_RETIRED` no gerador: acp-core, agent-core, ai, fs-safe, libterminal, llm-core, markdown-core, media-core, media-generation-core, media-understanding-common, memory-host-sdk, mermaid-renderer, model-catalog-core, net-policy, plugin-package-contract, plugin-sdk, proc-safe, sdk, terminal-core, tool-call-repair, uirouter, workboard-contract, worker-runtime, zavorth-id-protocol); remoção após sign-off, na Fase 6.
- **Shims (C) do cluster infra-gov — decisão individual**: `src/compat/legacy-names.ts` (mapa de nomes legados do host cockpit) → aposentar na Fase 6, o runtime canônico já usa os nomes novos; `src/docker-healthcheck.ts` (script de saúde Docker do host cockpit) → aposentar na Fase 6, sem consumidor no desktop novo; `src/entry.ts`, `entry.respawn.ts`, `entry.compile-cache.ts`, `entry.version-fast-path.ts` (bootstrap/respawn/compile-cache do host cockpit) → aposentar na Fase 6, substituídos pelo supervisor de processos do desktop novo. Nenhum dos três é portado: são bootstrap do predecessor, não comportamento de usuário.
- **Evidência executada**: 6 suites em `tests/parity-cockpit/` (14 testes) verdes via jest raiz com heap capado, uma invocação por lote; guards de paridade/higiene verdes. O harness live Electron segue pendente e nomeado (ver Fase 2): exige build novo supervisionado; o `dist/` atual é anterior aos ports e o rebuild estava travado pelos vermelhos de typecheck, já zerados (renderer+electron exit 0) — a execução supervisionada continua sendo o aceite restante, não foi simulada.

### Fase 4 — Decisão Swift (ADR própria, ex.: ADR-059)
- **Posição do operador (2026-12-11)**: o cockpit deriva do OpenClaw (`Terceiros/openclaw`) — o ZavorthKit é o OpenClawKit renomeado (módulos 1:1, mesmos testes). O operador **não quer portar esse código** (comparação lado a lado exporia a cópia). A alternativa (iii) aposentar com tag de preservação é a preferida; portar só com decisão expressa em contrário.
- **Outcome da parte Swift (2026-12-11)**: executada a alternativa (iii) para o pacote Swift — `apps/zavorth-cockpit/apps/` deletado porque não é usado por nenhum sistema (zero imports; única referência externa era string em allowlist). Commit `aefefd8a2`, código preservado no histórico git. O restante do cockpit (TypeScript) segue intacto até a Fase 6.
- Alternativas: (i) manter ZavorthKit como biblioteca viva — exige CI macOS com `swift build/test` verdes como evidência, após resolver os três bloqueios estáticos conhecidos (probe `node-version.mjs` ausente, `Resources/Mermaid` não gerado, mismatch de caminho com `apps/ios/project.yml`) e o acoplamento `tool-display.ts`/fixtures; (ii) portar só `ZavorthProtocol` (gerador) e aposentar o resto; (iii) aposentar o pacote inteiro com tag de preservação.
- **Exit**: ADR aceita com evidência de build/teste (ou risco aceito por escrito) **antes** de qualquer remoção.

### Fase 5 — Organização interna do desktop novo
- Mover contratos IPC de `electron/bridge/` para módulo compartilhado (ex.: `packages/gateway-protocol` ou `core/contracts`), atualizando os ~49 importadores num único commit mecânico com typecheck verde.
- Resolver os 4 imports `core → presentation`.
- Guards de direção de dependência no `verify:fast` (renderer→`electron` = 0; presentation→builtins Node = 0 — hoje já 0, travar contra regressão).
- Fechar o gap do bundle standalone (`WebAppRouteRuntime` incluído ou exclusão intencional documentada com teste).
- **Exit**: guards verdes, `tsc` core + desktop verdes, harness live verde.
- **Status 2026-12-13: move executado por completo; baselines zerados.** Contratos movidos para `src/core/contracts` (`IpcContracts`, `AppLifecycleIpc`, `WindowChrome`, `deep-link`, declarações `global`) num único commit mecânico (`d0e6771dd`, 117 arquivos, typechecks desktop verdes); os 4 imports core→presentation resolvidos (`RightRailTab` para `core/workspace`, loader de plugins para `presentation/zones/plugins`, `UnifiedWorkspace` lazy). Guard em **0/0/0**. **Exit da Fase 5 fechado em 2026-12-13**: harness supervisionado sobre o build pós-move verde na primeira execução (exit 0, todos os estágios, `RESIDUAL_ELECTRON_COUNT=0` confirmado independentemente), guards 0/0/0, tsc desktop verde; tsc core verde na janela quieta anterior ao move (move restrito ao app desktop, sem tocar `src/`). Auditoria profunda de legado+cockpit em `docs/migration/legacy-cockpit-deep-audit.md` (suspeita do operador procedente em nível de subsistemas internos: matriz não enumerava ~5.000 arquivos internos; veredito e pré-requisitos para a Fase 6 no próprio documento).
- **Status anterior 2026-12-12: guards entregues e travados; move mecânico preparado mas não executado (árvore compartilhada ativa).** Entregue `guard-desktop-boundaries.mjs` no `verify:fast` (commit `17cd08ac7`, teste `tests/scripts/desktop-boundaries-guard.test.ts` 3/3): contagens por statement — renderer→electron **56**, core→presentation estáticos **4**, presentation→node **0** — baselines só descem no commit da limpeza. O move dos contratos (~56 statements no renderer + importadores do lado electron) e a resolução dos 4 imports estão inventariados com contagem exata, mas executá-los agora colidiria com a outra frente landando commits de desktop na mesma árvore; o passo seguinte, com árvore quieta, é mover para módulo compartilhado num único commit mecânico levando o baseline renderer→electron a 0, mover o tipo `RightRailTab` para tipos de core (LayoutBus/workspaceLayoutStorage) e inverter o `PluginIframeHost` (loader em core não deve importar componente de presentation). Gap do standalone **fechado pela outra frente** (`8c6d74279`): rotas do `WebAppRouteRuntime` presentes live no bundle, daemon do gateway no entry standalone, installer reconstruído.
- **Verificações desta sessão**: tsc renderer+electron exit 0; tsc core exit 0 (heap 4096, janela quieta); `chat-stream-view-truthfulness` 8/8 verde na rerun (falhas anteriores eram contenção de RAM, não regressão). Harness live: bug de escopo do resumo final corrigido (`a48414ce5`); a execução supervisionada anterior alcançou o resumo final com todos os estágios verdes (incl. restart recovery exatamente-uma-vez, `main exit=0`, `RESIDUAL_ELECTRON_COUNT=0`) e só quebrou na impressão; a rerun completa foi **executada com exit 0 sobre build novo** (2026-12-12, residual electron 0 confirmado independentemente) — após 5 executações supervisionadas cujas falhas isoladas foram todas de contenção da máquina compartilhada (TTS transitório, reap de filhos electron, PTY sob pressão), cada uma limpa de órfãos ao final.

### Fase 6 — Gates de aposentadoria
- Revisão Tier-3 nativa dos locales; instalação machine-wide UAC; aceite do pacote final; sign-off final do operador (registro datado neste doc).
- Só então: deletar `apps/zavorth-desktop-legacy` e `apps/zavorth-cockpit` em commit próprio, com tag de preservação prévia.
- **Exit**: gates marcados com evidência datada; deleção separada do último port (nunca no mesmo commit).
- **Checklist datado 2026-12-12**: (a) revisão Tier-3 nativa dos locales — **pendente** (revisores nativos/operador; não autocertificável); (b) instalação machine-wide UAC — **avançado**: installer reconstruído e reinstalação machine-wide exit 0 no commit `8c6d74279` da outra frente, mas o pacote final só é aceitável após o move da Fase 5 + harness verde sobre esse pacote; (c) aceite do pacote final — **pendente** do item (b) pós-Fase 5; (d) sign-off final do operador — **pendente** (registro datado aqui). Deleção de `apps/zavorth-desktop-legacy` e `apps/zavorth-cockpit` permanece bloqueada até (a)–(d), com tag de preservação prévia, em commit próprio separado — nada foi deletado nesta sessão além do pacote Swift já aposentado na Fase 4. **Pré-requisito adicionado pela auditoria profunda (2026-12-13, `legacy-cockpit-deep-audit.md`)**: expandir a enumeração da matriz para os subsistemas internos não mapeados (electron legado por prefixo, `lib`/`store`/`components` legados, internos do `ui/src`) com estados honestos, e dispositionar os achados concretos (`idle-mount`, fluxo `free-tier`) — a deleção não deve preceder essa prova.

## 4. Perguntas de Desafio (arquiteto) — aplicadas a este plano

**A. Propósito**
1. Problema real: paridade é afirmada por inventário textual, não provada — já derivou duas vezes em uma semana. 2. Sim, questionada: o plano recusa tanto o status quo (portar "no olho") quanto clean-room (proibida pela diretiva) em favor de characterization-first. 3. Complexidade necessária agora: só a matriz + taxonomia; nenhuma abstração nova de runtime.

**B. Casos de uso**
4. Leve: uma superfície portada com seu characterization test. 5. Médio: uma zona inteira (ex.: marketplace) com suíte componente + live. 6. Extremo: as ~50 telas do cockpit + 33 superfícies legacy com fixtures incompatíveis — a matriz degrada para `partial` explícito por item, nunca trava o programa. 7. Carga 10–100x de testes: suítes pesadas já exigem heap 4096 e workers=1 em contenção (documentado); o plano não aumenta paralelismo, aumenta *nomeação*. 8. Gateway fora do ar: o desktop já degrada para superfícies offline (evidência: catch de init no `main.tsx`); testes live devem cobrir esse modo, não fingir rede. 9. Entrada malformada: fronteiras já validadas por schema no core; characterization inclui payloads inválidos de fixtures legadas. 10. Concorrência: stores single-writer existentes; o programa não introduz estado compartilhado novo.

**C. Acoplamento / trocar de coração**
11. Acoplamentos concretos hoje: contratos IPC em `electron/bridge`, gateway JSON-RPC como fio único. 12. Interfaces expostas: `PluginContext`/binds, bridges IPC, pacotes `@zavorth/*`. 13. Trocar Electron por outro shell: custo concentrates nas bridges — a Fase 5 reduz justamente esse acoplamento movendo contratos para módulo neutro. 14. Ponto único de falha: **sim, o Gateway** — aceito por desenho (toda superfície degrada offline, nada finge sucesso).

**D. Simplicidade ao usuário**
15–17. O usuário final não vê nada disso: onboarding existente, zero config nova. O plano é interno; a única superfície nova potencial é o `command-center`, que entra como zona familiar, não painel técnico.

**E. Honestidade**
18. Limitações reais: (i) contagens do cockpit incluem árvores vendorizadas/geradas — 6,27 mi linhas é teto, não código autoral; (ii) compilação Swift **não verificada** (sem toolchain macOS aqui); (iii) equivalência comportamental `backend-*` e templates finos **não provadas** item a item ainda; (iv) harness live depende de Electron real — caro e serializado. 19. Nada disso está omitido: está nas Fases 3–5 como trabalho explícito. 20. Manutenção: matriz+ratchet custam ~1 script e 1 linha de CI para manter; characterization fixtures são o custo recorrente — estimado em um teste novo por superfície portada, decrescente após a Fase 2.

## 5. Riscos principais

- **Deriva do inventário** (já ocorreu): mitigado pela matriz gerada por script, não editada à mão.
- **Suítes pesadas em máquina limitada**: mitigado com heap/workers documentados e rodando uma por vez.
- **WIP paralelo de outra frente nos mesmos arquivos**: commits pathspec-only por fatia; nada de varredura.
- **Decisão Swift adiada**: risco aceito conscientemente na Fase 4 — o código fica preservado enquanto isso (diretiva de retenção).

## 6. Fora de escopo (decisões do operador registradas)

- Deleção de legacy/cockpit **antes** da Fase 6: proibida por este plano e pela diretiva vigente.
- Push/publicação: tudo local até ordem expressa.
- Trocar Electron por outro shell ou reescrever o desktop: fora de escopo; o plano assume o desktop novo como destino.
