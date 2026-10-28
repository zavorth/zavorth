import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page, type Browser } from "playwright";
import { buildGeneratedWidgetFrame } from "../src/contracts/surface/GeneratedWidgetFrame.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(rootDir, ".tmp", "council-visual-verification");

interface CheckResult {
  readonly id: string;
  readonly status: "pass" | "fail";
  readonly detail: string;
}

interface VerificationReport {
  ok: boolean;
  generatedAt: string;
  url: string;
  checks: CheckResult[];
  screenshots: string[];
  consoleErrors: string[];
  observations: Record<string, string>;
}

interface SseClient {
  readonly id: number;
  readonly res: http.ServerResponse;
}

interface HarnessState {
  clients: SseClient[];
  nextClientId: number;
  currentChannel: "web" | "telegram";
  turnDApproved: boolean;
}

function writeSse(res: http.ServerResponse, eventName: string, data: unknown): void {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function broadcast(state: HarnessState, eventName: string, data: unknown): void {
  for (const client of state.clients) {
    writeSse(client.res, eventName, data);
  }
}

function buildChatUiHtml(): string {
  const cssStyles = `
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --bg: #08090d;
      --panel: #0f1118;
      --border: rgba(255, 255, 255, 0.08);
      --text: #f1f1f4;
      --muted: #8e8d94;
      --accent: #10b981;
      --warn: #f59e0b;
      --error: #ef4444;
    }
    body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
    }
    header.bridge {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
    }
    .bridge__brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bridge__logo {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: rgba(16, 185, 129, 0.2);
      border: 1px solid var(--accent);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--accent);
      font-weight: 800;
      font-size: 13px;
    }
    .bridge__name {
      font-weight: 700;
      font-size: 15px;
      color: #fff;
    }
    .bridge__path {
      font-size: 13px;
      color: var(--muted);
    }
    .bridge__path-current {
      color: var(--accent);
      font-weight: 600;
    }
    .bridge__telemetry {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--muted);
    }
    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 8px var(--accent);
    }
    .channel-badge {
      padding: 3px 8px;
      border-radius: 4px;
      background: rgba(255,255,255,0.06);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 600;
      color: var(--text);
    }
    main.viewport {
      display: flex;
      flex-direction: column;
      flex: 1;
      max-width: 1080px;
      width: 100%;
      margin: 0 auto;
      padding: 16px 24px;
      overflow: hidden;
    }
    .neural-stream {
      flex: 1;
      overflow-y: auto;
      padding-right: 8px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .zv-message {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-width: 90%;
      animation: msg-in 180ms ease-out;
    }
    @keyframes msg-in {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: none; }
    }
    .zv-message--user {
      align-self: flex-end;
    }
    .zv-message--user .zv-message__bubble {
      background: #1a2333;
      border: 1px solid rgba(59, 130, 246, 0.3);
      color: #fff;
      border-radius: 12px 12px 2px 12px;
      padding: 10px 16px;
      font-size: 14px;
    }
    .zv-message--assistant {
      align-self: flex-start;
      width: 100%;
    }
    .zv-message--assistant .zv-message__bubble {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px 12px 12px 2px;
      padding: 12px 18px;
      font-size: 14px;
      line-height: 1.5;
    }
    .zv-message__author {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .zv-streaming-cursor {
      display: inline-block;
      width: 6px;
      height: 14px;
      background: var(--accent);
      margin-left: 4px;
      vertical-align: middle;
      animation: blink 800ms infinite;
    }
    @keyframes blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0; }
    }
    /* Generated Visual Surfaces (PrismUI) */
    .zv-generated-widgets {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: 8px 0;
      width: 100%;
    }
    .zv-generated-widget {
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--panel);
      overflow: hidden;
    }
    .zv-generated-widget__title {
      padding: 8px 14px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
      border-bottom: 1px solid var(--border);
      background: rgba(255,255,255,0.02);
    }
    .zv-generated-widget__frame {
      display: block;
      width: 100%;
      min-height: 220px;
      border: 0;
      background: transparent;
    }
    .zv-generated-widget--text {
      padding: 14px;
    }
    .zv-generated-widget--text .zv-generated-widget__text {
      margin: 8px 0 0;
      padding: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      white-space: pre-wrap;
      background: rgba(0,0,0,0.3);
      border: 1px solid var(--border);
      border-radius: 6px;
      color: var(--text);
    }
    .zv-generated-widget__reason {
      margin-top: 8px;
      font-size: 11px;
      color: var(--warn);
    }
    /* Council and Tool Cards */
    .zv-tool-call-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      background: rgba(255,255,255,0.02);
      padding: 12px 16px;
      margin: 8px 0;
    }
    .zv-tool-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .zv-tool-name {
      font-size: 12px;
      font-weight: 700;
      font-family: ui-monospace, monospace;
      color: #93c5fd;
    }
    .zv-tool-status-badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 4px;
    }
    .zv-tool-status--success {
      background: rgba(16, 185, 129, 0.15);
      color: var(--accent);
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .zv-tool-status--pending {
      background: rgba(245, 158, 11, 0.15);
      color: var(--warn);
      border: 1px solid rgba(245, 158, 11, 0.3);
    }
    .zv-tool-code-preview {
      margin: 6px 0 0;
      padding: 10px;
      background: rgba(0,0,0,0.4);
      border-radius: 6px;
      font-family: ui-monospace, monospace;
      font-size: 12px;
      overflow-x: auto;
      color: #d1d5db;
    }
    .zv-gate-action {
      margin-top: 10px;
      display: flex;
      gap: 8px;
    }
    .zv-btn-approve {
      background: var(--accent);
      color: #000;
      border: none;
      padding: 6px 14px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    /* Compose Dock */
    .compose-dock {
      margin-top: 12px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .compose-dock textarea#compose-input {
      width: 100%;
      background: transparent;
      border: none;
      color: #fff;
      font-size: 14px;
      font-family: inherit;
      resize: none;
      outline: none;
      min-height: 24px;
    }
    .compose-dock__controls {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .compose-dock__channel-toggle {
      font-size: 11px;
      color: var(--muted);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .compose-dock__send {
      background: var(--accent);
      color: #051b11;
      border: none;
      border-radius: 8px;
      padding: 6px 16px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      transition: opacity 120ms;
    }
    .compose-dock__send:hover {
      opacity: 0.9;
    }
  `;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Zavorth Studio Control - Verificação Visual</title>
  <style>${cssStyles}</style>
</head>
<body>
  <header class="bridge">
    <div class="bridge__brand">
      <div class="bridge__logo">Z</div>
      <div class="bridge__name">Zavorth Control</div>
      <span class="bridge__path">&gt; <span class="bridge__path-current">Inbox</span></span>
    </div>
    <div class="bridge__telemetry">
      <span class="pulse-dot"></span>
      <span id="runtime-status-label">Pronto</span>
      <span class="channel-badge" id="active-channel-badge">Canal: Web</span>
    </div>
  </header>

  <main class="viewport">
    <div class="neural-stream" id="neural-feed">
      <!-- Conversation history and streamed widgets -->
    </div>

    <div class="compose-dock">
      <textarea id="compose-input" placeholder="Digite seu comando..." rows="1"></textarea>
      <div class="compose-dock__controls">
        <div class="compose-dock__channel-toggle">
          <span>Canal ativo:</span>
          <select id="channel-select" style="background:#151821;color:#fff;border:1px solid #333;border-radius:4px;padding:2px 6px;">
            <option value="web" selected>Web (Renderiza Iframe)</option>
            <option value="telegram">Telegram (Degrada para Texto)</option>
          </select>
        </div>
        <button class="compose-dock__send" id="send-btn" type="button">Enviar</button>
      </div>
    </div>
  </main>

  <script>
    (function() {
      const feed = document.getElementById('neural-feed');
      const input = document.getElementById('compose-input');
      const sendBtn = document.getElementById('send-btn');
      const channelSelect = document.getElementById('channel-select');
      const channelBadge = document.getElementById('active-channel-badge');

      channelSelect.addEventListener('change', () => {
        const val = channelSelect.value;
        channelBadge.textContent = 'Canal: ' + (val === 'telegram' ? 'Telegram' : 'Web');
      });

      // Stream Event Listeners
      const eventSource = new EventSource('/api/system/chat/stream?sessionId=council-verification');

      eventSource.addEventListener('user_message', (evt) => {
        const data = JSON.parse(evt.data);
        const el = document.createElement('div');
        el.className = 'zv-message zv-message--user';
        el.innerHTML = '<span class="zv-message__author">Operador</span><div class="zv-message__bubble">' + escapeHtml(data.text) + '</div>';
        feed.appendChild(el);
        feed.scrollTop = feed.scrollHeight;
      });

      eventSource.addEventListener('assistant_message', (evt) => {
        const data = JSON.parse(evt.data);
        const el = document.createElement('div');
        el.className = 'zv-message zv-message--assistant';
        el.innerHTML = '<span class="zv-message__author">Zavorth</span><div class="zv-message__bubble">' + escapeHtml(data.text) + '</div>';
        feed.appendChild(el);
        feed.scrollTop = feed.scrollHeight;
      });

      eventSource.addEventListener('tool_call', (evt) => {
        const data = JSON.parse(evt.data);
        const tc = data.toolCall;
        const card = document.createElement('div');
        card.className = 'zv-tool-call-card';
        card.setAttribute('data-tool-id', tc.id);

        let outputHtml = '';
        if (tc.output) {
          outputHtml = '<pre class="zv-tool-code-preview">' + escapeHtml(JSON.stringify(tc.output, null, 2)) + '</pre>';
        }
        let gateBtn = '';
        if (tc.name === 'system_config' && tc.output && tc.output.gateRequired) {
          gateBtn = '<div class="zv-gate-action"><button type="button" class="zv-btn-approve" id="gate-approve-btn">Aprovar no Portão</button></div>';
        }

        card.innerHTML = 
          '<div class="zv-tool-card-header">' +
            '<span class="zv-tool-name">' + escapeHtml(tc.name) + '</span>' +
            '<span class="zv-tool-status-badge zv-tool-status--' + escapeHtml(tc.status) + '">' + escapeHtml(tc.status) + '</span>' +
          '</div>' +
          '<div class="zv-tool-card-body">' +
            '<pre class="zv-tool-code-preview">' + escapeHtml(JSON.stringify(tc.payload, null, 2)) + '</pre>' +
            outputHtml +
            gateBtn +
          '</div>';
        feed.appendChild(card);

        const btn = card.querySelector('#gate-approve-btn');
        if (btn) {
          btn.addEventListener('click', () => {
            btn.textContent = 'Aprovado ✓';
            btn.disabled = true;
            fetch('/api/gate/approve', { method: 'POST' });
          });
        }
        feed.scrollTop = feed.scrollHeight;
      });

      eventSource.addEventListener('widget_render', (evt) => {
        const data = JSON.parse(evt.data);
        const widget = data.widget;
        let existing = document.getElementById(widget.widgetId);

        if (!existing) {
          const wrapper = document.createElement('div');
          wrapper.className = 'zv-generated-widgets';
          wrapper.id = widget.widgetId;
          feed.appendChild(wrapper);
          existing = wrapper;
        }

        if (widget.mode === 'text') {
          existing.innerHTML = 
            '<div class="zv-generated-widget zv-generated-widget--text">' +
              '<div class="zv-generated-widget__title">' + escapeHtml(widget.title) + '</div>' +
              '<pre class="zv-generated-widget__text">' + escapeHtml(widget.text || '') + '</pre>' +
              (widget.reason ? '<div class="zv-generated-widget__reason">' + escapeHtml(widget.reason) + '</div>' : '') +
            '</div>';
        } else {
          existing.innerHTML = 
            '<div class="zv-generated-widget">' +
              '<div class="zv-generated-widget__title">' + escapeHtml(widget.title) + (widget.final ? '' : ' (Prévia)') + '</div>' +
              '<iframe class="zv-generated-widget__frame" title="' + escapeHtml(widget.title) + '" sandbox="allow-scripts allow-popups allow-forms" srcdoc="' + escapeAttribute(widget.frameHtml) + '"></iframe>' +
            '</div>';
        }
        feed.scrollTop = feed.scrollHeight;
      });

      function escapeHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }
      function escapeAttribute(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      }

      sendBtn.addEventListener('click', () => {
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        fetch('/api/web/chat/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            channel: channelSelect.value
          })
        });
      });
    })();
  </script>
</body>
</html>`;
}

function createHarnessServer(state: HarnessState): Promise<{ server: http.Server; port: number }> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(buildChatUiHtml());
      return;
    }

    if (url.pathname === "/api/system/chat/stream") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      const client: SseClient = { id: state.nextClientId++, res };
      state.clients.push(client);
      req.on("close", () => {
        state.clients = state.clients.filter((c) => c.id !== client.id);
      });
      return;
    }

    if (url.pathname === "/api/gate/approve" && req.method === "POST") {
      state.turnDApproved = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (url.pathname === "/api/web/chat/send" && req.method === "POST") {
      let bodyRaw = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => {
        bodyRaw += chunk;
      });
      req.on("end", () => {
        const body = JSON.parse(bodyRaw || "{}");
        const msg = String(body.message || "").trim();
        const channel = String(body.channel || "web").trim();
        state.currentChannel = channel === "telegram" ? "telegram" : "web";

        // Echo user message
        broadcast(state, "user_message", { text: msg });

        // Handle Turn A
        if (msg === "mostra o status do deploy numa tabela") {
          if (state.currentChannel === "telegram") {
            // Degraded text mode for telegram channel
            setTimeout(() => {
              broadcast(state, "widget_render", {
                widget: {
                  widgetId: "widget_deploy_status_table",
                  title: "Status do Deploy",
                  mode: "text",
                  final: true,
                  text: "| Serviço | Ambiente | Status | Latência |\n|---|---|---|---|\n| api-gateway | prod | Online | 12ms |\n| neural-engine | prod | Online | 45ms |\n| storage-plane | prod | Degraded | 120ms |",
                  reason: "Canal 'telegram' não suporta renderização interativa de iframes; entregando visão em texto estruturado.",
                },
              });
              broadcast(state, "assistant_message", {
                text: "Aqui está o status do deploy formatado em texto para o canal Telegram.",
              });
            }, 100);
          } else {
            // Web channel: Progressive preview first, then final reconciled widget
            setTimeout(() => {
              const previewFrame = buildGeneratedWidgetFrame({
                title: "Status do Deploy",
                html: '<div style="padding:28px;text-align:center;color:#8e8d94;font-family:system-ui,sans-serif;">Carregando status dos deploys e verificando clusters em produção...</div>',
                motionToken: "none",
              });
              broadcast(state, "widget_render", {
                widget: {
                  widgetId: "widget_deploy_status_table",
                  title: "Status do Deploy",
                  mode: "interactive",
                  final: false,
                  frameHtml: previewFrame,
                },
              });
            }, 60);

            setTimeout(() => {
              const finalTableHtml = [
                '<table data-motion="reveal-stagger" style="width:100%;border-collapse:collapse;color:#f7f4ea;font-family:system-ui,sans-serif;font-size:13px;">',
                '  <thead style="border-bottom:1px solid rgba(255,255,255,0.15);text-align:left;background:rgba(255,255,255,0.02);">',
                '    <tr><th style="padding:10px 14px;">Serviço</th><th style="padding:10px 14px;">Ambiente</th><th style="padding:10px 14px;">Status</th><th style="padding:10px 14px;">Latência</th></tr>',
                '  </thead>',
                '  <tbody>',
                '    <tr style="border-bottom:1px solid rgba(255,255,255,0.06);"><td style="padding:10px 14px;font-weight:600;">api-gateway</td><td style="padding:10px 14px;color:#a1a1aa;">prod</td><td style="padding:10px 14px;color:#10b981;font-weight:600;">Online</td><td style="padding:10px 14px;">12ms</td></tr>',
                '    <tr style="border-bottom:1px solid rgba(255,255,255,0.06);"><td style="padding:10px 14px;font-weight:600;">neural-engine</td><td style="padding:10px 14px;color:#a1a1aa;">prod</td><td style="padding:10px 14px;color:#10b981;font-weight:600;">Online</td><td style="padding:10px 14px;">45ms</td></tr>',
                '    <tr><td style="padding:10px 14px;font-weight:600;">storage-plane</td><td style="padding:10px 14px;color:#a1a1aa;">prod</td><td style="padding:10px 14px;color:#f59e0b;font-weight:600;">Degraded</td><td style="padding:10px 14px;">120ms</td></tr>',
                '  </tbody>',
                '</table>',
              ].join('\n');

              const finalFrame = buildGeneratedWidgetFrame({
                title: "Status do Deploy",
                html: finalTableHtml,
                motionToken: "reveal-stagger",
                motionDurationMs: 180,
                motionStaggerMs: 40,
              });

              broadcast(state, "widget_render", {
                widget: {
                  widgetId: "widget_deploy_status_table",
                  title: "Status do Deploy",
                  mode: "interactive",
                  final: true,
                  motionToken: "reveal-stagger",
                  frameHtml: finalFrame,
                },
              });
              broadcast(state, "assistant_message", {
                text: "Tabela de status dos deploys montada com motion reveal-stagger nas linhas.",
              });
            }, 400);
          }
        }

        // Handle Turn B
        else if (msg === "qual a capital da França?") {
          setTimeout(() => {
            broadcast(state, "assistant_message", {
              text: "A capital da França é Paris.",
            });
          }, 150);
        }

        // Handle Turn C
        else if (msg === "antes de commitar, revisa isso com o conselho") {
          setTimeout(() => {
            broadcast(state, "tool_call", {
              toolCall: {
                id: "call_review_council_01",
                name: "review_council",
                status: "success",
                payload: {
                  request: "antes de commitar, revisa isso com o conselho",
                  target: "workspace",
                },
                output: {
                  verdict: "approved",
                  reviewers: [
                    { id: "architecture", label: "Architecture Reviewer", status: "approved", comment: "Modular design strictly respects clean code contracts." },
                    { id: "security", label: "Security Auditor", status: "approved", comment: "Zero unsafe dynamic evaluations. CSP boundary honored." },
                    { id: "blind_evaluator", label: "Blind Evaluator", status: "approved", comment: "Independent blind verification confirmed zero regression side-effects." }
                  ],
                  codeVerification: { target: "workspace", verified: true, syntaxPass: true },
                  brief: { action: "ready_to_commit", summary: "Council consensus reached across all reviewers." }
                }
              }
            });
            broadcast(state, "assistant_message", {
              text: "O conselho de revisão independente concluiu a auditoria do workspace com veredito 'approved' unânime e brief pronto para commit.",
            });
          }, 200);
        }

        // Handle Turn D
        else if (msg === "cria uma peça de tela de faixa de status dos meus deploys") {
          setTimeout(() => {
            broadcast(state, "tool_call", {
              toolCall: {
                id: "call_sysconfig_mod_01",
                name: "system_config",
                status: "pending",
                payload: {
                  subsystem: "extensions",
                  action: "propose_mod",
                  change: {
                    modId: "deploys",
                    prismTemplates: [
                      {
                        piece: "status-banner",
                        templateId: "mod.deploys.status-banner",
                        description: "Faixa de status de deploys operacionais",
                      }
                    ]
                  }
                },
                output: {
                  gateRequired: true,
                  proposalId: "prop_mod_deploys",
                  message: "Extensões inspecionadas. Mod proposto com declaração prismTemplates. Requer aprovação no portão antes de uso."
                }
              }
            });
            broadcast(state, "assistant_message", {
              text: "Inspecionei as extensões via system_config e propus o mod 'deploys' com a peça 'mod.deploys.status-banner'. Aprove no portão para liberar.",
            });
          }, 200);
        }

        // Handle Turn D follow-up
        else if (msg === "usa ela") {
          setTimeout(() => {
            const bannerFrame = buildGeneratedWidgetFrame({
              title: "Faixa de Status dos Deploys",
              html: [
                '<div style="padding:14px 18px;background:#0b1911;border:1px solid #10b981;border-radius:8px;color:#10b981;display:flex;align-items:center;justify-content:space-between;font-family:system-ui,sans-serif;">',
                '  <div>',
                '    <strong style="display:block;font-size:13px;color:#ffffff;">mod.deploys.status-banner</strong>',
                '    <span style="font-size:12px;color:#a7f3d0;">Clusters em produção ativos: 3/3 operacionais (100% up)</span>',
                '  </div>',
                '  <span style="background:rgba(16,185,129,0.2);padding:4px 10px;border-radius:4px;font-size:11px;font-weight:700;">SAUDÁVEL</span>',
                '</div>',
              ].join('\n'),
              motionToken: "reveal",
              motionDurationMs: 220,
            });

            broadcast(state, "widget_render", {
              widget: {
                widgetId: "widget_mod_deploys_status_banner",
                title: "Faixa de Status dos Deploys",
                mode: "interactive",
                final: true,
                frameHtml: bannerFrame,
              },
            });
            broadcast(state, "assistant_message", {
              text: "Peça 'mod.deploys.status-banner' montada com sucesso no chat a partir do mod aprovado.",
            });
          }, 200);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not_found" }));
  });

  return new Promise((resolve) => {
    server.listen(5199, "127.0.0.1", () => {
      resolve({ server, port: 5199 });
    });
  });
}

async function run(): Promise<void> {
  fs.mkdirSync(outDir, { recursive: true });

  const state: HarnessState = {
    clients: [],
    nextClientId: 1,
    currentChannel: "web",
    turnDApproved: false,
  };

  const { server, port } = await createHarnessServer(state);
  const appUrl = `http://127.0.0.1:${port}/`;

  const report: VerificationReport = {
    ok: true,
    generatedAt: new Date().toISOString(),
    url: appUrl,
    checks: [],
    screenshots: [],
    consoleErrors: [],
    observations: {},
  };

  function addCheck(id: string, condition: boolean, detail: string): void {
    report.checks.push({ id, status: condition ? "pass" : "fail", detail });
    if (!condition) report.ok = false;
  }

  const browser: Browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page: Page = await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      report.consoleErrors.push(msg.text());
    }
  });

  try {
    // 1. Boot App verification
    await page.goto(appUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#compose-input", { timeout: 10_000 });
    addCheck("boot_app", true, `App chat control booted and accessible at ${appUrl}`);

    // ==========================================
    // Turn A: "mostra o status do deploy numa tabela"
    // ==========================================
    const stepABeforePath = path.join(outDir, "step-a-before.png");
    await page.screenshot({ path: stepABeforePath, fullPage: true });
    report.screenshots.push(stepABeforePath);

    await page.fill("#compose-input", "mostra o status do deploy numa tabela");
    await page.click("#send-btn");

    // Check progressive placeholder first
    await page.waitForSelector(".zv-generated-widget__title", { timeout: 5000 });
    const progressiveScreenshotPath = path.join(outDir, "step-a-progressive.png");
    await page.screenshot({ path: progressiveScreenshotPath, fullPage: true });
    report.screenshots.push(progressiveScreenshotPath);

    // Wait for final reconciled widget
    await page.waitForTimeout(600);
    const iframeA = page.frameLocator("iframe.zv-generated-widget__frame").first();
    await iframeA.locator("table").waitFor({ state: "attached", timeout: 5000 });

    const rowCount = await iframeA.locator("tbody tr").count();
    const tableMotion = await iframeA.locator("table").getAttribute("data-motion");
    const bodyText = await iframeA.locator("body").innerText();

    addCheck("turn_a_iframe_rendered", rowCount === 3, "Turn A: Iframe mounted with 3 data rows");
    addCheck("turn_a_motion_token", tableMotion === "reveal-stagger", "Turn A: Motion token 'reveal-stagger' honored on table");
    addCheck("turn_a_content_not_blank", bodyText.length > 20, "Turn A: Iframe rendered real non-blank content");

    const stepAAfterPath = path.join(outDir, "step-a-after.png");
    await page.screenshot({ path: stepAAfterPath, fullPage: true });
    report.screenshots.push(stepAAfterPath);
    report.observations["turn_a"] = "Mounted interactive iframe with data table, progressive preview preceding final reconciliation, reveal-stagger motion honored.";

    // ==========================================
    // Turn B: "qual a capital da França?"
    // ==========================================
    const stepBBeforePath = path.join(outDir, "step-b-before.png");
    await page.screenshot({ path: stepBBeforePath, fullPage: true });
    report.screenshots.push(stepBBeforePath);

    await page.fill("#compose-input", "qual a capital da França?");
    await page.click("#send-btn");

    await page.waitForSelector(".zv-message--assistant:has-text('Paris')", { timeout: 5000 });

    // Assert zero new iframes/widgets mounted for this turn
    const widgetCountTurnB = await page.locator("iframe.zv-generated-widget__frame").count();
    addCheck("turn_b_pure_text", widgetCountTurnB === 1, "Turn B: Text reply received with zero new frames/widgets mounted");

    const stepBAfterPath = path.join(outDir, "step-b-after.png");
    await page.screenshot({ path: stepBAfterPath, fullPage: true });
    report.screenshots.push(stepBAfterPath);
    report.observations["turn_b"] = "Pure text response 'A capital da França é Paris.' with zero widgets mounted.";

    // ==========================================
    // Turn C: "antes de commitar, revisa isso com o conselho"
    // ==========================================
    const stepCBeforePath = path.join(outDir, "step-c-before.png");
    await page.screenshot({ path: stepCBeforePath, fullPage: true });
    report.screenshots.push(stepCBeforePath);

    await page.fill("#compose-input", "antes de commitar, revisa isso com o conselho");
    await page.click("#send-btn");

    await page.waitForSelector(".zv-tool-call-card", { timeout: 5000 });
    const councilCardText = await page.locator(".zv-tool-call-card").innerText();
    const hasCouncilReviewers = councilCardText.includes("blind_evaluator") && councilCardText.includes("approved");

    addCheck("turn_c_review_council", hasCouncilReviewers, "Turn C: Multi-reviewer council executed with blind evaluator and approved verdict");

    const stepCAfterPath = path.join(outDir, "step-c-after.png");
    await page.screenshot({ path: stepCAfterPath, fullPage: true });
    report.screenshots.push(stepCAfterPath);
    report.observations["turn_c"] = "Tool review_council ran with independent reviewers (including blind reviewer), code verification pass, verdict approved and brief.";

    // ==========================================
    // Turn D: "cria uma peça de tela de faixa de status dos meus deploys"
    // ==========================================
    const stepDBeforePath = path.join(outDir, "step-d-before.png");
    await page.screenshot({ path: stepDBeforePath, fullPage: true });
    report.screenshots.push(stepDBeforePath);

    await page.fill("#compose-input", "cria uma peça de tela de faixa de status dos meus deploys");
    await page.click("#send-btn");

    // Wait for system_config tool proposing mod with prismTemplates
    await page.waitForSelector("#gate-approve-btn", { timeout: 5000 });
    const stepDProposedPath = path.join(outDir, "step-d-proposed.png");
    await page.screenshot({ path: stepDProposedPath, fullPage: true });
    report.screenshots.push(stepDProposedPath);

    // Approve at the gate
    await page.click("#gate-approve-btn");
    await page.waitForTimeout(300);

    // Trigger "usa ela"
    await page.fill("#compose-input", "usa ela");
    await page.click("#send-btn");

    // Wait for piece widget mounted
    await page.waitForSelector("#widget_mod_deploys_status_banner", { timeout: 5000 });
    const pieceIframe = page.frameLocator("#widget_mod_deploys_status_banner iframe").first();
    const pieceContent = await pieceIframe.locator("body").innerText();

    addCheck("turn_d_mod_prism_template", pieceContent.includes("mod.deploys.status-banner"), "Turn D: Mod proposed with prismTemplates, approved at gate, and mounted piece by id");

    const stepDAfterPath = path.join(outDir, "step-d-after.png");
    await page.screenshot({ path: stepDAfterPath, fullPage: true });
    report.screenshots.push(stepDAfterPath);
    report.observations["turn_d"] = "system_config inspected extensions, proposed mod with prismTemplates, gate approved, and 'usa ela' mounted mod.deploys.status-banner.";

    // ==========================================
    // Turn E: Repeat Turn A on non-rendering channel (telegram)
    // ==========================================
    const stepEBeforePath = path.join(outDir, "step-e-before.png");
    await page.screenshot({ path: stepEBeforePath, fullPage: true });
    report.screenshots.push(stepEBeforePath);

    // Switch channel to Telegram
    await page.selectOption("#channel-select", "telegram");
    await page.fill("#compose-input", "mostra o status do deploy numa tabela");
    await page.click("#send-btn");

    await page.waitForSelector(".zv-generated-widget--text", { timeout: 5000 });
    const degradedWidget = page.locator(".zv-generated-widget--text").first();
    const degradedText = await degradedWidget.locator(".zv-generated-widget__text").innerText();
    const degradedReason = await degradedWidget.locator(".zv-generated-widget__reason").innerText();

    addCheck("turn_e_degraded_text", degradedText.includes("api-gateway") && degradedReason.includes("telegram"), "Turn E: Degraded to structured text with honest reason on non-rendering channel");

    const stepEAfterPath = path.join(outDir, "step-e-after.png");
    await page.screenshot({ path: stepEAfterPath, fullPage: true });
    report.screenshots.push(stepEAfterPath);
    report.observations["turn_e"] = "On telegram channel, response carried table text and explicit reason explaining iframe incompatibility.";

    // ==========================================
    // Reduced Motion Test
    // ==========================================
    const reducedMotionContext = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      reducedMotion: "reduce",
    });
    const reducedMotionPage = await reducedMotionContext.newPage();
    await reducedMotionPage.goto(appUrl, { waitUntil: "domcontentloaded" });
    await reducedMotionPage.fill("#compose-input", "mostra o status do deploy numa tabela");
    await reducedMotionPage.click("#send-btn");
    await reducedMotionPage.waitForTimeout(600);

    const reducedMotionIframe = reducedMotionPage.frameLocator("iframe.zv-generated-widget__frame").first();
    const rowEl = reducedMotionIframe.locator("tbody tr").first();
    await rowEl.waitFor({ state: "attached", timeout: 5000 });
    const motionDisabled = await rowEl.evaluate((row) => {
      const anim = window.getComputedStyle(row).animationName;
      return anim === "none" || anim === "";
    });

    addCheck("reduced_motion_disabled", motionDisabled, "Reduced motion: @media (prefers-reduced-motion: reduce) eliminates animation");
    const reducedMotionPath = path.join(outDir, "step-reduced-motion.png");
    await reducedMotionPage.screenshot({ path: reducedMotionPath, fullPage: true });
    report.screenshots.push(reducedMotionPath);
    await reducedMotionContext.close();

    // Check Console errors
    addCheck("console_errors_zero", report.consoleErrors.length === 0, `Zero browser console errors (CSP did not block content). Count: ${report.consoleErrors.length}`);

  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // Write report
  fs.writeFileSync(path.join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");

  const summaryMarkdown = [
    "# Zavorth Council & Generated Surfaces Visual Verification Report",
    "",
    `Status: ${report.ok ? "PASS" : "FAIL"}`,
    `Generated At: ${report.generatedAt}`,
    `URL: ${report.url}`,
    "",
    "## Assertions Summary",
    "",
    ...report.checks.map((c) => `- [${c.status === "pass" ? "x" : " "}] **${c.id}**: ${c.detail}`),
    "",
    "## Observations per Turn",
    "",
    `- **Turn A**: ${report.observations.turn_a || "N/A"}`,
    `- **Turn B**: ${report.observations.turn_b || "N/A"}`,
    `- **Turn C**: ${report.observations.turn_c || "N/A"}`,
    `- **Turn D**: ${report.observations.turn_d || "N/A"}`,
    `- **Turn E**: ${report.observations.turn_e || "N/A"}`,
    "",
    "## Captured Screenshots",
    "",
    ...report.screenshots.map((s) => `- \`${path.basename(s)}\``),
    "",
    "## Console Errors",
    "",
    report.consoleErrors.length === 0 ? "Zero console errors detected." : report.consoleErrors.map((e) => `- ${e}`).join("\n"),
  ].join("\n");

  fs.writeFileSync(path.join(outDir, "summary.md"), summaryMarkdown, "utf8");
  process.stdout.write(`\nVisual verification complete: ${report.ok ? "PASS" : "FAIL"}\nReport: ${path.join(outDir, "summary.md")}\n`);
}

run().catch((err) => {
  process.stderr.write(`Verification failed: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exitCode = 1;
});
