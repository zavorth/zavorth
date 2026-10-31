import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import JSZip from 'jszip';
import { createDefaultSubsystemRegistry } from '../../src/domain/governance/infrastructure/self-modification/createDefaultSubsystemRegistry.js';
import { ChannelTransportSubsystem } from '../../src/domain/channels/application/transport/ChannelTransportSubsystem.js';
import { DocumentSubsystem } from '../../src/domain/documents/application/DocumentSubsystem.js';
import { WikiSubsystem } from '../../src/domain/memory/application/WikiSubsystem.js';
import { DesktopIslandSubsystem } from '../../src/domain/surface/experience/DesktopIslandSubsystem.js';
import { UniversalChannelTransportService } from '../../src/domain/channels/application/transport/UniversalChannelTransportService.js';
import { SafeMarkdownChunkerService } from '../../src/domain/channels/application/transport/SafeMarkdownChunkerService.js';
import { DocumentGenerateTool } from '../../src/domain/ecosystem/tools/DocumentGenerateTool.js';
import { WikiTool } from '../../src/domain/ecosystem/tools/WikiTool.js';
import { LocalVisionInspectTool } from '../../src/domain/ecosystem/tools/LocalVisionInspectTool.js';
import { DesktopIslandControlTool } from '../../src/domain/ecosystem/tools/DesktopIslandControlTool.js';
import { GitMarkdownWikiService } from '../../src/domain/memory/application/GitMarkdownWikiService.js';
import { LocalNativeVisionService } from '../../src/domain/providers/application/services/LocalNativeVisionService.js';
import { DesktopIslandControlService } from '../../src/domain/surface/experience/DesktopIslandControlService.js';

describe('Unified Sovereign Harness E2E Live Integration Test', () => {
  let tempBaseDir: string;
  let wikiRepoDir: string;
  let artifactOutputDir: string;

  beforeAll(() => {
    tempBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-sovereign-'));
    wikiRepoDir = path.join(tempBaseDir, 'wiki-doctrine');
    artifactOutputDir = path.join(tempBaseDir, 'artifacts');

    fs.mkdirSync(wikiRepoDir, { recursive: true });
    fs.mkdirSync(artifactOutputDir, { recursive: true });

    // Initialize clean local git repository for the wiki doctrine test
    try {
      execSync('git init', { cwd: wikiRepoDir, stdio: 'ignore' });
      execSync('git config user.name "Zavorth E2E"', { cwd: wikiRepoDir, stdio: 'ignore' });
      execSync('git config user.email "sovereign@zavorth.internal"', { cwd: wikiRepoDir, stdio: 'ignore' });
    } catch {
      // If git CLI is not locally present in test runner, GitMarkdownWikiService falls back gracefully to disk persistence
    }
  });

  afterAll(() => {
    try {
      fs.rmSync(tempBaseDir, { recursive: true, force: true });
    } catch {
      // Best-effort temp dir teardown
    }
  });

  // =========================================================================
  // Phase 1: Subsystem Lifecycle & Self-Modification Registry
  // =========================================================================
  describe('Phase 1: Subsystem Registry Lifecycle', () => {
    it('initializes and verifies all four frentes as registered sovereign subsystems', () => {
      const registry = createDefaultSubsystemRegistry();
      const allSubsystems = registry.list();
      expect(allSubsystems.length).toBeGreaterThanOrEqual(10);

      // Verify all 4 frentes are present in registry
      const transportSubsystem = registry.get('channel-transport') as ChannelTransportSubsystem;
      const documentSubsystem = registry.get('document-plane') as DocumentSubsystem;
      const wikiSubsystem = registry.get('wiki-plane') as WikiSubsystem;
      const islandSubsystem = registry.get('desktop-island') as DesktopIslandSubsystem;

      expect(transportSubsystem).toBeDefined();
      expect(documentSubsystem).toBeDefined();
      expect(wikiSubsystem).toBeDefined();
      expect(islandSubsystem).toBeDefined();

      // Inspect descriptions and sensitivity
      expect(transportSubsystem.sensitivity).toBe('normal');
      expect(documentSubsystem.sensitivity).toBe('normal');
      expect(wikiSubsystem.sensitivity).toBe('normal');
      expect(islandSubsystem.sensitivity).toBe('normal');

      const transportDesc = transportSubsystem.describe();
      expect(transportDesc.summary).toContain('Channel message transport');
      expect(transportDesc.state.channels).toBeDefined();

      const docDesc = documentSubsystem.describe();
      expect(docDesc.summary).toContain('Universal Document Plane');
      expect(docDesc.state.supportedFormats).toContain('docx');
      expect(docDesc.state.supportedFormats).toContain('pdf');

      const wikiDesc = wikiSubsystem.describe();
      expect(wikiDesc.summary).toContain('Git-versioned Markdown');

      const islandDesc = islandSubsystem.describe();
      expect(islandDesc.summary).toContain('Desktop Dynamic Island');
      expect(islandDesc.state.mode).toBeDefined();
    });

    it('validates and applies live configuration patches across subsystems without hard restarts', async () => {
      const registry = createDefaultSubsystemRegistry();
      const transportSubsystem = registry.get('channel-transport') as ChannelTransportSubsystem;
      const islandSubsystem = registry.get('desktop-island') as DesktopIslandSubsystem;

      // 1. Channel transport patch via preset
      const validation = transportSubsystem.validate({ channel: 'telegram', preset: 'fast' });
      expect(validation.ok).toBe(true);
      transportSubsystem.apply({ channel: 'telegram', preset: 'fast' });

      const updatedDesc = transportSubsystem.describe();
      const tgLimits = updatedDesc.state.channels as Record<string, { minLiveEditIntervalMs: number }>;
      expect(tgLimits.telegram.minLiveEditIntervalMs).toBe(780);

      // 2. Desktop island patch
      const islandPatchValidation = islandSubsystem.validate({ mode: 'panel' });
      expect(islandPatchValidation.ok).toBe(true);
      await islandSubsystem.apply({ mode: 'panel' });
      expect(islandSubsystem.describe().state.mode).toBe('panel');
    });
  });

  // =========================================================================
  // Phase 2: Frente A - Universal Channel Transport & Adaptive AST Chunking
  // =========================================================================
  describe('Phase 2: Frente A - Universal Channel Transport & Chunking', () => {
    it('safely splits long markdown documents without breaking codeblocks or tables', () => {
      const chunker = SafeMarkdownChunkerService.getInstance();
      const longMarkdown = [
        '# Executive Security Assessment',
        '',
        'Below is the architecture plan:',
        '',
        '```typescript',
        '// Configuration block',
        'export interface AuditConfig {',
        '  sovereign: boolean;',
        '  level: number;',
        '  adapters: string[];',
        '}',
        '```',
        '',
        '| Metric | Value | Status |',
        '| --- | --- | --- |',
        '| Latency | 12ms | Nominal |',
        '| Coverage | 100% | Verified |',
        '',
        'End of preliminary summary.',
      ].join('\n');

      // Chunk with a small limit of 150 chars to force AST-safe partitioning
      const chunks = chunker.chunkMarkdown(longMarkdown, 150);
      expect(chunks.length).toBeGreaterThan(1);

      // Verify code block fences are never left dangling
      for (const chunk of chunks) {
        const openFences = (chunk.text.match(/```/g) || []).length;
        expect(openFences % 2).toBe(0);
      }
    });

    it('enforces live edit throttling affordance to prevent rate-limit bans across channels', () => {
      const transport = UniversalChannelTransportService.getInstance();

      // Check initial affordance for telegram
      const firstCheck = transport.checkLiveEditAffordance('telegram', 'msg_101');
      expect(firstCheck.allowed).toBe(true);

      // Record dispatch
      transport.recordLiveEditDispatch('telegram', 'msg_101');

      // Immediate subsequent check should be throttled
      const throttledCheck = transport.checkLiveEditAffordance('telegram', 'msg_101');
      expect(throttledCheck.allowed).toBe(false);
      expect(throttledCheck.retryAfterMs).toBeGreaterThan(0);

      // Prepare chunks for Discord (2000 char baseline)
      const longDoc = 'A'.repeat(5000);
      const discordChunks = transport.prepareOutboundChunks('discord', longDoc);
      expect(discordChunks.length).toBeGreaterThanOrEqual(3);
      for (const c of discordChunks) {
        expect(c.text.length).toBeLessThanOrEqual(2000);
      }
    });
  });

  // =========================================================================
  // Phase 3: Frente B - Universal Document Generation Plane
  // =========================================================================
  describe('Phase 3: Frente B - Universal Document Plane', () => {
    it('generates valid OpenXML DOCX, XLSX, PPTX, PDF, and CSV files via DocumentGenerateTool', async () => {
      const documentTool = new DocumentGenerateTool();
      const canonicalMarkdown = [
        '# Enterprise Sovereign Architecture Report',
        '',
        '## Executive Summary',
        'Zavorth provides unified sovereign agent runtime capabilities.',
        '',
        '| Module | Status | Security Level |',
        '| --- | --- | --- |',
        '| Channel Transport | Active | High |',
        '| Document Plane | Active | High |',
        '| Git Wiki Doctrine | Active | High |',
        '| Local Vision | Active | High |',
        '',
        '```typescript',
        'const sovereign = true;',
        '```',
      ].join('\n');

      // 1. DOCX Generation
      const docxResult = await documentTool.execute({
        title: 'Enterprise Sovereign Architecture Report',
        format: 'docx',
        content: canonicalMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'report.docx',
      });
      const parsedDocx = JSON.parse(docxResult);
      expect(parsedDocx.status).toBe('success');
      const docxPath = parsedDocx.file_path;
      expect(fs.existsSync(docxPath)).toBe(true);
      expect(fs.statSync(docxPath).size).toBeGreaterThan(100);

      // Verify DOCX internal OpenXML ZIP structure
      const docxZip = await JSZip.loadAsync(fs.readFileSync(docxPath));
      expect(docxZip.file('word/document.xml')).not.toBeNull();
      const docXml = await docxZip.file('word/document.xml')!.async('string');
      expect(docXml).toContain('Enterprise Sovereign Architecture Report');

      // 2. XLSX Generation
      const xlsxResult = await documentTool.execute({
        title: 'System Metrics',
        format: 'xlsx',
        content: canonicalMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'metrics.xlsx',
      });
      const parsedXlsx = JSON.parse(xlsxResult);
      expect(parsedXlsx.status).toBe('success');
      const xlsxPath = parsedXlsx.file_path;
      expect(fs.existsSync(xlsxPath)).toBe(true);

      const xlsxZip = await JSZip.loadAsync(fs.readFileSync(xlsxPath));
      expect(xlsxZip.file('xl/workbook.xml')).not.toBeNull();

      // 3. PPTX Generation
      const pptxResult = await documentTool.execute({
        title: 'Executive Presentation',
        format: 'pptx',
        content: canonicalMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'slides.pptx',
      });
      const parsedPptx = JSON.parse(pptxResult);
      expect(parsedPptx.status).toBe('success');
      const pptxPath = parsedPptx.file_path;
      expect(fs.existsSync(pptxPath)).toBe(true);

      // 4. PDF Generation
      const pdfResult = await documentTool.execute({
        title: 'Architecture Summary',
        format: 'pdf',
        content: canonicalMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'summary.pdf',
      });
      const parsedPdf = JSON.parse(pdfResult);
      expect(parsedPdf.status).toBe('success');
      const pdfPath = parsedPdf.file_path;
      expect(fs.existsSync(pdfPath)).toBe(true);

      const pdfHeader = fs.readFileSync(pdfPath, 'utf8').substring(0, 8);
      expect(pdfHeader).toContain('%PDF-');

      // 5. CSV Generation
      const csvResult = await documentTool.execute({
        title: 'Module Table',
        format: 'csv',
        content: canonicalMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'modules.csv',
      });
      const parsedCsv = JSON.parse(csvResult);
      expect(parsedCsv.status).toBe('success');
      const csvPath = parsedCsv.file_path;
      expect(fs.existsSync(csvPath)).toBe(true);
      const csvContent = fs.readFileSync(csvPath, 'utf8');
      expect(csvContent).toContain('Channel Transport');
    });
  });

  // =========================================================================
  // Phase 4: Frente C - Git-Versioned Markdown Wiki Doctrine Plane
  // =========================================================================
  describe('Phase 4: Frente C - Git-Versioned Markdown Wiki Doctrine', () => {
    it('stores, queries, tags, and tracks history of doctrine pages through WikiTool', async () => {
      const wikiTool = new WikiTool();

      // 1. Create initial doctrine page
      const createRes = await wikiTool.execute({
        action: 'create',
        title: 'Sovereign Security Guidelines',
        body: '# Sovereign Security Guidelines\n\n1. Always isolate memory.\n2. Never leak secrets.',
        tags: ['security', 'doctrine', 'sovereign'],
      });
      const parsedCreate = JSON.parse(createRes);
      expect(parsedCreate.ok).toBe(true);
      const pageId = parsedCreate.page.pageId;

      // 2. Read the page back
      const readRes = await wikiTool.execute({
        action: 'get',
        page_id: pageId,
      });
      const parsedRead = JSON.parse(readRes);
      expect(parsedRead.ok).toBe(true);
      expect(parsedRead.page.body).toContain('Always isolate memory');

      // 3. Search wiki by keyword and tag
      const searchRes = await wikiTool.execute({
        action: 'search',
        query: 'isolate',
      });
      const parsedSearch = JSON.parse(searchRes);
      expect(parsedSearch.ok).toBe(true);
      expect(parsedSearch.pages.length).toBeGreaterThan(0);

      // 4. Update page and verify history
      await wikiTool.execute({
        action: 'update',
        page_id: pageId,
        title: 'Sovereign Security Guidelines v2',
        body: '# Sovereign Security Guidelines v2\n\n1. Always isolate memory.\n2. Zero external vendor lock-in.',
        tags: ['security', 'v2'],
      });

      const historyRes = await wikiTool.execute({
        action: 'history',
        page_id: pageId,
      });
      const parsedHistory = JSON.parse(historyRes);
      expect(parsedHistory.ok).toBe(true);
      expect(Array.isArray(parsedHistory.commits)).toBe(true);
    });
  });

  // =========================================================================
  // Phase 5: Frente D - Local Native Vision & Desktop Island Control
  // =========================================================================
  describe('Phase 5: Frente D - Local Native Vision & Desktop Island Mode', () => {
    it('inspects images locally without cloud model requirements', async () => {
      const visionTool = new LocalVisionInspectTool();

      // Create a valid test image file
      const bmpBuffer = Buffer.from([
        0x42, 0x4D, 0x3A, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x36, 0x00, 0x00, 0x00,
        0x28, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00,
        0x18, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0xFF, 0xFF, 0xFF, 0x00,
      ]);

      const testImagePath = path.join(tempBaseDir, 'test_sample.bmp');
      fs.writeFileSync(testImagePath, bmpBuffer);

      const inspectResult = await visionTool.execute({
        action: 'inspect_file',
        file_path: testImagePath,
      });
      const parsedInspect = JSON.parse(inspectResult);
      expect(parsedInspect.ok).toBe(true);
      expect(parsedInspect.platform).toBeDefined();
      expect(parsedInspect.engine).toBeDefined();
      expect(parsedInspect.structuredNarrative).toBeDefined();

      // Active window perception
      const activeWinResult = await visionTool.execute({
        action: 'get_active_window',
      });
      const parsedWin = JSON.parse(activeWinResult);
      expect(parsedWin.ok).toBe(true);
      expect(parsedWin.activeWindow).toBeDefined();
    }, 30000);

    it('controls desktop island floating modes, hotkeys, and visibility states', async () => {
      const islandTool = new DesktopIslandControlTool();

      // 1. Get initial status
      const statusRes = await islandTool.execute({ action: 'get_state' });
      const parsedStatus = JSON.parse(statusRes);
      expect(parsedStatus.ok).toBe(true);
      expect(parsedStatus.state.mode).toBeDefined();

      // 2. Change mode to panel
      const setModeRes = await islandTool.execute({
        action: 'set_mode',
        mode: 'panel',
      });
      const parsedSetMode = JSON.parse(setModeRes);
      expect(parsedSetMode.ok).toBe(true);
      expect(parsedSetMode.state.mode).toBe('panel');

      // 3. Register hotkey
      const hotkeyRes = await islandTool.execute({
        action: 'set_hotkey',
        hotkey: 'CommandOrControl+Alt+Space',
      });
      const parsedHotkey = JSON.parse(hotkeyRes);
      expect(parsedHotkey.ok).toBe(true);
      expect(parsedHotkey.state.hotkey).toBe('CommandOrControl+Alt+Space');

      // 4. Toggle visibility
      const toggleRes = await islandTool.execute({ action: 'toggle' });
      const parsedToggle = JSON.parse(toggleRes);
      expect(parsedToggle.ok).toBe(true);
      expect(typeof parsedToggle.state.visible).toBe('boolean');
    });
  });

  // =========================================================================
  // Phase 6: Unified Multi-Frente Cross-Harness Golden Scenario
  // =========================================================================
  describe('Phase 6: Unified Cross-Frente Live Workflow', () => {
    it('executes an integrated sovereign agent workflow traversing all 4 frentes', async () => {
      // 1. Tools harness
      const wikiTool = new WikiTool();
      const documentTool = new DocumentGenerateTool();
      const islandTool = new DesktopIslandControlTool();
      const transportService = UniversalChannelTransportService.getInstance();

      // -----------------------------------------------------------------------
      // Step A: Agent documents system architecture in the Git Wiki Doctrine
      // -----------------------------------------------------------------------
      const doctrineMarkdown = [
        '# Autonomous System Audit & Readiness Ledger',
        '',
        '## Verification Matrix',
        'All subsystems have passed continuous integrity gates.',
        '',
        '| Plane | Responsibility | Status |',
        '| --- | --- | --- |',
        '| Transport | Safe chunking & throttling | Operational |',
        '| Documents | Universal multi-format generation | Operational |',
        '| Wiki | Git-versioned doctrine persistence | Operational |',
        '| Vision & Surface | Local OCR & Desktop Island | Operational |',
        '',
        '### Invariants',
        '- Zero cloud vision vendor lock-in',
        '- Zero data loss during document export',
        '- Full traceability across multi-channel responses',
      ].join('\n');

      const wikiRes = await wikiTool.execute({
        action: 'create',
        title: 'Autonomous System Audit & Readiness Ledger',
        body: doctrineMarkdown,
        tags: ['audit', 'sovereign', 'readiness', 'e2e'],
      });
      const parsedWiki = JSON.parse(wikiRes);
      expect(parsedWiki.ok).toBe(true);

      // -----------------------------------------------------------------------
      // Step B: Agent compiles executive DOCX and PDF from the Wiki Doctrine
      // -----------------------------------------------------------------------
      const docxRes = await documentTool.execute({
        title: 'Autonomous System Audit & Readiness Ledger',
        format: 'docx',
        content: doctrineMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'Audit_Readiness_Report.docx',
      });
      const parsedDocx = JSON.parse(docxRes);
      expect(parsedDocx.status).toBe('success');
      expect(fs.existsSync(parsedDocx.file_path)).toBe(true);

      const pdfRes = await documentTool.execute({
        title: 'Autonomous System Audit & Readiness Ledger',
        format: 'pdf',
        content: doctrineMarkdown,
        output_dir: artifactOutputDir,
        file_name: 'Audit_Readiness_Report.pdf',
      });
      const parsedPdf = JSON.parse(pdfRes);
      expect(parsedPdf.status).toBe('success');
      expect(fs.existsSync(parsedPdf.file_path)).toBe(true);

      // -----------------------------------------------------------------------
      // Step C: Agent notifies the Desktop Island with execution status
      // -----------------------------------------------------------------------
      const islandModeRes = await islandTool.execute({
        action: 'set_mode',
        mode: 'pinned',
      });
      expect(JSON.parse(islandModeRes).state.mode).toBe('pinned');

      // -----------------------------------------------------------------------
      // Step D: Agent prepares outbound channel response through Channel Transport
      // -----------------------------------------------------------------------
      const outboundAgentSummary = [
        '### Sovereign System Audit Complete',
        '',
        'The readiness assessment has been committed to the **Git Wiki Doctrine** and generated as **DOCX & PDF** executive packages.',
        '',
        '```yaml',
        'audit_id: SOV-2026-AUDIT',
        'status: SUCCESS',
        'files:',
        '  - Audit_Readiness_Report.docx',
        '  - Audit_Readiness_Report.pdf',
        '```',
      ].join('\n');

      const outboundChunks = transportService.prepareOutboundChunks('slack', outboundAgentSummary);
      expect(outboundChunks.length).toBeGreaterThanOrEqual(1);
      expect(outboundChunks[0].text).toContain('Sovereign System Audit Complete');
      expect(outboundChunks[0].text).toContain('Audit_Readiness_Report.docx');
    });
  });
});
