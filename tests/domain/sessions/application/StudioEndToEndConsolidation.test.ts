import fs from 'node:fs';
import path from 'node:path';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import { DesignCritiqueService } from '../../../../src/domain/surface/design/DesignCritiqueService.js';
import { DesignDirectEditService } from '../../../../src/domain/surface/design/DesignDirectEditService.js';
import { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import { getRuntimeEngineApiState } from '../../../../src/domain/gateway/application/RuntimeEngineApiStateService.js';
import { CanonicalSkillLoader } from '../../../../src/domain/ecosystem/skills/CanonicalSkillLoader.js';
import { inferUniversalAgentRequestedTools } from '../../../../src/domain/execution/infrastructure/agent/UniversalAgentRequestHeuristics.js';
import { ToolGroupCatalog } from '../../../../src/shared/runtime/agent/tools/ToolGroupCatalog.js';

describe('Zavorth Studio â€” Consolidation & Zero-Token Engine Tests', () => {
  let sessionService: CanvasSessionService;
  let critiqueService: DesignCritiqueService;
  let directEditService: DesignDirectEditService;
  let previewServer: CanvasPreviewServer;

  beforeAll(async () => {
    const apiState = getRuntimeEngineApiState();
    sessionService = apiState.canvasSessions;
    previewServer = apiState.canvasPreviewServer;
    critiqueService = new DesignCritiqueService({ sessionService });
    directEditService = new DesignDirectEditService({ sessionService, previewServer });
  });

  afterAll(async () => {
    await previewServer.stop();
  });

  describe('Skill & Dynamic Capability Catalog Integration', () => {
    it('zavorth-studio skill definition exists and is valid English markdown', () => {
      const skillPath = path.resolve(__dirname, '../../../../src/domain/ecosystem/skills/zavorth-studio/SKILL.md');
      expect(fs.existsSync(skillPath)).toBe(true);
      const content = fs.readFileSync(skillPath, 'utf8');
      expect(content).toContain('name: zavorth-studio');
      expect(content).toContain('zavorth_design_generate');
      expect(content).toContain('zavorth_design_direct_edit');
      expect(content).toContain('zavorth_design_critique');
      expect(content).toContain('Zero-Token');
    });

    it('infers design toolset dynamically when zavorth-studio capability is present without literal tool name', () => {
      const tools = inferUniversalAgentRequestedTools({
        text: 'I want to build a modern responsive landing page for soundscapes',
        capabilityIds: ['zavorth-studio'],
      });

      expect(tools).toContain('zavorth_design_generate');
      expect(tools).toContain('zavorth_design_tweak');
      expect(tools).toContain('zavorth_design_direct_edit');
      expect(tools).toContain('zavorth_design_critique');
    });

    it('ToolGroupCatalog contains enriched zavorth_design_generate descriptor', () => {
      const catalog = new ToolGroupCatalog();
      const entry = catalog.get('zavorth_design_generate');
      expect(entry).not.toBeNull();
      expect(entry?.description).toContain('responsive UI prototypes');
      expect(entry?.policyTags).toContain('capability:studio-design');
    });
  });

  describe('Real Backend Services & Zero-Token Mutations', () => {
    const testSessionId = 'test-studio-consolidation-session';

    it('creates or retrieves canvas session and updates design mode', async () => {
      const session = await sessionService.getOrCreate(testSessionId);
      expect(session).toBeDefined();
      expect(session.sessionId).toBe(testSessionId);

      const updated = await sessionService.setDesignMode(testSessionId, 'review');
      expect(updated?.designMode).toBe('review');
    });

    it('performs zero-token ($0.00) direct text edit on DOM node', async () => {
      const initialHtml = `<!doctype html><html><body><h1 data-zv-id="hero-heading">Welcome Old Title</h1><p>Description</p></body></html>`;
      await sessionService.addAttempt({
        sessionId: testSessionId,
        files: [{ path: 'index.html', mimeType: 'text/html', content: initialHtml }],
        summary: 'Initial attempt for text edit test',
      });

      const editResult = await directEditService.editText({
        sessionId: testSessionId,
        elementId: 'hero-heading',
        newText: 'Welcome Cyberpunk Audio Studio',
      });

      expect(editResult.modifiedFile).toBe('index.html');
      expect(editResult.textEdit.newText).toBe('Welcome Cyberpunk Audio Studio');
      expect(editResult.usage.totalTokens).toBe(0);
      expect(editResult.usage.estimatedCostUsd).toBe(0);

      // Verify the active session file now has the updated text
      const currentSession = await sessionService.getOrCreate(testSessionId);
      const activeHtml = currentSession.files.find((f) => f.path === 'index.html')?.content;
      expect(activeHtml).toContain('Welcome Cyberpunk Audio Studio');
    });

    it('applies deterministic WCAG accessibility auto-fixes with zero tokens', async () => {
      const faultyHtml = `<!doctype html><html><head></head><body><img src="logo.png"><button class="text-xs">Click</button></body></html>`;
      await sessionService.addAttempt({
        sessionId: testSessionId,
        files: [{ path: 'index.html', mimeType: 'text/html', content: faultyHtml }],
        summary: 'Attempt with accessibility defects',
      });

      const critiqueResult = await critiqueService.critique({
        sessionId: testSessionId,
        autoFix: true,
        captureScreenshot: false,
      });

      expect(critiqueResult.autoFixApplied).toBe(true);
      expect(critiqueResult.usage.totalTokens).toBe(0);
      expect(critiqueResult.usage.estimatedCostUsd).toBe(0);

      // Verify repaired markup has <title>, alt attribute, and min touch target
      const currentSession = await sessionService.getOrCreate(testSessionId);
      const repairedHtml = currentSession.files.find((f) => f.path === 'index.html')?.content;
      expect(repairedHtml).toContain('<title>');
      expect(repairedHtml).toContain('alt=""');
      expect(repairedHtml).toContain('min-h-[44px]');
    });
  });
});
