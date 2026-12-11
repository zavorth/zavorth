# Inventário do Cockpit (zavorth-cockpit)

> Levantamento bruto, feature por feature. **Sem avaliação de qualidade e sem
> decisão de destino ainda** — a classificação (sucessor existe / portar lógica /
> remover) é o passo seguinte, feito com o operador.
>
> Data: 2026-11-14. Escopo: `apps/zavorth-cockpit` (pacote `@zavorth/cockpit`,
> "Sovereign Dashboard").

## O que o cockpit é (estrutura)

| Parte | O que é |
|---|---|
| `ui/` | O dashboard em si — SPA **Solid 2** (não React), servido pelo gateway como `dist/control-ui` |
| `src/` | O runtime backend do cockpit (agentes, gateway, sessões, comandos, canais...) — o "terceiro corpo" citado na unificação |
| `apps/` | Sub-aplicativos do cockpit |
| `extensions/` | Extensões do cockpit |
| `packages/` | Pacotes internos do cockpit |

## Parte 1 — Features do dashboard (`ui/src/pages/`, ~50 telas)

| # | Tela (rota) | O que é (inferido do nome/rota) |
|---|---|---|
| 1 | about | Sobre o produto/sistema |
| 2 | activity | Feed de atividade/eventos recentes |
| 3 | agents | Gestão de agentes (personas) |
| 4 | agents-home | Painel inicial de agentes |
| 5 | approval | Detalhe de uma aprovação pendente |
| 6 | approvals | Central de aprovações (permissões) |
| 7 | apps | Aplicativos/ativos do sistema |
| 8 | channels | Canais (Telegram, Discord, Slack...) |
| 9 | chat | Conversa/sessão de chat (múltiplas sub-rotas) |
| 10 | cloud-workers | Workers em nuvem |
| 11 | codex | Superfície de código/CLI embutida |
| 12 | config | Configuração do sistema |
| 13 | connection | Conexão/gateway ativo |
| 14 | cron | Agendamentos (cron jobs) |
| 15 | custodian | "Custodian" — superfície de governança/manutenção (verificar) |
| 16 | dashboards | Dashboards do operador |
| 17 | debug | Diagnóstico/debug |
| 18 | device | Dispositivo (este aparelho) + permissões do dispositivo |
| 19 | devices | Lista de dispositivos pareados |
| 20 | labs | Features experimentais |
| 21 | logs | Logs do sistema |
| 22 | marketplace | Marketplace de plugins/extensões |
| 23 | meetings | Reuniões (meeting-bot) |
| 24 | memory-import | Importação de memória |
| 25 | model-providers | Provedores de modelo |
| 26 | model-setup | Setup de modelo |
| 27 | new-session | Nova sessão |
| 28 | plugin | Detalhe de um plugin |
| 29 | plugins | Lista de plugins |
| 30 | portals | Portais (integrações externas) |
| 31 | profile | Perfil do operador |
| 32 | question | Perguntas pendentes (clarificações) |
| 33 | search | Busca global |
| 34 | secrets | Cofre de segredos |
| 35 | sessions | Lista de sessões |
| 36 | skill-workshop | Oficina de skills |
| 37 | skills | Skills |
| 38 | systems | Sistemas/serviços |
| 39 | templates | Templates (zavorths) |
| 40 | terminal | Terminal embutido |
| 41 | usage | Uso/custo |
| 42 | workboard | Quadro de trabalho |
| 43 | worktrees | Worktrees git |

Domínios de UI (`ui/src/domains/`): agents, automations, channels, chat, gateway,
identity, integrations, skills, templates, testing, workboard.
Features isoladas (`ui/src/features/`): github-connections.
Área "sovereign" (`ui/src/sovereign/`): automations, chat, gateway, shell,
terminal, theme, workboard.

## Parte 2 — Runtime backend (`src/`, ~90 subsistemas)

| Cluster | Subsistemas |
|---|---|
| Agentes & execução | agents, acp, system-agent, worker, process, cli, commands, flows, decisions |
| Gateway & protocolo | gateway (1548 arquivos), infra (1608), state (528), config (364), secrets (107), security (45) |
| Sessões & conversa | sessions, transcripts, chat, talk, auto-reply, boards, session-cards |
| Canais & superfícies | channels, meeting-bot, tts, voicewake (em src raiz), realtime-transcription |
| Modelos & provedores | llm, model-catalog, model-picker, provider-runtime, routing |
| MCP & tools | mcp, tools (em src raiz), plugins (891 arquivos), plugin-sdk, plugin-state |
| Memória | memory, memory-host-sdk, snapshot |
| Agendamento | cron, daemon, poll |
| UI/TUI | tui, canvas, wizard, status, pairing |
| Mídia | media, media-generation, media-understanding, image-generation, music-generation, video-generation |
| Web | web, web-fetch, web-search, node-host, proxy-capture |
| Infra & Gov. | audit, logging, logging (raiz), bootstrap, context-engine, compat, docker-healthcheck (arquivo), entry.* (arquivos), global-state/globals (arquivos), interactive, link-understanding, projects, runtime/runtime-artifacts (arquivos), scripts, shared, storage, system-agent, templates, test-*, types, utils (arquivo), trajectory |
| Misc (arquivos soltos na raiz de src/) | browser-lifecycle-cleanup.ts, library.ts, logger.ts, param-key.ts, polls.ts, utils.ts, version.ts |

## Parte 3 — Sub-aplicativos e extensões

A levantar em detalhe no próximo passo (listar `apps/`, `extensions/`, `packages/`).

## Síntese do levantamento

- **Total de telas de dashboard inventariadas**: 43 (+ aprova/question/marketplace como sub-rotas).
- **Total de subsistemas backend**: ~90 (maiores: gateway, infra, plugins, agents, state, commands, config).
- **O que salta aos olhos como maduro e único** (candidatos a portar lógica, não tela): rewind (`sessions`/`transcripts`), update-all (`update` no registro do gateway), devices/pairing, cron/agendamentos, secrets/cofre, Meeting Bot, workboard.
- **O que já tem sucessor claro no desktop novo** (candidato a remover do cockpit): chat/sessions/terminals (WorkspaceShell), agents/bots (Bots), config (Settings), usage, logs.

## Próximo passo

Classificar linha por linha as 43 telas + subsistemas em: **(A)** tem sucessor
funcional no desktop novo → remover do cockpit; **(B)** lógica madura e única →
portar; **(C)** remover com registro. Feito com o operador, uma linha por vez.

## Classificação Consolidada & Execução (Fase 3 / F3)

> Atualização de execução no repositório (`apps/zavorth-cockpit` mantido intacto para auditoria; lógica única portada ao desktop novo e ao gateway canônico).

| Categoria | Itens do Cockpit (`ui/src/pages/` + `src/`) | Destino / Implementação no Desktop Novo |
|---|---|---|
| **(A) Sucessor funcional ativo no desktop** | `chat`, `sessions`, `new-session`, `terminal`, `agents`, `agents-home`, `config`, `connection`, `usage`, `logs`, `plugins`, `plugin`, `marketplace`, `skills`, `skill-workshop`, `approvals`, `approval`, `search`, `channels`, `model-providers`, `model-setup` | `WorkspaceShell`, `UnifiedSidebar`, `Bots`, `SettingsDrawer`, `ManagedDomainPanels`, `ProvidersSettingsPanel`, `FindBar`, `Toolbars` |
| **(B) Lógica madura e única portada (F3)** | `rewind` (`sessions-rewind.ts`), `workboard` (`board.ts`), `devices` / `device` (`devices.ts`), `update` / `update-all` (`update.ts`, `update-status.ts`), `meetings` (`meeting-bot`, `transcripts.ts`), `cron` (`cron`), `secrets` (`secrets`), `codex` | Backend Gateway: `src/domain/gateway/zavorth-gateway-control-socket/controlSocketCockpitManage.ts` (`session.rewind`, `session.branches.{list,switch}`, `board.{get,update,action}`, `device.pair.*`, `device.token.*`, `update.{status,check,run}`, `meeting.{status,sessions.list,join,leave}`), `controlSocketCronManage.ts`, `SecretsVaultClient.ts`, `src/app/codex/` + `@zavorth/gateway-client-core` + `GatewayRpcRouter.ts` + `CockpitOpsSection.tsx` |
| **(C) Aposentadas / Superadas pelo runtime novo** | `custodian`, `dashboards`, `portals`, `systems`, `cloud-workers`, `worktrees`, `templates`, `labs`, `apps`, `about`, `activity`, `debug`, `memory-import`, `profile`, `question` | Superfícies SPA Solid 2 redundantes ou específicas do Sovereign Dashboard registradas para retirada ao descomissionar `@zavorth/cockpit`; sem perda funcional de núcleo |

## Parte 3 — Classificação de sub-apps, extensões e pacotes (2026-12-10)

Levantamento e classificação executados sobre o conteúdo real de `apps/`,
`extensions/` e `packages/` do Cockpit. Destinos propostos pela mesa de
migração; remoção física continua dependendo de sign-off do operador
(ver `complete-desktop-migration.md`, Track D).

| Item do Cockpit | Destino | Evidência do sucessor / fundamento |
|---|---|---|
| `apps/shared/ZavorthKit` | (C) remover com o Cockpit | Kit interno da SPA Solid do Cockpit; UI canônica vive em `@zavorth/ui` e em `src/domain`/`src/shared` do runtime novo |
| `extensions/discord`, `extensions/slack`, `extensions/telegram`, `extensions/signal`, `extensions/imessage`, `extensions/x`, `extensions/googlechat` | (A) sucessor funcional no runtime novo | Plugins canônicos em `src/domain/channels/infrastructure/plugins/` (`discord`, `slack`, `telegram`, `signal`, `imessage`, `x`) e `GoogleChatGateway` (webhook) em `plugins/simple/` |
| `extensions/active-memory`, `extensions/knowledge`, `extensions/memory-wiki` | (A) sucessor funcional no runtime novo | Plano de memória canônico: `MemoryWikiService`/`GitMarkdownWikiService`, learning loop e contratos híbridos de memória em `src/domain/memory/` |
| `extensions/deep-research` | (A) sucessor funcional no runtime novo | Comando canônico `/deepresearch` + `ResearchQueueWorker` na execução |
| `extensions/workboard` | (B) lógica única já portada | Backend de board no gateway (`board.{get,update,action}`), classificado na Parte 1/2 |
| `packages/gateway-client`, `packages/gateway-protocol`, `packages/normalization-core`, `packages/retry`, `packages/session-url-contract` | (A) sucessor funcional no runtime novo | Pacotes do workspace novo: `@zavorth/gateway-client-core`, `@zavorth/gateway-protocol`, `@zavorth/normalization-core`, `@zavorth/retry`, `@zavorth/session-url-contract` |
| `packages/*` restantes (`acp-core`, `agent-core`, `ai`, `fs-safe`, `llm-core`, `media-core`, `media-generation-core`, `media-understanding-common`, `memory-host-sdk`, `markdown-core`, `mermaid-renderer`, `model-catalog-core`, `net-policy`, `plugin-package-contract`, `plugin-sdk`, `proc-safe`, `sdk`, `terminal-core`, `libterminal`, `tool-call-repair`, `uirouter`, `workboard-contract`, `worker-runtime`, `zavorth-id-protocol`) | (C) superarados pelo runtime canônico — remoção após sign-off | Implementações canônicas por domínio em `src/domain/*` e `packages/*` do monorepo novo (providers, execução/agentes, mídia, memória, terminal/PTY, Plugin OS, segurança de rede/processos); nenhuma importação do desktop novo aponta para `apps/zavorth-cockpit` |

Pendências registradas desta parte: auditoria de paridade pacote-a-pacote
não foi executada por amostragem; se o operador quiser, qualquer pacote
específico pode ser reclassificado para (B) antes da remoção.

## Análise profunda — além das telas (2026-12-10)

Mapeamento por cluster/diretório entre Cockpit (`apps/zavorth-cockpit/src/`,
69 diretórios) e Legacy (`apps/zavorth-desktop-legacy/`) contra o runtime e
o desktop novos. Paridade é avaliada por cluster com evidência de diretório
sucessor; paridade arquivo-a-arquivo **não** foi auditada.

### Clusters de backend do Cockpit → runtime novo

| Cluster do Cockpit | Destino | Evidência |
|---|---|---|
| Agentes & execução (`agents`, `acp`, `system-agent`, `worker`, `process`, `cli`, `commands`, `flows`, `decisions`) | (A) sucessor canônico | `src/domain/execution` (agentes/orquestrador/flows), `src/infrastructure/acp` (servidor/cliente/fila de aprovação ACP), `src/domain/decisions`, CLI em `src/presentation/cli` |
| Gateway & protocolo (`gateway`, `infra`, `state`, `config`, `secrets`, `security`) | (A) sucessor canônico | `src/domain/gateway` (control socket completo), `src/shared/config`, `src/domain/security` e cofre de credenciais de provedores |
| Sessões & conversa (`sessions`, `transcripts`, `chat`, `talk`, `auto-reply`, `boards`, `session-cards`) | (A)/(B) | Sessões/transcripts/chat canônicos; `talk` → `src/domain/channels/voice` (bridges duplex/STT); `auto-reply` → `ChannelAutoReplyPolicyService`; `boards` → portado (B); `session-cards` → `ExecutionTrajectoryService.listSessionCards` + exposição em rota web-app |
| Canais & superfícies (`channels`, `meeting-bot`, `tts`, `voicewake`, `realtime-transcription`) | (A) sucessor canônico | Plugins de canal completos; Meeting em `src/domain/meeting`; TTS/STT em adapters de provedores; `VoiceWakeRuntimeService`; bridges de voz em tempo real |
| Modelos & provedores (`llm`, `model-catalog`, `model-picker`, `provider-runtime`, `routing`) | (A) sucessor canônico | `src/domain/providers` (catálogo dinâmico, factory, interceptors de negociação, roteamento) |
| MCP & tools (`mcp`, `tools`, `plugins`, `plugin-sdk`, `plugin-state`) | (A) com lacuna pontual | Plugin OS + MCP sidecar canônicos; **lacuna:** deeplink `zavorth://mcp/install` (ver Lacunas) |
| Memória (`memory`, `memory-host-sdk`, `snapshot`) | (A) sucessor canônico | `src/domain/memory` completo (learning loop, wiki, snapshots de contexto) |
| Agendamento (`cron`, `daemon`, `poll`) | (A) sucessor canônico | Scheduler de execução + superfície Schedule |
| UI/TUI (`tui`, `canvas`, `wizard`, `status`, `pairing`) | (A) sucessor canônico | CLI/TUI em `src/presentation/cli`, Studio canvas, wizard de onboarding, statusbar, pareamento de dispositivos portado |
| Mídia (`media`, `media-generation`, `media-understanding`, `image-generation`, `music-generation`, `video-generation`) | (A) sucessor por cluster | Serviços de mídia/understanding/generation em `src/domain/media` e adapters de provedores |
| Web (`web`, `web-fetch`, `web-search`, `node-host`, `proxy-capture`) | (A) sucessor canônico | Tools web-fetch/web-search, `src/domain/nodes` (node-host completo), captura de proxy em observabilidade |
| Infra & Gov. (`audit`, `logging`, `bootstrap`, `context-engine`, `compat`, `docker-healthcheck`, `entry.*`, `global-state`, `interactive`, `link-understanding`, `projects`, `runtime-artifacts`, `scripts`, `shared`, `storage`, `templates`, `trajectory`, arquivos raiz) | (A)/(C) misto | Observabilidade (audit/logging/trajectory), bootstrap, context-engine de memória, `LinkUnderstandingService`, projetos de workspace; (C) shims específicos do corpo antigo (`compat`, `docker-healthcheck`, `entry.*`); `templates` com paridade parcial — ver Lacunas |

### Superfícies do Legacy desktop → desktop novo

| Superfície legada (`src/app/`) | Destino no desktop novo |
|---|---|
| `codex`, `companion`, `island`, `pet-overlay`, `quick-entry`, `starmap`, `wake-indicator` | Transferência fiel em `src/app/` + `electron/surfaces/` (Codex exposto na sidebar em 2026-12-10) |
| `agents`, `bots`, `capabilities`, `skills`, `artifacts`, `profiles`, `settings`, `cron`, `session-import`, `studio` (via codex) | Zonas de `src/presentation/zones/` correspondentes |
| `chat`, `messaging`, `gateway`, `session`, `shell`, `right-sidebar`, `workbench`, `ide` (parcial) | `zones/conversations|composer|workspace|ide`, `core/gateway`, `core/session`, `presentation/shell` |
| `bot-screen`, `hud`, `pet-generate`, `learning`, `webhooks`, `overlays`, `command-palette` | `zones/workspace/BotScreenPane`, `presentation/surfaces/DesktopHudSurface`, criador de pet (onboarding/PetDex), plano de memória, webhooks de schedule/canais, `FloatingSurfacesHost`, `CommandPaletteModal` |
| `command-center`, `context-menu`, `contrib`, `hooks` | Parcial: palette e layout/handoff do shell existem; centro de comando dedicado e `contrib` sem mapeamento 1:1 localizado — ver Lacunas |
| `electron/backend-*`, `electron/companion/*`, `electron/wire-protocol`, fixtures | Gerência de backend reescrita (perfis/pool de backends + bridge de gateway); companion nativo portado; fixtures são harness de teste do legado |

### Lacunas reais identificadas (não portadas)

1. **Deeplink `zavorth://mcp/install`** (`legacy/src/app/contrib/mcp-install-deeplink-dialog.tsx`): fluxo de instalação de servidor MCP via link externo com dialog de confirmação mostrando a configuração completa antes de escrever. Nenhum sucessor localizado no desktop novo nem no root (busca por `mcp/install` = 0). Portar exige handler de protocolo no Electron + dialog de confirmação + store, mantendo o gate de segurança.
2. **Templates de zavorths** (telas `templates` do Cockpit, classificadas (C) na Parte 1): nenhuma superfície de templates localizada na sidebar/zonas do desktop novo; paridade não auditada. Decisão do operador.
3. **`command-center` legado**: a paleta de comandos existe, mas uma superfície dedicada de centro de comando não foi localizada como equivalente 1:1.