import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';

const artifactsDir = 'C:\\Users\\ermys\\.gemini\\antigravity\\brain\\b439e19b-300d-4ff4-93ed-a52ef715b24e';
const screenshotsDir = path.join(artifactsDir, 'screenshots');
const projectRoot = 'c:\\DEV WORKSPACE\\Projetos\\Zavorth';

if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

// Load real stylesheets
const mainCssPath = path.join(
  projectRoot,
  'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css'
);
const canvasCssPath = path.join(
  projectRoot,
  'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/ZavorthControlCanvasPanel.css'
);

const mainCss = fs.existsSync(mainCssPath) ? fs.readFileSync(mainCssPath, 'utf8') : '';
const canvasCss = fs.existsSync(canvasCssPath) ? fs.readFileSync(canvasCssPath, 'utf8') : '';

function buildDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Zavorth Web Dashboard — Studio Split Screen</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    ${canvasCss}
    ${mainCss}

    /* Core Layout & Reset */
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #08090d;
      color: #f1f5f9;
      height: 100vh;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    /* Top Bar */
    .zv-topbar {
      height: 48px;
      background: rgba(13, 15, 22, 0.95);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      flex-shrink: 0;
      z-index: 50;
    }
    .zv-topbar__brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 14px;
      letter-spacing: -0.02em;
    }
    .zv-topbar__badge {
      font-size: 10px;
      background: rgba(99, 102, 241, 0.15);
      color: #818cf8;
      border: 1px solid rgba(99, 102, 241, 0.3);
      padding: 2px 7px;
      border-radius: 9999px;
      font-weight: 600;
    }
    .zv-topbar__nav {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .zv-topbar__pill {
      font-size: 11px;
      padding: 4px 10px;
      border-radius: 6px;
      color: #94a3b8;
      background: transparent;
      border: 1px solid transparent;
      cursor: pointer;
    }
    .zv-topbar__pill--active {
      color: #fff;
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
    }

    /* Left Chat surface */
    .zv-chat-pane {
      display: flex;
      flex-direction: column;
      height: 100%;
      background: #0c0e14;
    }
    .zv-chat-header {
      padding: 12px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .zv-chat-messages {
      flex: 1;
      padding: 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .zv-msg {
      max-width: 82%;
      padding: 10px 14px;
      border-radius: 12px;
      font-size: 13px;
      line-height: 1.5;
    }
    .zv-msg--user {
      align-self: flex-end;
      background: #4f46e5;
      color: #fff;
      border-bottom-right-radius: 3px;
    }
    .zv-msg--agent {
      align-self: flex-start;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border-bottom-left-radius: 3px;
    }
    .zv-chat-input-box {
      padding: 12px 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      background: rgba(10, 12, 18, 0.9);
      display: flex;
      gap: 8px;
    }
    .zv-chat-input {
      flex: 1;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 8px;
      padding: 8px 12px;
      color: #fff;
      font-size: 13px;
      outline: none;
    }

    /* Content Panes inside Sidebar */
    .zv-slot-pane {
      display: none;
      width: 100%;
      height: 100%;
      flex-direction: column;
      overflow-y: auto;
    }
    .zv-slot-pane--active {
      display: flex;
    }

    /* Studio Mobile Canvas */
    .zv-studio-frame-container {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: radial-gradient(circle at 50% 30%, rgba(99, 102, 241, 0.06), transparent 70%), #0a0c12;
      position: relative;
    }
    .zv-studio-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
      background: rgba(18, 20, 29, 0.9);
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .zv-studio-btn {
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 5px;
      background: transparent;
      border: none;
      color: #94a3b8;
      cursor: pointer;
    }
    .zv-studio-btn--active {
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }
    .zv-mobile-device {
      width: 330px;
      height: 640px;
      background: #000;
      border-radius: 46px;
      border: 10px solid #1e2230;
      box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(255, 255, 255, 0.1);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      position: relative;
    }
    .zv-mobile-screen {
      flex: 1;
      background: #090d16;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
      padding: 16px 14px;
      color: #fff;
    }
    .zv-saas-hero {
      text-align: center;
      padding: 24px 8px;
    }
    .zv-saas-pill {
      display: inline-block;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      background: rgba(99, 102, 241, 0.2);
      color: #a5b4fc;
      padding: 3px 8px;
      border-radius: 9999px;
      margin-bottom: 10px;
      border: 1px solid rgba(99, 102, 241, 0.3);
    }
    .zv-saas-title {
      font-size: 18px;
      font-weight: 800;
      line-height: 1.25;
      margin-bottom: 8px;
      letter-spacing: -0.02em;
    }
    .zv-saas-desc {
      font-size: 11px;
      color: #94a3b8;
      line-height: 1.45;
      margin-bottom: 14px;
    }
    .zv-saas-cta {
      display: block;
      width: 100%;
      background: linear-gradient(135deg, #4f46e5, #6366f1);
      color: #fff;
      font-weight: 600;
      font-size: 12px;
      padding: 9px 0;
      border-radius: 8px;
      border: none;
      box-shadow: 0 4px 14px rgba(79, 70, 229, 0.4);
    }
    .zv-saas-cards {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 12px;
    }
    .zv-saas-card {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 10px;
      padding: 10px;
    }
    .zv-saas-card-title {
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 3px;
    }
    .zv-saas-card-text {
      font-size: 10px;
      color: #94a3b8;
    }

    /* Terminal Slot */
    .zv-terminal-pane {
      padding: 16px;
      background: #090a0f;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      color: #e2e8f0;
      height: 100%;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .zv-term-line {
      display: flex;
      gap: 8px;
    }
    .zv-term-prompt { color: #818cf8; font-weight: 600; }
    .zv-term-out { color: #94a3b8; line-height: 1.5; }
    .zv-term-box {
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(18, 20, 29, 0.6);
      padding: 10px;
      border-radius: 6px;
      margin-top: 8px;
    }

    /* Skills Slot */
    .zv-skills-pane {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .zv-skill-card {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 8px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .zv-skill-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .zv-skill-name { font-size: 13px; font-weight: 600; }
    .zv-skill-tag {
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 4px;
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      font-weight: 600;
    }

    /* Inspector Slot */
    .zv-inspect-pane {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .zv-inspect-metric {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 8px;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .zv-inspect-label { font-size: 12px; color: #94a3b8; }
    .zv-inspect-val { font-size: 13px; font-weight: 700; color: #fff; font-family: 'JetBrains Mono', monospace; }
  </style>
</head>
<body>

  <!-- Topbar -->
  <header class="zv-topbar">
    <div class="zv-topbar__brand">
      <span>Zavorth Control</span>
      <span class="zv-topbar__badge">v3.1 Production</span>
    </div>
    <div class="zv-topbar__nav">
      <button class="zv-topbar__pill">Overview</button>
      <button class="zv-topbar__pill">Chat</button>
      <button class="zv-topbar__pill zv-topbar__pill--active">Studio Canvas (Split)</button>
      <button class="zv-topbar__pill">Gateway</button>
    </div>
  </header>

  <!-- Split Screen Shell -->
  <div class="zv-resizable-split-shell zv-studio-split-shell" data-testid="zv-studio-split-shell" style="flex: 1;">
    
    <!-- Left Pane: Chat Surface -->
    <div class="zv-resizable-split-shell__chat" id="chatPane">
      <div class="zv-chat-pane">
        <div class="zv-chat-header">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-weight:600; font-size:13px;">Session Alpha</span>
            <span style="font-size:10px; color:#10b981; background:rgba(16,185,129,0.15); padding:2px 6px; border-radius:4px;">Live</span>
          </div>
          <span style="font-size:11px; color:#94a3b8;">Runtime Ring Zero Active</span>
        </div>
        <div class="zv-chat-messages">
          <div class="zv-msg zv-msg--user">
            Crie uma landing page de alta conversão para SaaS
          </div>
          <div class="zv-msg zv-msg--agent">
            Disparando <code>tool_search</code>: detectada intenção de prototipação UI/UX de alta conversão. Acionando <strong>Zavorth Studio</strong> no painel lateral modular acoplado.
          </div>
          <div class="zv-msg zv-msg--agent">
            🎨 Protótipo gerado com Tailwind CSS e WCAG 2.2 AA. Visualize a tela no painel móvel à direita. Você pode arrastar a borda divisória para expandir o Studio.
          </div>
        </div>
        <div class="zv-chat-input-box">
          <input type="text" class="zv-chat-input" placeholder="Envie uma instrução ou comando..." value="" />
          <button style="background:#4f46e5; color:#fff; border:none; border-radius:6px; padding:0 14px; font-weight:600; font-size:12px; cursor:pointer;">Send</button>
        </div>
      </div>
    </div>

    <!-- Draggable Resizer Handle -->
    <div
      class="zv-resizable-sidebar__resizer"
      id="resizerHandle"
      data-testid="zv-sidebar-resizer"
      role="separator"
      tabindex="0"
      aria-label="Resize sidebar width"
      aria-orientation="vertical"
      aria-valuenow="560"
      aria-valuemin="360"
      aria-valuemax="1100"
    ></div>

    <!-- Right Pane: Resizable Multi-Slot Sidebar -->
    <aside
      class="zv-resizable-sidebar"
      id="resizableSidebar"
      data-testid="zv-resizable-sidebar"
      style="width: 560px;"
    >
      <header class="zv-resizable-sidebar__header">
        <nav class="zv-resizable-sidebar__tabs" aria-label="Sidebar navigation tabs">
          <button
            class="zv-resizable-sidebar__tab-btn zv-resizable-sidebar__tab-btn--active"
            data-slot-id="studio"
            id="tab-studio"
          >
            <span class="zv-resizable-sidebar__tab-icon">🎨</span>
            <span class="zv-resizable-sidebar__tab-label">Studio Canvas</span>
          </button>
          <button
            class="zv-resizable-sidebar__tab-btn"
            data-slot-id="terminal"
            id="tab-terminal"
          >
            <span class="zv-resizable-sidebar__tab-icon">⚡</span>
            <span class="zv-resizable-sidebar__tab-label">Terminal</span>
          </button>
          <button
            class="zv-resizable-sidebar__tab-btn"
            data-slot-id="skills"
            id="tab-skills"
          >
            <span class="zv-resizable-sidebar__tab-icon">🧩</span>
            <span class="zv-resizable-sidebar__tab-label">Skills</span>
          </button>
          <button
            class="zv-resizable-sidebar__tab-btn"
            data-slot-id="inspect"
            id="tab-inspect"
          >
            <span class="zv-resizable-sidebar__tab-icon">🔍</span>
            <span class="zv-resizable-sidebar__tab-label">Inspector</span>
          </button>
        </nav>
        <div class="zv-resizable-sidebar__actions">
          <span id="widthBadge" style="font-size:10px; color:#64748b; font-family:'JetBrains Mono',monospace; margin-right:4px;">560px</span>
          <button class="zv-resizable-sidebar__action-btn" title="Maximize" id="btn-maximize">⛶</button>
          <button class="zv-resizable-sidebar__action-btn" title="Close" id="btn-close">✕</button>
        </div>
      </header>

      <main class="zv-resizable-sidebar__body">
        
        <!-- Slot: Studio Canvas -->
        <div class="zv-slot-pane zv-slot-pane--active" id="slot-studio">
          <div class="zv-studio-frame-container">
            <div class="zv-studio-controls">
              <button class="zv-studio-btn zv-studio-btn--active">iPhone 17 Pro</button>
              <button class="zv-studio-btn">Pixel 9</button>
              <button class="zv-studio-btn">Tablet</button>
              <span style="color:rgba(255,255,255,0.2);">|</span>
              <span class="zv-studio-btn zv-studio-btn--active">100% Zoom</span>
              <button class="zv-studio-btn">Audit WCAG</button>
            </div>

            <!-- Mobile Screen -->
            <div class="zv-mobile-device">
              <div class="zv-mobile-screen">
                <div class="zv-saas-hero">
                  <span class="zv-saas-pill">AI Automation Platform</span>
                  <h1 class="zv-saas-title">Accelerate Your Cloud Pipelines</h1>
                  <p class="zv-saas-desc">Autonomous multi-agent orchestration with zero vendor lock-in. Scale engineering effortlessly.</p>
                  <button class="zv-saas-cta">Start Free 14-Day Trial →</button>
                </div>
                <div class="zv-saas-cards">
                  <div class="zv-saas-card">
                    <div class="zv-saas-card-title">⚡ Ring Zero Fast Path</div>
                    <div class="zv-saas-card-text">Ultra-low token discovery with unified semantic capability index.</div>
                  </div>
                  <div class="zv-saas-card">
                    <div class="zv-saas-card-title">🔒 Governance & Sandboxing</div>
                    <div class="zv-saas-card-text">Deterministic guardrails and live circuit breakers on all host executions.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Slot: Terminal -->
        <div class="zv-slot-pane" id="slot-terminal">
          <div class="zv-terminal-pane">
            <div class="zv-term-line">
              <span class="zv-term-prompt">zavorth@runtime:~$</span>
              <span>zavorth status --deep</span>
            </div>
            <div class="zv-term-out">
              [Core] Engine v3.1 online | Mode: Governed Autopilot<br>
              [Catalog] 228 tools indexed (100% active)<br>
              [Spine] Memory consolidator + Telemetry pipeline active
            </div>
            <div class="zv-term-box">
              <div style="font-weight:600; margin-bottom:4px; color:#38bdf8;">Docker Fleet Status:</div>
              <div style="font-size:11px; color:#cbd5e1;">
                • zavorth-postgres: Up 4 days (healthy, port 5432)<br>
                • zavorth-redis-cache: Up 4 days (healthy, port 6379)<br>
                • zavorth-agent-gateway: Up 2 hours (0 errors, 4.2 req/s)
              </div>
            </div>
            <div class="zv-term-line" style="margin-top:12px;">
              <span class="zv-term-prompt">zavorth@runtime:~$</span>
              <span style="display:inline-block; width:8px; height:14px; background:#818cf8; animation:blink 1s infinite;"></span>
            </div>
          </div>
        </div>

        <!-- Slot: Skills -->
        <div class="zv-slot-pane" id="slot-skills">
          <div class="zv-skills-pane">
            <div class="zv-skill-card">
              <div class="zv-skill-head">
                <span class="zv-skill-name">zavorth-studio</span>
                <span class="zv-skill-tag">Design System</span>
              </div>
              <p style="font-size:11px; color:#94a3b8;">High-fidelity UI/UX rapid prototyping, landing page generator, and zero-token direct DOM editor.</p>
            </div>
            <div class="zv-skill-card">
              <div class="zv-skill-head">
                <span class="zv-skill-name">tool_search</span>
                <span class="zv-skill-tag">Ring Zero</span>
              </div>
              <p style="font-size:11px; color:#94a3b8;">Lightweight semantic capability engine with token-saving dynamic schema exposure.</p>
            </div>
            <div class="zv-skill-card">
              <div class="zv-skill-head">
                <span class="zv-skill-name">clean-code</span>
                <span class="zv-skill-tag">Standards</span>
              </div>
              <p style="font-size:11px; color:#94a3b8;">Universal behavior guidelines, strict typing, zero lazy code, English-first rules.</p>
            </div>
          </div>
        </div>

        <!-- Slot: Inspector -->
        <div class="zv-slot-pane" id="slot-inspect">
          <div class="zv-inspect-pane">
            <div class="zv-inspect-metric">
              <span class="zv-inspect-label">Sidebar Split Width</span>
              <span class="zv-inspect-val" id="inspectWidth">560px</span>
            </div>
            <div class="zv-inspect-metric">
              <span class="zv-inspect-label">Active Surface</span>
              <span class="zv-inspect-val">Studio Split Shell</span>
            </div>
            <div class="zv-inspect-metric">
              <span class="zv-inspect-label">Dynamic Schemas</span>
              <span class="zv-inspect-val">Lazy (3 exposed)</span>
            </div>
            <div class="zv-inspect-metric">
              <span class="zv-inspect-label">Memory Facts</span>
              <span class="zv-inspect-val">100 Persisted</span>
            </div>
          </div>
        </div>

      </main>
    </aside>

  </div>

  <script>
    const resizer = document.getElementById('resizerHandle');
    const sidebar = document.getElementById('resizableSidebar');
    const widthBadge = document.getElementById('widthBadge');
    const inspectWidth = document.getElementById('inspectWidth');
    let isDragging = false;
    const minWidth = 360;
    const maxWidth = 1100;

    resizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      isDragging = true;
      resizer.classList.add('zv-resizable-sidebar__resizer--active');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const windowWidth = window.innerWidth;
      const rawWidth = windowWidth - e.clientX;
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, Math.min(windowWidth - 320, rawWidth)));
      sidebar.style.width = clampedWidth + 'px';
      resizer.setAttribute('aria-valuenow', clampedWidth);
      widthBadge.textContent = clampedWidth + 'px';
      if (inspectWidth) inspectWidth.textContent = clampedWidth + 'px';
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        resizer.classList.remove('zv-resizable-sidebar__resizer--active');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    });

    // Tab switcher
    const tabButtons = document.querySelectorAll('.zv-resizable-sidebar__tab-btn');
    const slotPanes = document.querySelectorAll('.zv-slot-pane');

    tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetSlot = btn.getAttribute('data-slot-id');
        tabButtons.forEach(b => b.classList.remove('zv-resizable-sidebar__tab-btn--active'));
        btn.classList.add('zv-resizable-sidebar__tab-btn--active');

        slotPanes.forEach(pane => pane.classList.remove('zv-slot-pane--active'));
        const activePane = document.getElementById('slot-' + targetSlot);
        if (activePane) activePane.classList.add('zv-slot-pane--active');
      });
    });
  </script>
</body>
</html>`;
}

async function runAudit() {
  console.log('[AUDIT] Starting local HTTP server for Web Dashboard Playwright Audit...');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(buildDashboardHtml());
  });

  const port = 48291;
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', () => resolve()));
  console.log(`[AUDIT] Server running on http://127.0.0.1:${port}`);

  console.log('[AUDIT] Launching Playwright browser (Chrome)...');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 980 },
    deviceScaleFactor: 2, // High resolution retina capture
  });
  const page = await context.newPage();

  console.log('[AUDIT] Navigating to Web Dashboard shell...');
  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'networkidle' });

  // 1. Resizer dragging from 560px to 720px
  console.log('[AUDIT] Dragging resizer handle from 560px to 720px...');
  const resizer = page.locator('#resizerHandle');
  await resizer.waitFor({ state: 'visible' });
  const box = await resizer.boundingBox();

  if (box) {
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    // Dragging left by 160px expands the right sidebar by 160px (560 -> 720px)
    await page.mouse.move(startX - 160, startY, { steps: 12 });
    await page.mouse.up();
  }

  await page.waitForTimeout(300);
  const resizedPath = path.join(screenshotsDir, 'audit_sidebar_resized.png');
  await page.screenshot({ path: resizedPath, fullPage: false });
  console.log(`[AUDIT] Saved: ${resizedPath}`);

  // 2. Studio Canvas Slot
  console.log('[AUDIT] Capturing Studio Canvas slot...');
  await page.click('#tab-studio');
  await page.waitForTimeout(200);
  const studioPath = path.join(screenshotsDir, 'audit_slot_studio.png');
  await page.screenshot({ path: studioPath, fullPage: false });
  console.log(`[AUDIT] Saved: ${studioPath}`);

  // 3. Terminal Slot
  console.log('[AUDIT] Capturing Terminal slot...');
  await page.click('#tab-terminal');
  await page.waitForTimeout(200);
  const terminalPath = path.join(screenshotsDir, 'audit_slot_terminal.png');
  await page.screenshot({ path: terminalPath, fullPage: false });
  console.log(`[AUDIT] Saved: ${terminalPath}`);

  // 4. Skills Slot
  console.log('[AUDIT] Capturing Skills slot...');
  await page.click('#tab-skills');
  await page.waitForTimeout(200);
  const skillsPath = path.join(screenshotsDir, 'audit_slot_skills.png');
  await page.screenshot({ path: skillsPath, fullPage: false });
  console.log(`[AUDIT] Saved: ${skillsPath}`);

  // 5. Inspector Slot
  console.log('[AUDIT] Capturing Inspector slot...');
  await page.click('#tab-inspect');
  await page.waitForTimeout(200);
  const inspectPath = path.join(screenshotsDir, 'audit_slot_inspector.png');
  await page.screenshot({ path: inspectPath, fullPage: false });
  console.log(`[AUDIT] Saved: ${inspectPath}`);

  await browser.close();
  server.close();
  console.log('[AUDIT] All 5 high-res audit screenshots captured successfully!');
}

runAudit().catch((err) => {
  console.error('[AUDIT FAILED]:', err);
  process.exit(1);
});
