# Hermes × Zavorth — comparação profunda de produto (desktop + backend)

> Data: 2026-12-03
> Hermes: `hermes-agent` @ `403e210263` (main), Electron 44.10.2, UI redesign em uso.
> Zavorth: `b95577b7c` (main +3, working tree com alterações), desktop novo em `apps/zavorth-desktop`, Electron 40.8 (runtime 40.10.6).
> Método: inventário de código dos dois lados (renderer, Electron, backend), com caminhos como evidência. Não é benchmark de runtime; é comparação de produto e arquitetura.

---

## 0. Sumário executivo

**O Zavorth novo já não está "atrás" em features de UI.** Ele tem 11 superfícies roteadas + 7 janelas flutuantes, composer de 2.394 linhas, renderer de mensagens de 1.500+ linhas, 10 abas de right rail (browser `<webview>` real + terminal xterm real), 29 abas de settings, 22 skins, 37 locales / 2.877 chaves, 48 keyframes com kill switch de reduced-motion e 29 bridges Electron atrás de um preload com whitelist.

**O que falta é menos "feature isolada" e mais "produto de desktop", profundidade de agente e wiring/endurecimento do backend:**

| Dimensão | Quem está à frente | Resumo |
|---|---|---|
| Composer | **Hermes** | Floating/dock, voz ao vivo (fan, auto-speak, wake word), drafts, path refs, screenshot, URL dialog, subagent controls, morph send/stop/steer |
| Chat rendering | **Empate técnico** | Hermes: editor de código inline, diffs, image-gen. Zavorth: vídeo/áudio/citações/bento/Prism/streaming partial-JSON |
| Motion | **Hermes (levemente)** | Hermes usa `motion` 12.43 para layout + 48 keyframes. Zavorth é CSS-only, mas tem curves/spring/haptics e 48 keyframes |
| Ícones | **Hermes** | 5 bibliotecas (tabler, lucide, pixelarticons, simple-icons, codicons) vs tabler+codicons |
| Temas | **Zavorth (quantidade) / Hermes (autoria)** | 22 skins vs 13 presets + import de tema VSCode + user themes + accent/chat font |
| i18n / RTL | **Zavorth** | 37 locales vs 9; porém RTL só no onboarding |
| Superfícies flutuantes | **Zavorth** | Island (18 views), quick entry, companion, wake indicator, pet overlay, intro, HUD |
| Integrações de SO | **Hermes** | Tray, updater MSIX, deep link `hermes://`, single-instance, GPU fallback |
| Backend de agente | **Hermes (maturidade) / Zavorth (amplitude)** | Hermes: catálogo 2.847, 39 providers, 21 plataformas, SQLite maduro, cron endurecido, approvals Smart. Zavorth: 204 tools, 95 plugins, 29 canais, 184 skills, governança/recibos fortes |
| Governança/estrutura | **Zavorth (design) / Hermes (escala)** | Zavorth tem camadas e contratos limpos; Hermes tem 81k commits e invariantes codificadas em lint |

**Maiores gaps do Zavorth (priorizados):**
1. **P0 — Tray, auto-updater, deep links e single-instance lock.** Sem isso o app não se comporta como produto instalável no Windows.
2. **P0 — Backend: fechar os bloqueadores de wiring** — `agent/src` não compila, duas stacks de gateway, secrets/pagamentos placeholder, MCP/capabilities desligados (§12.13).
3. **P0 — Composer fixo e expressivo:** voz ao vivo, morfologia send/stop/steer, drafts persistentes, path refs e screenshot (sem flutuar).
4. **P0 — RTL global** (hoje o `dir` só é aplicado pelo onboarding).
5. **P1 — Motion de layout** (sidebar/panéis/listas) e transições entre superfícies; hoje é quase tudo CSS keyframe de entrada.
6. **P1 — Temas autorais:** importar tema VSCode, temas de usuário, accent por perfil, fonte do chat.
7. **P1 — Superfícies Hermes ausentes:** UI de canais/mensageria (o backend já tem 29 plugins), profiles, webhooks, library, inbox/notificações, kanban, routines, command center, session import.
8. **P1 — Consolidação estrutural:** dois composers, duas paletas, dois registries de settings, Tauri fantasma, `features/mnemos/` anunciado e inexistente.
9. **P2 — Ícones de marca (simple-icons) e conjunto pixel/playful** para conectores e pets.

---

## 1. Stack e arquitetura de shell

| | Hermes | Zavorth |
|---|---|---|
| Electron | 44.10.2 | 40.8.0 (runtime 40.10.6) |
| React | 19.3.0 | 19.2.7 |
| Bundler | Vite 8.3.4 | Vite 6.2.1 |
| Estilo | Tailwind 4 + CSS portal (66 KB `portal-shell.css`) | Tailwind 4.3 + tokens CSS + `motion.css` (18,5 KB) |
| Estado | nanostores | nanostores |
| Roteamento | `react-router` 8 + shell variants | `SurfaceBus` (11 superfícies) + `?surface=` para 7 janelas |
| Animação | `motion` 12.43 (7 arquivos) + 48 keyframes | CSS-only + 48 keyframes + `curves/spring/haptics` |
| Ícones | tabler 3.49, lucide 0.577, pixelarticons, simple-icons, codicons | tabler 3.44 (~273 bindings), codicons, file-type, tool-icon |
| i18n | 9 locales | 37 locales / 2.877 chaves |

**Leitura:** o Zavorth tem uma arquitetura de shell mais explícita (SurfaceBus + janelas dedicadas), enquanto o Hermes tem mais variantes de shell (portal/classic, Simple/Advanced, HUD, browser popout) e mais bibliotecas de apresentação.

---

## 2. O que cada desktop exibe (mapa de superfícies)

### Hermes (`apps/desktop/src/app`)
- Chat, agents, agent-settings, artifacts, capabilities, command-center, command-palette, cron/routines, discovery/onboarding, gateway, inbox, learning, library, messaging, profiles, settings, starmap, webhooks, pet, HUD, right-sidebar, overlays, session-import.
- Shell variants: portal redesign (navy) e classic; `InterfaceMode` Simple/Advanced; janelas secundárias (browser popout, HUD).
- Status bar: barra clássica + `portal-status-bar` com 10 leituras ao vivo (workspace, running timer, context usage, cache hit rate, prompt cache, tokens/s, session timer, plan usage, system resources, approval mode).

### Zavorth (`apps/zavorth-desktop/src/presentation/zones` + `src/app`)
- 11 superfícies: workspace, marketplace, bots, scheduled, rooms, settings, onboarding, codex, usage, capabilities, artifacts.
- 7 janelas flutuantes: island (18 views), HUD, companion, quick entry, wake indicator, pet overlay, intro.
- Right rail com 10 abas: feed, browser, sources, files, changes, terminal, studio, session, watches, widget.
- Status bar com 19 itens (9 esquerda / 10 direita), incluindo gateway health, free tier, workspace cwd, agents, cron, webhooks, cache hit rate, tokens/s, system resources, approval mode, versões client/backend.
- Conversations suite (13 arquivos): lista, thread, menções, typing, presença, unread, acesso, aprovação, pin, human-wait.

**Veredito:** paridade ampla. O Hermes tem superfícies de "plataforma" (messaging, profiles, webhooks, library, learning, inbox, kanban, routines, command center); o Zavorth tem superfícies de "produto" (marketplace, bots studio, rooms, codex, usage, artifacts, starmap) e um conjunto de janelas flutuantes mais rico.

---

## 3. Composer — o coração da comparação

### 3.1 O que o Hermes tem (`apps/desktop/src/app/chat/composer`, ~180 arquivos)
- **Modelo e raciocínio:** `ModelPill`, `ReasoningPill` (effort), troca de backend com hold.
- **Workspace/projeto:** `ComposerWorkspaceControls`, refs de path, `@`-folder navigation, slash refs, URL refs.
- **Anexos:** `attachments.tsx`, smart paste, imagem preparada com recovery, screenshot (`use-composer-screenshot`), drop affordance, large paste.
- **Voz:** `VoiceFan` (um mic que abre dictate/conversa/auto-speak), `VoiceMenu`, `use-voice-conversation` (modo conversa ao vivo), `use-auto-speak-replies`, wake word, medidor de atividade, atalhos.
- **Envio:** `use-composer-submit`, send/stop/steer/queue, `busy-submit-state`, `paused-reply`, fila (`queue-panel`, `queue-slot`), ESC cancel, undo/redo, draft persistente + aviso de draft restaurado.
- **Status stack:** `status-stack/` com coding row, preview row, goal, heartbeat, **subagent section** (controles por subagente), background sync.
- **Superfície:** `floating-surface.tsx` (composer flutuante dentro do app), `use-composer-popout` + `use-popout-drag` (peel-out de 48 px, long-press de 360 ms, zona de dock no rodapé), `floating-target` (mira em editor/mídia/abas), backdrop fade, spectrum edge de 2 px.
- **Detalhes de input:** IME/Enter race guards, paste-to-focus, touch text entry, completion drawer, emoji/slash/@, haptics.
- **HUD/Spotlight:** o mesmo composer vira barra Spotlight no HUD.

### 3.2 O que o Zavorth tem (`presentation/zones/composer`, 15 componentes + `TwoLineComposer.tsx` 2.394 linhas)
- **Layout two-line:** input em cima, controls row embaixo; auto-grow 24→180 px.
- **Modelo/effort:** `ModelSelectorPopover` + `ModelEffortFlyout` + `EffortSlider`/`EffortPopover`.
- **Permissão:** `PermissionPopover` (Workspace Auto / Ask / Plan Only).
- **Workspace/projeto:** seletor de workspace/projeto, `EnvironmentPopover`, `ConnectorsPopover`.
- **Anexos:** drag-drop, smart paste→attachment, thumbnails, badges de extensão, `IconCrosshair` (element picker), quotes/annotations.
- **Voz:** `IconMicrophone` + `SpeechRecognition`/`webkitSpeechRecognition` + mic pulse (básico).
- **Envio:** send/stop/steer (ícone bolt quando busy), Ctrl+Enter enqueue, double-Esc rewind picker.
- **Comandos:** slash (`/split`, `/usage`, `/connectors`, `/export`, `/rewind`), `@`mentions, `MentionPopover`.
- **Contexto:** context chips com estimativa de tokens, anel conic-gradient, `ComposerStatusStack`, compaction notice, checkpoints.
- **Docks:** `ApprovalDock`, `ClarifyDock`, `ValueRequestDock`.
- **Fila/undo:** `ComposerQueueTray` + `useComposerQueueUndo`.
- **Extras:** split session, room mentions, export markdown, prompt history, selection toolbar.

### 3.3 Gaps concretos do composer (com recomendação)

| Gap | Hermes (evidência) | Zavorth hoje | Recomendação |
|---|---|---|---|
| **Composer fixo (decisão de produto)** | `floating-surface.tsx`, `use-popout-drag.ts`: arrastar 48 px para cima "descasca" o composer, long-press 360 ms, zona de dock com falloff e haptics | Fixo no rodapé (intencional) | Não copiar o flutuante; investir em micro-interações, morph send/stop/steer, voz e drafts |
| **Voz ao vivo** | `use-voice-conversation`, `VoiceFan`, auto-speak, wake word | Mic + SpeechRecognition | Adicionar modo conversa (turno contínuo), auto-speak e wake word; backend já tem TTS/transcription no Hermes como referência |
| **Morfologia do botão enviar** | send→stop→steer/queue conforme `busyAction`, com label e cor | Ícone troca, sem morph | Animar largura/cor/ícone (120–180 ms) e mostrar chip de fila |
| **Drafts persistentes** | `use-composer-draft` + `restored-draft-notice` | Histórico/undo, sem draft por sessão aparente | Persistir rascunho por sessão e avisar restauração |
| **Path refs / @folder** | `path-refs.ts`, `at-folder-navigation`, `slash-refs`, `url-refs` | Menções e slash básicos | Navegação de pastas no `@`, refs de path com line range, diálogo de URL |
| **Screenshot / imagem preparada** | `use-composer-screenshot`, `prepared-image-recovery` | Anexos e smart paste | Captura de tela direta e recuperação de imagem preparada |
| **Status stack com subagentes** | `subagent-section`, `session-control-loop`, heartbeat | `ComposerStatusStack` (status de sessão) | Adicionar linhas por subagente com stop/steer e heartbeat |
| **Spectrum edge / backdrop fade** | `portal-composer.css` (spectrum, `composer-backdrop-fade`) | Borda `rounded-2xl` + shadow | Adicionar borda espectral sutil e fade do backdrop como assinatura visual |
| **IME/Enter guards** | `enter-stale-ime-flag`, `enter-submit-dom-race` | Não verificado | Testar IME (japonês/chinês) e corrida de submit; adicionar flags |

> **Exemplo que o usuário pediu:** o composer do Hermes tem o **spectrum edge** (borda colorida que percorre o painel), o **backdrop fade** de 120 ms ao abrir/fechar, o **voice fan** (o mic "abre leque" com 3 ações) e o **drag-to-detach** com física de mola. O composer do Zavorth é um two-line sólido e bem resolvido, mas estático: não destaca, não abre leque de voz e o botão de enviar não se transforma. São quatro melhorias de alto impacto visual e baixo risco.

---

## 4. Renderização de conversa

| Recurso | Hermes | Zavorth |
|---|---|---|
| Markdown | assistant-ui + `react-streamdown` | `RichMessageBody` (1.500+ linhas) |
| Código | `code-card.tsx`, `react-shiki`, **CodeMirror editor inline** | `CodeSyntaxView` + Prism; sem editor inline |
| Diffs | `diff-lines.tsx` + `diff-lines-seen` | Aba Changes no right rail + `WorkspaceGitDiff`; sem diff inline no chat |
| Imagens | `generated-image-result`, placeholder de geração | Imagens + bento gallery + lightbox |
| Vídeo/áudio | players de mídia | vídeo, áudio inline com waveform, link chips com preview |
| Citações/fontes | não proeminente | `SourcesClusterDrawer`, `citationDirectives` |
| Ferramentas | `chat-tool-panel`, `disclosure-row`, `expandable-block` | tool→thinking mapping, `ThinkingTimeline` |
| Streaming | 4 invariantes de stream, reconcile-by-edit | `useStreamingReveal`, partial-JSON parse |
| Ações | copiar/editar/retry, activity timer | rewind/fork/copy/export, turn navigator, selection toolbar |
| Janela | `react-virtual` | `computeTranscriptWindow` (120) |

**Veredito:** o Zavorth está à frente em mídia rica e citações; o Hermes está à frente em **edição de código inline** e **diffs no chat**. Recomendação Zavorth: incorporar CodeMirror (ou Monaco) para code blocks editáveis e um diff viewer inline com line-seen, reaproveitando o `WorkspaceGitDiff` que já existe no Electron.

---

## 5. Motion

### Hermes
- `motion` 12.43 em 7 arquivos (layout/spring), + 48 keyframes CSS.
- Tokens: fast 120 ms, tab 150, base 180, slow 240; easings `cubic-bezier(0.2,0.8,0.2,1)` etc.
- Assinaturas: boot splash `CONNECTING` com barra de progresso e decode text; `thread-jump-in/out` 200 ms; `hover-marquee`; typed title reveal 650 ms; particles; pet; tour.
- Reduced motion respeitado.

### Zavorth
- 48 keyframes `zv-*` (nomes quase idênticos aos do Hermes: pet-egg, particle, code-card-stream, thread-jump, tour, kanban-arc, hover-marquee…).
- `data-zv-motion` tri-state (animating/dragging/steady) + kill switch global de reduced motion.
- `curves.ts` (backOut, quinticSmootherstep, dampedDecay, cubic-bezier solver, SmoothCollapse 0.45,0,0.2,1), `spring.ts`, `haptics.ts`, `motion/audio/*`.
- **Sem dependência de animação JS**: tudo CSS/Tailwind `animate-in`.

**Gap:** o Zavorth tem a *linguagem* de motion, mas não a *orquestração de layout*. Sidebar colapsando, painéis redimensionando, listas reordenando e transições entre superfícies não têm animação física. Recomendação: (a) adotar `motion` (framer) só para layout, ou (b) wire `spring.ts` em um hook React; usar `SmoothCollapseCurve` para sidebar/rail e `MotionCurves.backOut` para menus. Isso aproxima a sensação do Hermes sem reescrever os 48 keyframes.

---

## 6. Ícones e sistema visual

| | Hermes | Zavorth |
|---|---|---|
| Bibliotecas | tabler, lucide, pixelarticons, simple-icons (marcas), codicons | tabler (~273), codicons |
| Ícones de arquivo/tool | sim | `file-type.ts`, `tool-icon.ts` |
| Mascote/avatares | pet, artwork, hero | `ZavorthMascot`, `ProceduralAvatar`, `ChannelClusterAvatar`, `AvatarForge` |
| Temas | 13 presets + user themes + import VSCode + custom skin + accents + chat font + boot palette | 22 skins + custom theme bus + ThemePicker + derive |
| Densidade | Comfortable/Compact | não verificado |
| Glass/translucency | sim (backdrop-filter, veils) | sim (backdrop-blur em popovers) |

**Gaps Zavorth:** (1) ícones de marca para conectores/providers — o `ProviderIcons.tsx` cobre parte, mas `simple-icons` daria o conjunto completo; (2) conjunto pixel/playful para pets/island; (3) **import de tema VSCode** e temas de usuário, que o Hermes tem e o Zavorth não; (4) accent por perfil e fonte do chat.

---

## 7. Superfícies e funcionalidades

### Hermes tem e o Zavorth não tem (ou não equivalente)
- **Messaging/canais** (Telegram, Discord, Slack, WhatsApp, Matrix, email etc. — 21 plataformas no backend; UI `app/messaging`).
- **Profiles** (multi-perfil, troca de backend por perfil, `app/profiles`).
- **Webhooks** (`app/webhooks`).
- **Library** (`app/library`, preview de markdown).
- **Learning** (`app/learning`).
- **Inbox/notificações** (`app/inbox`).
- **Kanban** (plugin com dashboard e dispatcher).
- **Routines/cron UI** (`app/cron`, `app/routines`) — o Zavorth tem `ScheduleView` com CRUD, então há paridade funcional, mas não a mesma UI de rotinas.
- **Command Center** (`app/command-center` + command palette cmdk).
- **Agents** (`app/agents`, `agent-settings`) — o Zavorth tem bots/studio, que cobrem parte.
- **Session import** (`app/session-import`).

### Zavorth tem e o Hermes não tem (ou não equivalente)
- **Marketplace** (`MarketplaceView`).
- **Bots Studio/Forge** (criação, ícone procedural, cards).
- **Rooms/Swarm** (`SwarmRoomsView`, multi-agent team chat).
- **Codex/MNEMOS** (15 arquivos; research notebook).
- **Usage & Costs** (heatmap, filtros).
- **Artifacts Library**.
- **Capabilities Hub** (hub unificado).
- **Starmap**.
- **Island/Companion/Quick Entry/Wake/Pet** (7 janelas flutuantes).
- **Trajectory Inspector**, `TaskExecutionTracker`, `RoomRuleControls`.

**Recomendação:** não copiar todas as superfícies do Hermes. Priorizar as que fecham ciclo de produto: **canais/mensageria** (se o Zavorth quer ser agente pessoal), **profiles** (se multi-conta), **inbox/notificações** (se cron/rooms geram eventos) e **library** (se artifacts já existem). As demais são diferenciais do Zavorth e devem ser mantidas.

---

## 8. Electron / integrações de SO

| Recurso | Hermes | Zavorth | Gap |
|---|---|---|---|
| Tray / minimize-to-tray | sim (`minimize-to-tray.ts`, `tray-host`) | **não** | P0 |
| Auto-updater | sim (MSIX/App Installer, `updates` store/overlay) | **não** (props existem, host não) | P0 |
| Deep link/protocolo | sim (`hermes://`, `setAsDefaultProtocolClient`, `second-instance`) | **não** | P0 |
| Single-instance lock | sim (`singleton-lock.ts`) | **não** | P0 |
| Find-in-page | sim | sim (`FindBar` + `findInPage`) | — |
| Webviews | sim (preview) | sim (browser real, console capture) | Zavorth à frente |
| Terminal | sim | sim (xterm + PTY bridge) | — |
| Sandbox/contextIsolation | sim | sim (`sandbox: true`, `nodeIntegration: false`) | — |
| Preload whitelist | sim | sim (prefixos `zavorth:`, `gateway:`, `studio:`, `workspace:`) | — |
| SQLite local | sim (state.db) | sim (conversation DB) | — |
| Secrets vault | sim | sim (`SecretsVaultBridge`) | — |
| Notificações | sim | bridge existe; painel não | P1 |
| GPU fallback | sim (`--disable-gpu`, env) | não documentado | P1 |
| Janelas flutuantes | HUD, browser popout | 7 superfícies | Zavorth à frente |

**P0 concreto:** implementar `requestSingleInstanceLock` + `second-instance` (rotear `zavorth://`), `app.setAsDefaultProtocolClient('zavorth')`, tray com menu (mostrar/ocultar, quick entry, sair) e updater (electron-updater ou MSIX). Sem isso, o instalador existe mas o app não se comporta como app de bandeja/atualizável.

---

## 9. i18n, a11y e RTL

- **Zavorth:** 37 locales, default `pt`, 2.877 chaves, aliases (pt-BR→pt, zh-Hant, iw/in/tl), 3 RTL (ar, he, fa). **Problema:** `document.documentElement.dir` só é setado no onboarding; não há provider global de direção. Recomendação: store de locale → `useEffect` global em `WorkspaceShell` setando `dir` e `lang`; testes de regressão RTL por superfície.
- **Hermes:** 9 locales (ar, de, en, es, fr, ja, ru, zh, zh-hant), sem pt. RTL existe em markdown/thread (`block-direction`, `text-direction`), mas não é um sistema de 37 locales.
- **a11y:** o Zavorth tem `useModalA11y` completo (focus trap, inert, scroll lock, restore) usado em Dialog/Sheet; o Hermes tem foco em teclado e comandos, mas não encontrei um primitivo equivalente tão explícito. O Zavorth está à frente aqui; falta aplicar `aria-*` de forma mais ampla nas superfícies.

---

## 10. Estrutura/inconsistências do Zavorth (dívida a resolver)

1. **Tauri fantasma:** `apps/zavorth-desktop/src-tauri/` com um único comando `get_daemon_status` hardcoded (`{running:true, port:33333}`), ao lado do app Electron. Remover ou assumir de vez.
2. **`src/features/README.md`** anuncia `features/mnemos/` que não existe; o código foi para `src/app/codex/`. Corrigir a doc.
3. **Dois composers** (`TwoLineComposer` e `UnifiedComposer`) em caminhos de dados diferentes; **duas paletas** (desktop-local e shared); **dois registries de settings** (3 tabs no shared vs 29 no desktop). Consolidar ou documentar o porquê.
4. **Split de superfícies:** `electron/surfaces/`, `src/app/<window>/` e `@zavorth/ui/surfaces/` implementam a mesma feature em três lugares. Definir uma fronteira (ex.: controller no Electron, React no app, tokens no UI).
5. **RTL só no onboarding** (ver §9).
6. **Sem tray/updater/deep link/single-instance** (ver §8).

---

## 11. Roadmap sugerido (desktop)

> Plano detalhado de produto, confiança e arquitetura: `docs/analysis/zavorth-desktop-product-plan-2026-12-03.md`.

### P0 — produto instalável
1. Tray + minimize-to-tray + menu.
2. Auto-updater (electron-updater ou MSIX) com canal/versão e "Restart to update".
3. Deep link `zavorth://` + single-instance + roteamento para superfície.
4. RTL global por store de locale.

### P1 — composer e sensação
5. Composer fixo expressivo: morph send/stop/steer, fila visível, draft persistente e voz.
6. Voice fan + modo conversa + auto-speak + wake word.
7. Morph send/stop/steer + chip de fila + draft persistente.
8. Status stack com subagentes e heartbeat.
9. Path refs, screenshot, URL dialog, large paste.
10. Motion de layout (sidebar/rail/painéis/listas) com `motion` ou `spring.ts`.

### P2 — profundidade e polimento
11. CodeMirror inline + diff viewer no chat.
12. Import de tema VSCode + temas de usuário + accent/fonte do chat.
13. Ícones de marca (simple-icons) e set pixel/playful.
14. Superfícies: canais, profiles, inbox, library (conforme estratégia).
15. Limpeza estrutural (Tauri, docs, duplicações).

---

## 12. Backend

### 12.1 Forma e escala

| | Hermes | Zavorth |
|---|---|---|
| Linguagem | Python 3.14 | TypeScript strict (Node 20+) |
| Núcleo | `agent/` + `gateway/` + `hermes_cli/` | `src/domain` (4.551 arquivos, 36 subdomínios), `src/application` (246), `src/infrastructure` (94), `src/presentation` (353) |
| Protocolo | NDJSON/WS + contratos TS gerados do Python | `packages/gateway-protocol` (365 arquivos: schema/validators/compiled) + `gateway-client*` |
| Ferramentas | 39 módulos de registro (dezenas de tools) | **204 classes `extends BaseTool`** + `ToolRegistry`, `ToolCatalogService`, `ToolEffectRegistry`, `ToolVersionRegistry`, `CapabilityToolFactory` |
| Plugins | **2.847 entradas de catálogo** instaláveis + 39 providers + 21 plataformas | **95 diretórios + 3 hosts CJS (98 entradas)**: 29 canais, 15 providers, 5 memória, 2 search, 5 mídia, 39 apps/connectors (browser, calendar, github, gmail, linear, notion, obsidian, n8n, composio, secrets, selfmod, meetings, task-board…) |
| Skills | 44 bundled + 141 optional + hub/curator | **184 SKILL.md nativos** + 14 imported + 6 drawers curados + marketplace + experience-skill-learning |
| MCP | 26 módulos (client/config/discovery/transport/health/OAuth/sampling/elicitation) | `ecosystem/mcp` (native/notebooklm/workspace) + `AutomaticBrowserTool` + `McpDoctor`/`McpMarketplace` |
| Persistência | SQLite `state.db` com 17 tabelas + ~40 módulos + migrations/repair | SQLite de conversas no Electron + receipts/artifacts + memória em arquivos (SOUL/IDENTITY/MEMORY) + memory graph |
| Cron | scheduler endurecido (watchdog 600 s, catch-up, tick lock, timezone pin, incidents) | `SchedulerService` + `scheduler/{Contracts,Computation,HandoffStateSynthesizer}` + `NaturalScheduleParser` + `LlmScheduleResolverService` |
| Canais | 21 plugins, adapters profundos (Telegram 60 arquivos, Discord 25, Slack 16, Matrix 14) | **29 plugins** com Channel Mesh (readiness/pairing/outbox) + política única |
| Segurança | approvals 34 módulos + Smart LLM + 27 detecções; redaction 19; secret scope/vault; audit OSV | Policy Broker, effect boundary, approval envelopes/leases, SecretRefs, trusted devices, command/egress guards, cognitive firewall, sentinel, honesty, privacy, receipts |
| Ops | installer MSIX/DMG/AppImage, updater transacional, PM 66 módulos, doctor 8, observability ~40, 44 evals | CLI `doctor/status/providers/capabilities/approvals/receipts/selfmod`, installer NSIS, bundle standalone 92,7 MB, smoke scripts, matriz `config/operational-maturity.json` |

### 12.2 Topologia de runtime

**Hermes:** um gateway (`gateway/run.py`) com fases (`run_startup`, `run_inbound`, `run_turn`, `run_busy`, `run_goals`, `run_shutdown`), control socket próprio, tickets de sessão, multiplex de perfis (default ON; `multiplex_profiles: false` aposentado), transporte NDJSON/WS idêntico, bridge do desktop via `hermes serve` e gateway de mensageria destacado.

**Zavorth:** `src/host.ts` / `src/index.ts` / `src/zavorth-cli.ts` / `bin/zavorth.js`; Gateway Spine como fonte de verdade de sessões/aprovações/receipts/artefatos; `packages/gateway-protocol` com schema+validators+compiled; `gateway-client-core/web`; no Electron, `BackendPoolManager` + `ProfileBackendManager/Worker` + `GatewayRpcRouter` + `GatewayRealtimeTicket` + `DeviceIdentity` + `DesktopProfileRegistry`; Control dashboard separado (SolidJS) e AI Gateway (`src/ai-gateway` com `open-sse`, `mitm`, `sse`).

**Veredito:** Hermes é mais maduro em multiplex de perfis, tickets e ciclo de vida do gateway. Zavorth tem contrato de protocolo mais formal (schema/validators) e uma topologia multi-superfície mais explícita (Gateway Spine + Control + AI Gateway).

### 12.3 Agent loop

**Hermes:** `agent/conversation_loop.py::run_conversation` síncrono, `max_iterations` 500, ~30 arquivos de fase (preflight, request assembly, api call, response intake, tool round/validation, overflow, truncation, compaction, recovery, retry, stop gates, liveness, usage, finalizer). Compaction em 2 camadas (gateway 85% + agente 50%), prompt cache com invariantes, subagents em 24 módulos (spawn, background, batch, child_run, registry, routes, tuning, toolsets, worktree, worker_ledger, resumable, continuation, auto_resume, live_log, progress, recovery_hints, redaction, output_schema, prefix_gate, results, sessions), steering, deadlines/budgets, aux LLM.

**Zavorth:** `src/domain/execution/loop` (`innerLoopGate`, `steeringBus`), `kernel/ExecutionBudgetSupervisor`, `budget` (`ExecutionBudgetSpec`, `PhysicalActivityProbe`), `ContextCompressorService`, `RetryService`, `CircuitBreakerService`, `streaming/DelegationStreamCoordinator`, `agents/` (`AgentChainBuilder`, `AgentConsensusEngine`, `AgentSharedMemory`, `AgentSkillSharing`, `AgentMarketplace`, `AgentCostTracker`), `autonomy/` (`ZavorthSpeculativeAutonomyService`, `SpeculativePlanBuilder`, `SpeculativeSandboxRunner`, AST analysis), `supervision/WatchdogSupervisionOrchestratorService`, `workflow-run`.

**Veredito:** Hermes tem mais endurecimento de produção (fases, recuperação, cache, 500 iterações, subagents resumíveis). Zavorth tem capacidades mais ambiciosas (consenso entre agentes, autonomia especulativa com AST/sandbox, marketplace de agentes, cost tracking). **Gap principal:** resumption/worktree/batch de subagents e invariantes de prompt cache.

### 12.4 Ferramentas

**Hermes:** registry central com `check_fn`, TTL cache, error cap 2.048 chars, envelope multimodal, toolsets e distribuição por plataforma; famílias terminal (6 backends: local/docker/ssh/modal/managed_modal/daytona/vercel), arquivos, browser/CDP/dialog/vault, web, imagem, visão, voz/TTS/transcrição, memória, computer-use, code execution, MCP, connectors (30 módulos), skills, sessão, clarify, todo, cron, kanban (13), delegação, projeto, desktop UI, process manage, checkpoints, preview/read/annotate/drive/open.

**Zavorth:** 204 classes de tool, incluindo terminal backends, SSH tunnel, sandbox cloud, MCP marketplace/doctor, policy enforcer, receipt search, trajectory export/compressor, token budget, voice/TTS/STT, video detective, RAG builder, prompt library, privacy vault, package management, network diagnostics, multi-repo, MLOps, memory graph, macro, LSP diagnostics, worktree, workflow builder, webhook receiver, skill marketplace, self-repair, security scanner, scheduler, Codex ingest/query/synthesize/verify, provider connect, external agent.

**Veredito:** Zavorth tem **mais ferramentas first-party** (204 vs dezenas), mas o runtime do Hermes é mais endurecido (gating por `check_fn`, cache, limite de erro, toolsets, 6 backends com process registry). **Gap:** gating/visibilidade central e redaction de erro de tool; o `ToolEffectRegistry` do Zavorth é uma base forte para isso.

### 12.5 Providers e modelos

**Hermes:** 39 plugins de provider (OpenRouter, Nous, NVIDIA, Anthropic, OpenAI Codex, Google, Bedrock, Vertex, Azure, Ollama, LM Studio, DeepSeek, xAI, Qwen, MiniMax, Z.ai, etc.), catálogo remoto com cache/backoff, picker, OAuth PKCE/device code, credential pool com cooldowns/fallbacks, metadata de contexto/capacidades, visão/áudio/embeddings.

**Zavorth:** 20+ adapters diretos (OpenAI, Anthropic, Gemini, Bedrock, Vertex, Cerebras, DeepSeek, Groq, Inflection, MiniMax, Mistral, Ollama, OpenRouter, Qwen, Together, xAI, HuggingFace, Replicate, Novita, OpenCode, local llama, OpenAI-compatible), `ProviderRegistry/Factory`, `LLMRouterService`, `LLMModelSwitcherService`, `PromptCacheService`, `ReasoningEffortService`, `LLMDriftDetectorService`, descoberta de modelos, probes live, grounding search adapters, `UniversalProviderBuilder`, AI Gateway (open-sse/MITM).

**Veredito:** Hermes tem catálogo/autenticação/fallback mais maduros; Zavorth tem roteamento, drift detection e um AI Gateway único. **Gap:** OAuth PKCE/device, credential pool/cooldowns, registry de embeddings/visão/áudio.

### 12.6 Plugins, skills e MCP

**Hermes:** catálogo de 2.847 entradas com 20 regras de admissão, SHA pin, scanner de instalação, `removed.yaml`, provenance, ledger, default plugins, 7 tipos de plugin, isolamento `plugin-host` (processo por perfil), SDK publicado, validadores, boundary lint; 44 skills bundled + 141 optional + hub (official/clawhub/github/skillssh) + curator; MCP com OAuth, health, lifecycle, schema cache, sampling, elicitation.

**Zavorth:** 95 plugins in-tree com `plugin-sdk` e `plugins/catalog`; skills em drawers (`trusted` vs `review`), 184 nativos + 14 imported, marketplace, experience-skill-learning; MCP native/notebooklm/workspace + browser tool + doctor/marketplace.

**Veredito:** Hermes tem ecossistema e pipeline de segurança de plugin muito superiores. Zavorth tem plugins first-party amplos e uma biblioteca nativa de skills grande, mas catálogo/SDK/isolamento de terceiros mais finos. **Gap:** catálogo, admissão/scan, isolamento e hub de skills.

### 12.7 Persistência, receipts e memória

**Hermes:** SQLite `state.db` (17 tabelas: sessions, messages, usage, runtime_epoch, admissions, worker_executions/receipts, routing, hygiene, generations, heartbeats, compression locks, turn leases, async delegations, resumable subagents) + ~40 módulos, migrations/repair/lost-and-found, índices de performance, `projects.db`, kanban DB, artifacts por sessão, receipts, memória com provider ABC/manager/curator.

**Zavorth:** SQLite de conversas no Electron (`SqliteConversationRepository`, validação, migração de grupos legados), receipts/artifacts no runtime, `sessions` (30 arquivos), `memory` (211 arquivos: user-model, learned-knowledge, dreaming, stores Qdrant/Supermemory/Hindsight/Holographic/Byterover, codex), arquivos SOUL/IDENTITY/MEMORY transparentes, memory graph, session v2 PTY, session recorder DVR.

**Veredito:** Hermes tem schema/migração/recuperação mais maduros; Zavorth tem receipts e memória transparente como produto. **Gap:** migrations/repair/health, busca indexada de mensagens, ledger de usage.

### 12.8 Cron e agendamento

**Hermes:** scheduler com watchdog de 600 s, catch-up (meia periodicidade limitada 120 s–2 h ou `grace_minutes`), `pending_slot`/occurrences, tick lock por home, recusa headless, timezone pin, executions, missed runs, incidents, quota/dispatch hold, kanban dispatcher, wake/triggers.

**Zavorth:** `SchedulerService` + `scheduler/Contracts` + `SchedulerComputation` + `HandoffStateSynthesizer`, `NaturalScheduleParser` (linguagem natural), `LlmScheduleResolverService`, `ZavorthSchedulerTool`, `ScheduleView` com CRUD/toggle/trigger/delete, workflow-run/missions.

**Veredito:** Hermes é mais endurecido em falhas (catch-up, watchdog, lock, timezone, incidentes). Zavorth tem agendamento por linguagem natural e handoff. **Gap:** catch-up/watchdog/lock/timezone/incidentes.

### 12.9 Canais

**Hermes:** 21 plugins com adapters profundos (Telegram 60 arquivos, Discord 25, Slack 16, Matrix 14, WhatsApp 5+5), channel directory com refresh de 5 min, delivery ledger durável com obrigações/retries/backoff, pairing, relay/shared ingress, outbound targets.

**Zavorth:** 29 plugins (Discord, Slack, Telegram, WhatsApp, Matrix, Signal, iMessage/BlueBubbles, Teams, email, SMS, IRC, Line, Mattermost, Nextcloud, Nostr, Ntfy, QQBot, Synology, Twitch, Webhook, WeCom, Feishu, DingTalk, Google Chat, HomeAssistant, Instagram, Simplex, Yuanbao) + Channel Mesh (setup/doctor/pairing/readiness/outbox) + política única.

**Veredito:** Zavorth tem mais canais; Hermes tem mais profundidade por canal e delivery ledger/relay. **Gap:** profundidade por adapter, ledger de entrega/replay, UX de pairing.

### 12.10 Segurança e governança

**Hermes:** approvals (34 módulos) com Smart LLM risk (temperature 0, 16 tokens), 27 módulos de detecção (shell tokens, ANSI C, heredoc, sudo stdin, env split, self-repo guard, Windows hardline, wmic…), redaction (19 módulos + 4 submódulos), secret scope fail-closed, vault backends, path safety, audit OSV, log hygiene.

**Zavorth:** Policy Broker central, effect boundary (cognição separada de efeitos), approval envelopes/leases, SecretRefs, vault, trusted devices com escopos/expiração/revogação, command/egress guards, cognitive firewall, sentinel, honesty, privacy, receipts (allowed/denied/redacted/approved/blocked/expired/rolled back).

**Veredito:** Zavorth tem a arquitetura de governança mais principiada (effect boundary + envelopes + receipts); Hermes tem detecção/redaction/audit mais amplos e testados. **Gap:** redaction de saída de tool, risk assessment contextual, auditoria de dependências (OSV), log hygiene.

### 12.11 Ops e distribuição

**Hermes:** installers MSIX/DMG/AppImage/native, updater transacional (plan→snapshot→apply→restart→verify→report), PM com 66 módulos e pinning (3 dias Python / 14 dias JS), doctor (8 módulos), observability (~40 módulos, OTLP), 50+ áreas de teste, 44 evals, 90 slash commands, 65 subcomandos.

**Zavorth:** CLI `zavorth doctor/status/providers/capabilities/approvals/receipts/selfmod`, installer NSIS (196 MB com desktop), bundle standalone 92,7 MB, scripts de smoke/security gates, matriz de maturidade operacional, Control dashboard.

**Veredito:** Hermes é mais maduro em distribuição/update/PM/observability/testes. Zavorth tem receipts/doctor/matriz e instalação mais simples. **Gap:** updater do runtime com rollback, pinning de dependências, métricas/OTLP, evals.

### 12.12 Gaps de backend priorizados

> Pré-requisito: os bloqueadores de wiring da §12.13 (compilação do `agent/src`, convergência das stacks de gateway, placeholders) vêm antes de qualquer endurecimento.

**P0 — confiabilidade e operação**
1. Persistência: migrations/repair/health + busca indexada + ledger de usage (espelhar `state.db`).
2. Cron: catch-up, watchdog, tick lock, timezone pin, incidentes.
3. Redaction/secret hygiene em saída de tool e logs; risk assessment contextual (Smart).
4. Updater do runtime com snapshot/rollback + pinning de dependências.

**P1 — profundidade de agente**
5. Subagents resumíveis + worktree + batch + live log.
6. Provider OAuth PKCE/device + credential pool/cooldowns/fallbacks.
7. Catálogo de plugins com admissão/scan/isolamento + hub de skills/curator.
8. MCP OAuth/health/lifecycle/schema cache.
9. Observability (métricas/OTLP) + evals.

**P2 — paridade de execução**
10. Backends de terminal adicionais (docker/ssh/modal/daytona/vercel) — o Zavorth já tem terminal backends; validar cobertura.
11. Delivery ledger/replay por canal + pairing UX.
12. Testes de caos/falha e recuperação de sessão.

> **Nota de honestidade:** o Zavorth **não** é um backend raso — 204 tools, 95 plugins, 29 canais, 184 skills, 4.551 arquivos de domínio e governança real. Os gaps acima são de **endurecimento operacional e ecossistema**, não de ausência de arquitetura. Em várias frentes (governança, receipts, Ensemble, AI Gateway) o Zavorth está à frente do Hermes.

---

### 12.13 Bloqueadores verificados (2026-12-03)

> Confirmado por leitura direta de código e estado nesta data. Corrige a leitura de que o backend do Zavorth seria "só arquitetura": a arquitetura é forte, mas há wiring quebrado e placeholders perigosos.

| # | Achado | Evidência | Efeito |
|---|---|---|---|
| 1 | **`agent/src` não compila** | `agent/src/index.ts:12-16` importa `./EchoClientService.js` (ausente); `ToolRuntimeClientService.ts:3-11,24,35` importa `./EchoTypes.js` e `./EchoResponseParser.js` (os reais são `ToolRuntimeTypes.ts` / `ToolRuntimeResponseParser.ts`); `agent/package.json:12` aponta `smoke:echo` para `src/EchoClientService.smoke.ts` inexistente | voice agent do desktop não builda; smoke de Echo quebrado |
| 2 | **Duas stacks de gateway** | root `src/domain/gateway/` = **70** `.ts` (control socket com `chat.send` em `controlSocketDispatch.ts:676`, `artifact.list` em `:756`, `cron.manage` em `:1499`; contrato em `GatewayControlProtocol.ts:74,85,144`) vs `apps/zavorth-cockpit/src/gateway/` = **2.967** `.ts` (inclui testes; server-methods, session-row-projection, artifacts, cron, exec-approval, device-pairing) | duplicação e divergência de contrato; root não tem `sessionRow` (0 hits); fixtures apontam para `src/gateway/server-methods/*` inexistente no root (`RuntimeAdapterPluginCommandHttpFixtures.ts:690-713`) |
| 3 | **Secrets placeholder** | `ExternalAgentSecretRefResolverBoundary.ts:177,260,274,432` retorna `placeholder(secretRef.id)` | resolução de secret de agente externo entrega valor falso em vez de falhar fechado |
| 4 | **Pagamentos mockados** | `fednow-client.ts:332` `availableBalance: 1000000 // placeholder`; `openbanking-client.ts:224`; `upi-client.ts:241` | conectores financeiros não são reais; risco de decisão sobre saldo fictício |
| 5 | **Capabilities draft não executáveis** | `NodeHostCapabilityService.ts:248` "not implemented on this node host yet"; `ZavorthCapabilityAdapterDraftService.ts:261` `unit-placeholder` | self-mod/capability forge emite drafts que o host não executa |
| 6 | **Ativação fraca** | `config/mcp-servers.json` **8/8** `enabled:false`; `config/capability-plugins/` só `.gitkeep` vs 10 manifests; `runtime/runtime-diagnostics.json`: `discordBridge.enabled:false` com `pendingOutbox:168`, `AIGateway`/`BrowserSidecar` `enabled:false` | capacidade existe no código mas não está ligada no runtime |
| 7 | **Estado runtime poluído** | `runtime/channel-delivery-ledger.json` = **15.437 linhas / 471 KB**, começando com fixtures (`intent-denial-test`); `runtime/cron/` vazio; `packages/gateway-client-web/` só `node_modules` | ledger de entrega não é confiável; cron sem estado; pacote vazio |
| 8 | **Tools parcialmente implementadas** | 8 arquivos retornam `Error: action "…" is not implemented.` (Calendar, Spotify, SkillFeedbackCollector, DocumentExtractor, ReceiptSearch, STT, TTS, VoiceMode) + gaps por variante em DocumentExtractor/TerminalBackends | catálogo de 204 tools supera a profundidade real de várias ações |
| 9 | **Artifacts: paridade, não ausência** | root tem `src/domain/execution/ArtifactsFacade.ts` e `listArtifacts` em `WebAppRouteDepsFactoryService.ts:655` + control socket; cockpit tem a stack completa de artifacts | a lacuna é de paridade/armazenamento entre as duas stacks, não de contrato ausente |

**Leitura corrigida:** o gap do backend Zavorth é de **wiring, ativação e endurecimento**, não de arquitetura. A base de governança (Policy Broker, effect boundary, envelopes, receipts, SecretRefs) é mais principiada que a do Hermes; o que falta é (a) fazer o código compilar e convergir as stacks, (b) remover placeholders perigosos, (c) ligar o que já existe e (d) limpar o estado de runtime. Isso reforça os itens 15-18 da matriz e adiciona bloqueadores P0 que não estavam na primeira leitura.

---

## 13. Matriz consolidada de gaps (impacto × esforço)

| # | Gap | Área | Impacto | Esforço | Prioridade |
|---|---|---|---|---|---|
| 1 | Tray + minimize-to-tray | Electron | Alto | Baixo | P0 |
| 2 | Auto-updater com restart | Electron | Alto | Médio | P0 |
| 3 | Deep link `zavorth://` + single-instance | Electron | Alto | Baixo | P0 |
| 4 | RTL global por locale | i18n | Médio | Baixo | P0 |
| 5 | Composer fixo: morph send/stop/steer + draft + fila | Desktop | Médio | Baixo | P1 |
| 6 | Voice fan + conversa ao vivo + wake word | Desktop/backend | Alto | Alto | P1 |
| 7 | Morph send/stop/steer + draft persistente | Desktop | Médio | Baixo | P1 |
| 8 | Status stack com subagentes | Desktop/backend | Médio | Médio | P1 |
| 9 | Path refs/screenshot/URL dialog/large paste | Desktop | Médio | Médio | P1 |
| 10 | Motion de layout (sidebar/painéis/listas) | Desktop | Médio | Médio | P1 |
| 11 | Import de tema VSCode + temas de usuário | Desktop | Médio | Médio | P1 |
| 12 | CodeMirror inline + diff viewer no chat | Desktop | Médio | Médio | P2 |
| 13 | Ícones de marca (simple-icons) + pixel set | Desktop | Baixo | Baixo | P2 |
| 14 | UI de canais/mensageria, profiles, inbox, library | Desktop | Alto | Alto | P2 |
| 15 | Persistência: migrations/repair/busca/usage ledger | Backend | Alto | Alto | P0 |
| 16 | Cron: catch-up/watchdog/lock/timezone/incidentes | Backend | Alto | Médio | P0 |
| 17 | Redaction/secret hygiene + risk contextual | Backend | Alto | Médio | P0 |
| 18 | Updater do runtime + pinning de deps | Backend/ops | Alto | Médio | P0 |
| 19 | Subagents resumíveis + worktree + batch | Backend | Alto | Alto | P1 |
| 20 | Provider OAuth/fallback/credential pool | Backend | Médio | Alto | P1 |
| 21 | Catálogo/admissão/isolamento de plugins | Backend | Médio | Alto | P1 |
| 22 | MCP OAuth/health/lifecycle | Backend | Médio | Médio | P1 |
| 23 | Observability (OTLP) + evals | Backend/ops | Médio | Alto | P2 |
| 24 | Consolidar dois composers/paletas/settings + Tauri | Estrutura | Médio | Baixo | P1 |
| 25 | `agent/src` não compila (imports Echo ausentes) | Backend/desktop | Alto | Baixo | P0 |
| 26 | Duas stacks de gateway (root 70 vs cockpit 2.967 `.ts`) | Backend | Alto | Alto | P0 |
| 27 | Secrets/pagamentos/capabilities placeholder | Backend/security | Alto | Médio | P0 |
| 28 | MCP 8/8 off, capability-plugins vazio, sidecars off | Backend | Médio | Baixo | P1 |
| 29 | Estado runtime poluído (ledger 15k linhas, cron vazio, gateway-client-web vazio) | Backend | Médio | Baixo | P1 |
| 30 | 8 tools com ações não implementadas | Backend | Médio | Médio | P1 |

---

## 14. Top 10 melhorias para o Zavorth (ordem de execução)

1. **Fechar o ciclo de produto desktop:** tray + updater + deep link + single-instance (4 itens P0, todos de baixo/médio esforço).
2. **RTL global:** um provider de direção no `WorkspaceShell` lendo o locale; testes por superfície.
3. **Composer fixo expressivo:** morph send/stop/steer, fila visível, draft persistente e voz; usar `data-zv-motion` e `spring.ts` sem flutuar.
4. **Voz de verdade:** fan de voz, modo conversa, auto-speak e wake word — o backend já tem STT/TTS/voice mode.
5. **Draft persistente + morph do botão enviar + fila visível:** três melhorias pequenas que mudam a sensação de uso diário.
6. **Status stack com subagentes:** linhas por subagente, stop/steer e heartbeat (o backend tem `DelegationStreamCoordinator`).
7. **Motion de layout:** sidebar/rail/painéis/listas com `motion` ou hook de spring; transições entre superfícies.
8. **Temas autorais:** importar VSCode theme, temas de usuário, accent por perfil, fonte do chat.
9. **Backend P0:** corrigir `agent/src`, convergir as duas stacks de gateway, remover secrets/pagamentos placeholder e só então migrations/repair + cron endurecido + redaction/risk + updater do runtime.
10. **Limpeza estrutural:** remover Tauri fantasma, corrigir `features/mnemos/`, consolidar composers/paletas/settings e limpar o estado de runtime (ledger/cron/gateway-client-web).

---

## 15. O que o Hermes pode aprender com o Zavorth (reciprocidade)

- **Governança como produto:** effect boundary, approval envelopes, receipts legíveis e self-mod preview/rollback são um diferencial real.
- **Channel Mesh:** 29 canais com contrato único de readiness/pairing/outbox é mais coerente que adapters ilhados.
- **i18n:** 37 locales com default `pt` e catálogo de 2.877 chaves; o Hermes tem só 9.
- **Superfícies flutuantes:** island com 18 views, companion, quick entry e wake indicator são uma camada de interação que o Hermes não tem.
- **Rich media:** vídeo, áudio com waveform, citações, bento gallery e Prism widgets no chat.
- **Ensemble:** roles, batch queue, replay events e isolamento por worktree.
- **Matriz de maturidade:** `config/operational-maturity.json` evita docs que prometem o que o runtime não entrega.

---

## 16. Apêndice — estado da atualização dos projetos em `Terceiros`

Atualizados por fast-forward em 2026-12-03:

| Projeto | Commits | HEAD |
|---|---|---|
| openclaw | +2.410 | `c2bfb89a0a5` |
| openbot-nightly | +479 | `9aecd1b7c` |
| opencode | +284 | `d540cd6159` |
| coucou | +106 | `2164348d` |
| nod | +105 | `1c6c70ab` |
| CopilotKit | +83 | `2ab6dad94f` |
| openui | +26 | `72f3f77` |
| OpenDots | +5 | `521c8ce` |
| odysseus | +3 | `e3d13f40` |
| mimo-code | +2 | `a2ad358a` |

Já em dia: deepseek-harness, dsh-superagent-prototype, grok build, harness-studio, OpenBot, OpenBOT-ashhart, OpenIntelligentUI, OpenDuet, OpenMuse, WebRAD.
Sem upstream (não tocados): `agentes-chat` (`chore/mit-relicense`), `gods-eye-view` (`integration/upstream-port`).

**Installs:** openclaw, nod, OpenDots e opencode instalados; opencode fechou com exit 1 (3.098 pacotes, 3 falhas de pós-install). `openui` instalou as dependências (lockfile up-to-date); o `prepare` do `angular-lang` falha por path no Windows. `coucou` (brain/cloud) está bloqueado por `better-sqlite3` nativo: sem Visual Studio Build Tools e sem prebuild para Node 24; requer Node 22 ou MSVC.

**Hermes:** atualizado para `403e210263` (+79 commits), desktop rebuildado (exit 0), gateway reiniciado e app conectado na UI nova.
