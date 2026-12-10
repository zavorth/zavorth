import { setWorkspaceGatewayPortForTests } from '../../../apps/zavorth-desktop/src/core/gateway/IWorkspaceGatewayPort';
import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioArtboardLayout,
  $studioA11yScore,
  $studioScale,
  $studioPins,
  $studioLogs,
  $studioSpatialNodes,
  $studioTokens,
  openFileInStudio,
  closeStudioTab,
  selectStudioTab,
  updateStudioContent,
  saveStudioTab,
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  addStudioPin,
  resolveStudioPin,
  deleteStudioPin,
  addStudioLog,
  clearStudioLogs,
  updateSpatialNodePosition,
  createNewStudioFile,
  exportStudioDesign,
  setStudioScale,
  setStudioViewport,
  setStudioArtboardLayout,
  resolveFileType,
} from '../../../apps/zavorth-desktop/src/core/studio/StudioStore';
import {
  setWorkspaceGatewayPortForTests,
  type IWorkspaceGatewayPort,
} from '../../../apps/zavorth-desktop/src/core/gateway/IWorkspaceGatewayPort';

describe('Desktop Zavorth Studio - Full Parity & Universal Multi-File Engine (Etapa 2)', () => {
  beforeEach(() => {
    setWorkspaceGatewayPortForTests({
      writeWorkspaceFile: jest.fn(async () => ({ ok: true })),
    } as unknown as IWorkspaceGatewayPort);
    $studioSpatialNodes.set([
      {
        id: 'node-test',
        title: 'Test Node',
        kind: 'service',
        status: 'active',
        x: 0,
        y: 0,
        description: 'Fixture node for the spatial plane.',
      },
    ]);
    $studioOpenTabs.set([
      {
        id: 'test-tab-1',
        path: 'index.html',
        name: 'index.html',
        language: 'html',
        content: '<h1>Original Title</h1>\n<p>Original body text.</p>',
        originalContent: '<h1>Original Title</h1>\n<p>Original body text.</p>',
        isDirty: false,
        revision: 1,
        fileType: 'html',
      },
    ]);
    $studioActiveTabId.set('test-tab-1');
    $studioViewMode.set('canvas');
    $studioA11yScore.set(92);
  });

  afterEach(() => {
    setWorkspaceGatewayPortForTests(null);
  });

  describe('Universal Multi-File Type Resolution', () => {
    it('accurately resolves file types across all supported formats', () => {
      expect(resolveFileType('index.html')).toBe('html');
      expect(resolveFileType('spec.pdf')).toBe('pdf');
      expect(resolveFileType('README.md')).toBe('markdown');
      expect(resolveFileType('config.json')).toBe('json');
      expect(resolveFileType('vector.svg')).toBe('svg');
      expect(resolveFileType('banner.png')).toBe('media');
      expect(resolveFileType('clip.mp4')).toBe('media');
      expect(resolveFileType('audio.wav')).toBe('media');
      expect(resolveFileType('firmware.bin')).toBe('binary');
      expect(resolveFileType('kernel.wasm')).toBe('binary');
      expect(resolveFileType('agent.ts')).toBe('code');
      expect(resolveFileType('script.py')).toBe('code');
    });

    it('automatically routes the active view mode when opening diverse file types', () => {
      openFileInStudio('notes.md', '# Meeting Notes\n', 'markdown');
      expect($studioViewMode.get()).toBe('document');

      openFileInStudio('document.pdf', '', 'pdf');
      expect($studioViewMode.get()).toBe('pdf');

      openFileInStudio('data.json', '{"status":"ok"}', 'json');
      expect($studioViewMode.get()).toBe('json');

      openFileInStudio('image.png', '', 'media');
      expect($studioViewMode.get()).toBe('media');

      openFileInStudio('dump.bin', '', 'binary');
      expect($studioViewMode.get()).toBe('binary');

      openFileInStudio('service.rs', 'fn main() {}', 'rust');
      expect($studioViewMode.get()).toBe('code');
    });
  });

  describe('Zero-Token WYSIWYG Direct Editing', () => {
    it('applies surgical text replacements without altering untouched buffer sections', () => {
      applyDirectEdit('test-tab-1', 'Original Title', 'Autonomous Workspace');

      const activeTab = $studioOpenTabs.get().find((t) => t.id === 'test-tab-1');
      expect(activeTab?.content).toBe('<h1>Autonomous Workspace</h1>\n<p>Original body text.</p>');
      expect(activeTab?.isDirty).toBe(true);
    });

    it('records zero-token direct edit events in the execution logs', () => {
      clearStudioLogs();
      applyDirectEdit('test-tab-1', 'Original Title', 'Zavorth Node');

      const logs = $studioLogs.get();
      const directEditLog = logs.find((l) => l.source === 'wysiwyg');
      expect(directEditLog).toBeDefined();
      expect(directEditLog?.message).toContain('0 tokens');
    });
  });

  describe('WCAG 2.2 AA Audit & Deterministic Auto-Fix', () => {
    it('elevates accessibility score to 100% and injects missing accessibility tags', () => {
      updateStudioContent('test-tab-1', '<button class="btn">Click</button>');

      autoFixA11yAudit();

      expect($studioA11yScore.get()).toBe(100);

      const activeTab = $studioOpenTabs.get().find((t) => t.id === 'test-tab-1');
      expect(activeTab?.content).toContain('aria-label="Action button"');
    });

    it('logs compliance verification with 0 token consumption', () => {
      clearStudioLogs();
      autoFixA11yAudit();

      const logs = $studioLogs.get();
      const governanceLog = logs.find((l) => l.source === 'governance');
      expect(governanceLog).toBeDefined();
      expect(governanceLog?.message).toContain('100/100 · 0 tokens');
    });
  });

  describe('Spatial Design Annotations (Design Pins)', () => {
    it('places design pins with normalized percentage coordinates', () => {
      const initialPinCount = $studioPins.get().length;

      addStudioPin(35.5, 62.4, 'Increase contrast on secondary label', '.label-muted');

      const updatedPins = $studioPins.get();
      expect(updatedPins.length).toBe(initialPinCount + 1);

      const placedPin = updatedPins[updatedPins.length - 1];
      expect(placedPin.xPercent).toBe(35.5);
      expect(placedPin.yPercent).toBe(62.4);
      expect(placedPin.comment).toBe('Increase contrast on secondary label');
      expect(placedPin.status).toBe('open');
      expect(placedPin.selector).toBe('.label-muted');
    });

    it('toggles pin resolution status between open and resolved', () => {
      addStudioPin(50, 50, 'Check margin');
      const pinId = $studioPins.get()[$studioPins.get().length - 1].id;

      resolveStudioPin(pinId);
      expect($studioPins.get().find((p) => p.id === pinId)?.status).toBe('resolved');

      resolveStudioPin(pinId);
      expect($studioPins.get().find((p) => p.id === pinId)?.status).toBe('open');
    });

    it('removes pins atomically', () => {
      addStudioPin(20, 20, 'To be deleted');
      const pinId = $studioPins.get()[$studioPins.get().length - 1].id;

      deleteStudioPin(pinId);
      expect($studioPins.get().some((p) => p.id === pinId)).toBe(false);
    });
  });

  describe('Live Execution Logs Stream', () => {
    it('records and filters execution logs by severity level', () => {
      clearStudioLogs();

      addStudioLog('info', 'System healthy', 'runtime');
      addStudioLog('warn', 'Deprecation notice', 'bridge');
      addStudioLog('error', 'Connection dropped', 'network');
      addStudioLog('debug', 'Mesh heartbeat', 'swarm');

      const allLogs = $studioLogs.get();
      expect(allLogs.length).toBe(4);

      const errorLogs = allLogs.filter((l) => l.level === 'error');
      expect(errorLogs.length).toBe(1);
      expect(errorLogs[0].message).toBe('Connection dropped');
    });

    it('clears logs completely when requested', () => {
      addStudioLog('info', 'Test log');
      expect($studioLogs.get().length).toBeGreaterThan(0);

      clearStudioLogs();
      expect($studioLogs.get().length).toBe(0);
    });
  });

  describe('Spatial Node Topology Persistence', () => {
    it('updates node coordinates on the 2D spatial plane', () => {
      $studioSpatialNodes.set([
        { id: 'node-1', title: 'Gateway Node', kind: 'gate', status: 'active', x: 0, y: 0 },
      ]);

      const nodes = $studioSpatialNodes.get();
      expect(nodes.length).toBeGreaterThan(0);

      const targetNode = nodes[0];
      updateSpatialNodePosition(targetNode.id, 145, 290);

      const updated = $studioSpatialNodes.get().find((n) => n.id === targetNode.id);
      expect(updated?.x).toBe(145);
      expect(updated?.y).toBe(290);
    });
  });

  describe('Multi-Device Viewports and Artboards', () => {
    it('switches viewport models and layouts without losing active state', () => {
      setStudioViewport('galaxy-s26-ultra');
      expect($studioViewport.get()).toBe('galaxy-s26-ultra');

      setStudioViewport('iphone-17-pro');
      expect($studioViewport.get()).toBe('iphone-17-pro');

      setStudioArtboardLayout('3-up');
      expect($studioArtboardLayout.get()).toBe('3-up');

      setStudioArtboardLayout('grid');
      expect($studioArtboardLayout.get()).toBe('grid');
    });

    it('clamps canvas scale within safe 50% to 150% boundaries', () => {
      setStudioScale(200);
      expect($studioScale.get()).toBe(150);

      setStudioScale(10);
      expect($studioScale.get()).toBe(50);

      setStudioScale(120);
      expect($studioScale.get()).toBe(120);
    });
  });

  describe('Atomic Rollback & Buffer Persistence', () => {
    it('rolls back modified buffer to original baseline state', () => {
      updateStudioContent('test-tab-1', '<h1>Mutated Code</h1>');
      const mutated = $studioOpenTabs.get().find((t) => t.id === 'test-tab-1');
      expect(mutated?.isDirty).toBe(true);

      rollbackStudioTab('test-tab-1');

      const rolledBack = $studioOpenTabs.get().find((t) => t.id === 'test-tab-1');
      expect(rolledBack?.content).toBe(rolledBack?.originalContent);
      expect(rolledBack?.isDirty).toBe(false);
    });

    it('saves tab and increments revision number', async () => {
      updateStudioContent('test-tab-1', '<h1>Saved Changes</h1>');
      await saveStudioTab('test-tab-1');

        const saved = $studioOpenTabs.get().find((t) => t.id === 'test-tab-1');
        expect(saved?.originalContent).toBe('<h1>Saved Changes</h1>');
        expect(saved?.isDirty).toBe(false);
        expect(saved?.revision).toBe(2);
      } finally {
        setWorkspaceGatewayPortForTests(null);
      }
    });
  });
});
