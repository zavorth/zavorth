import fs from 'node:fs';
import path from 'node:path';
import { WebCaptureService } from '../../src/domain/surface/design/WebCaptureService.js';
import { CanvasSessionService } from '../../src/domain/sessions/application/CanvasSessionService.js';
import { DesignDirectEditService } from '../../src/domain/surface/design/DesignDirectEditService.js';
import { DesignCritiqueService } from '../../src/domain/surface/design/DesignCritiqueService.js';
import { ChannelStudioBridgeService } from '../../src/domain/surface/design/ChannelStudioBridgeService.js';
import { CanvasPreviewServer } from '../../src/domain/surface/application/CanvasPreviewServer.js';
import { getRuntimeEngineApiState } from '../../src/domain/gateway/application/RuntimeEngineApiStateService.js';
import { isSurfaceAffordanceEnabled } from '../../src/contracts/surface/SurfaceAffordanceContract.js';

describe('Zavorth Studio — Unified Lifecycle End-to-End (E2E)', () => {
  const sessionId = 'session-e2e-unified-lifecycle';
  const artifactDir = 'C:\\Users\\ermys\\.gemini\\antigravity\\brain\\bfe3aae2-23c0-4693-a015-f734cdc240a4';

  let sessionService: CanvasSessionService;
  let directEditService: DesignDirectEditService;
  let critiqueService: DesignCritiqueService;
  let bridgeService: ChannelStudioBridgeService;
  let previewServer: CanvasPreviewServer;

  beforeAll(async () => {
    const apiState = getRuntimeEngineApiState();
    sessionService = apiState.canvasSessions;
    previewServer = apiState.canvasPreviewServer;
    directEditService = new DesignDirectEditService({
      sessionService,
      previewServer,
    });
    critiqueService = new DesignCritiqueService({
      sessionService,
    });
    bridgeService = new ChannelStudioBridgeService({
      sessionService,
      previewServer,
    });
  });

  afterAll(async () => {
    await previewServer.stop();
  });

  it('executes full 5-step unified lifecycle with zero tokens, anti-ssrf, auto-fix, and multi-surface projection', async () => {
    // -------------------------------------------------------------------------
    // PASSO 1: Captura Segura de Tokens de Marca (zavorth_web_capture)
    // -------------------------------------------------------------------------
    const webCaptureService = new WebCaptureService({
      dnsResolver: async () => ['93.184.216.34'], // example.com public IP
      driver: {
        capture: async (params) => ({
          finalUrl: params.url,
          title: 'Cyberpunk Soundscapes Inc',
          cssText: `
            :root {
              --primary: #00e88f;
              --background: #07140f;
              --surface: #0d231a;
              --text: #effaf3;
              --font-sans: Inter, system-ui, sans-serif;
              --radius-md: 8px;
              --spacing-md: 16px;
            }
          `,
          screenshotBuffer: Buffer.from('mock-brand-screenshot'),
        }),
      },
    });

    const captureResult = await webCaptureService.capture({
      url: 'https://cyberpunk-soundscapes.org/brand',
      captureScreenshot: true,
      viewport: { width: 1280, height: 800 },
    });

    expect(captureResult.tokens.color['primary']).toBe('#00e88f');
    expect(captureResult.tokens.color['background']).toBe('#07140f');
    expect(captureResult.extractedSummary).toContain('Cyberpunk Soundscapes Inc');
    expect(captureResult.extractedSummary.split(/\s+/).length).toBeLessThan(150); // < 120 tokens

    // -------------------------------------------------------------------------
    // PASSO 2: Renderização Inicial & Sessão com Tokens de Marca
    // -------------------------------------------------------------------------
    const initialHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <!-- missing title to test Passo 4 audit -->
</head>
<body style="background-color: ${captureResult.tokens.color['background']}; color: ${captureResult.tokens.color['text']}; font-family: ${captureResult.tokens.typography['font-sans'] || 'sans-serif'};">
  <main class="p-6">
    <h1 data-zv-id="zv-heading" class="text-2xl font-bold">Sonic Waves Frequency Mixer</h1>
    <p data-zv-id="zv-muted-copy" style="color: #9ca3af; background-color: #ffffff;">Low contrast sample text</p>
    
    <div data-zv-id="zv-card-1" style="margin-top: 17px; border-radius: 7px; background-color: ${captureResult.tokens.color['surface']}; padding: 12px;">
      <p class="text-sm">Frequency Modulation Stream</p>
      <button data-zv-id="zv-play-btn" class="text-xs py-0.5 px-1 bg-emerald-500 text-black">Play</button>
    </div>

    <img src="/wave.png">
  </main>
</body>
</html>`;

    const session = await sessionService.getOrCreate(sessionId);
    const round1Attempt = await sessionService.addAttempt({
      sessionId: session.sessionId,
      summary: 'Initial Scaffold from Brand Tokens',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
      diffs: [],
      logs: ['Initial scaffold created with captured brand tokens.'],
      status: 'ready',
    });

    expect(round1Attempt?.attempts.length).toBeGreaterThanOrEqual(1);
    const activeAttemptId = round1Attempt?.activeAttemptId!;
    expect(activeAttemptId).toBeDefined();

    // -------------------------------------------------------------------------
    // PASSO 3: Edição Direta a Zero Tokens (DesignDirectEditService)
    // -------------------------------------------------------------------------
    const sessionBeforeEdit = await sessionService.getOrCreate(sessionId);
    const roundBeforeEdit = sessionBeforeEdit.attempts[sessionBeforeEdit.attempts.length - 1]!.round;

    // 3.1 Text Edit Mutation
    const textEditResult = await directEditService.editText({
      sessionId,
      targetAnchor: 'zv-heading',
      newText: 'Cyberpunk Neural Synthesizer',
    });

    expect(textEditResult.round).toBe(roundBeforeEdit + 1);
    expect(textEditResult.usage.totalTokens).toBe(0);
    expect(textEditResult.usage.estimatedCostUsd).toBe(0.0);

    const sessionAfterText = await sessionService.getOrCreate(sessionId);
    const round2Html = sessionAfterText.attempts.find((a) => a.id === textEditResult.newAttemptId)?.files[0]?.content;
    expect(round2Html).toContain('Cyberpunk Neural Synthesizer');

    // 3.2 Geometry & Style Mutation
    const geometryResult = await directEditService.applyGeometry({
      sessionId,
      targetAnchor: 'zv-card-1',
      delta: { padding: '24px' },
      commit: true,
      summary: 'Adjusted card padding to 24px',
    });

    expect(geometryResult.committedAttemptId).toBeDefined();
    expect(geometryResult.round).toBe(textEditResult.round + 1);
    expect(geometryResult.usage.totalTokens).toBe(0);

    const sessionAfterGeometry = await sessionService.getOrCreate(sessionId);
    const round3Html = sessionAfterGeometry.attempts[sessionAfterGeometry.attempts.length - 1]?.files[0]?.content;
    expect(round3Html).toContain('padding: 24px');

    // -------------------------------------------------------------------------
    // PASSO 4: Auditoria Heurística & Auto-Fix Determinístico (zavorth_design_critique)
    // -------------------------------------------------------------------------
    const critiqueResult = await critiqueService.critique({
      sessionId,
      autoFix: true,
      chassis: 'iphone-17-pro',
      captureScreenshot: false, // In-memory fast evaluation
    });

    expect(critiqueResult.autoFixApplied).toBe(true);
    expect(critiqueResult.autoFixAttemptId).toBeDefined();
    expect(critiqueResult.round).toBe(geometryResult.round! + 1);
    expect(critiqueResult.usage.totalTokens).toBe(0);
    expect(critiqueResult.usage.estimatedCostUsd).toBe(0.0);

    // Verify auto-fixes applied to the session HTML
    const sessionAfterFix = await sessionService.getOrCreate(sessionId);
    const round4Html = sessionAfterFix.attempts.find((a) => a.id === critiqueResult.autoFixAttemptId)?.files[0]?.content;
    expect(round4Html).toBeDefined();

    // 1. Missing title fixed
    expect(round4Html).toContain('<title>Zavorth Studio Prototype</title>');
    // 2. Img alt added
    expect(round4Html).toContain('alt=""');
    // 3. Touch target enlarged to minimum 44px
    expect(round4Html).toContain('min-h-[44px] min-w-[44px]');
    // 4. Low contrast color fixed
    expect(round4Html).toContain('#111827');

    // -------------------------------------------------------------------------
    // PASSO 5: Projeção Multicanal Declarativa (ChannelStudioBridgeService)
    // -------------------------------------------------------------------------
    // 5.1 Superfície Rica (Telegram Bot com botões interativos e chassis 2026)
    const richDispatch = await bridgeService.dispatchStudioPreview({
      sessionId,
      channel: 'telegram',
      device: 'iphone-17-pro',
      ttlMinutes: 60,
      requestedBy: 'e2e-test',
    });

    expect(richDispatch.surfaceProfile.channel).toBe('telegram');
    expect(isSurfaceAffordanceEnabled(richDispatch.surfaceProfile, 'inline_buttons')).toBe(true);
    expect(isSurfaceAffordanceEnabled(richDispatch.surfaceProfile, 'attachment')).toBe(true);
    expect(richDispatch.shareLink.shareableUrl).toContain('http://127.0.0.1:');
    expect(richDispatch.renderedResponse.actions.length).toBeGreaterThan(0);
    // Flatten button labels
    const buttonLabels = richDispatch.renderedResponse.actions.flatMap((r) => r.actions.map((a) => a.label));
    expect(buttonLabels).toContain('Open Interactive Studio');
    expect(buttonLabels).toContain('Next Variant');
    expect(buttonLabels).toContain('Toggle Theme');

    // 5.2 Superfície Textual (WhatsApp / CLI com menu numérico de fallback e link efêmero)
    const textDispatch = await bridgeService.dispatchStudioPreview({
      sessionId,
      channel: 'whatsapp',
      device: 'desktop',
      ttlMinutes: 30,
      requestedBy: 'e2e-test',
    });

    expect(textDispatch.surfaceProfile.channel).toBe('whatsapp');
    expect(isSurfaceAffordanceEnabled(textDispatch.surfaceProfile, 'inline_buttons')).toBe(false);
    expect(textDispatch.renderedResponse.format).toBe('plain');
    expect(textDispatch.renderedResponse.text).toContain(textDispatch.shareLink.shareableUrl);
    expect(textDispatch.renderedResponse.text).toContain('Open Interactive Studio');
    expect(textDispatch.renderedResponse.text).toContain('Next Variant');
    expect(textDispatch.renderedResponse.text).toContain('Toggle Theme');

    // -------------------------------------------------------------------------
    // PASSO 6: Renderização e Captura Visual com Playwright (Chromium/Edge/Chrome)
    // -------------------------------------------------------------------------
    let chromium: any;
    try {
      chromium = require('playwright-core').chromium;
    } catch {
      try {
        chromium = require('playwright').chromium;
      } catch {
        chromium = null;
      }
    }
    let browser;
    try {
      browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      });
    } catch {
      try {
        browser = await chromium.launch({
          channel: 'chrome',
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });
      } catch {
        browser = await chromium.launch({
          channel: 'msedge',
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });
      }
    }

    expect(browser).toBeDefined();

    try {
      // 6.1 Viewport Mobile iPhone 17 Pro (402 x 874)
      const pageMobile = await browser.newPage({
        viewport: { width: 402, height: 874 },
      });
      await pageMobile.setContent(round4Html!, { waitUntil: 'domcontentloaded' });
      const mobileScreenshotPath = path.join(artifactDir, 'e2e_studio_unified_cycle_iphone17pro.png');
      await pageMobile.screenshot({ path: mobileScreenshotPath, fullPage: true });

      expect(fs.existsSync(mobileScreenshotPath)).toBe(true);
      const mobileStat = fs.statSync(mobileScreenshotPath);
      expect(mobileStat.size).toBeGreaterThan(1000); // Valid PNG file

      // 6.2 Viewport Desktop (1440 x 900)
      const pageDesktop = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      await pageDesktop.setContent(round4Html!, { waitUntil: 'domcontentloaded' });
      const desktopScreenshotPath = path.join(artifactDir, 'e2e_studio_unified_cycle_desktop.png');
      await pageDesktop.screenshot({ path: desktopScreenshotPath, fullPage: true });

      expect(fs.existsSync(desktopScreenshotPath)).toBe(true);
      const desktopStat = fs.statSync(desktopScreenshotPath);
      expect(desktopStat.size).toBeGreaterThan(1000); // Valid PNG file
    } finally {
      await browser.close();
    }
  }, 120000);
});
