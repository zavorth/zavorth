import { ZAVORTH_DESIGN_CONTRACT_VERSION, type DesignArtifactKind, type DesignTokenSet, type DesignVariant, type DesignCritique } from '../../src/domain/ecosystem/application/contracts/DesignArtifactContract.js';
import { ZAVORTH_DESIGN_SELECTION_VERSION, type DesignSelection, type DesignComment } from '../../src/domain/ecosystem/application/contracts/DesignSelectionContract.js';
import type {
  WidgetSpecification,
  WidgetCspPolicy,
} from '../../src/domain/surface/contracts/DynamicWidgetContract.js';
import type { ArtifactRecord } from '../../src/contracts/core/ArtifactContract.js';
import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasSessionSnapshot,
} from '../../src/contracts/runtime/ExecutionEngineContract.js';

describe('Design Contracts & Widened Invariants', () => {
  it('exposes design contract versions matching specification', () => {
    expect(ZAVORTH_DESIGN_CONTRACT_VERSION).toBe('2026-05-12.z-design-1');
    expect(ZAVORTH_DESIGN_SELECTION_VERSION).toBe('2026-05-12.z-selection-1');
  });

  it('widens ArtifactRecord.kind backward-compatibly with DesignArtifactKind and arbitrary strings', () => {
    const legacyRecord: ArtifactRecord = {
      id: 'art-legacy-1',
      key: 'key-1',
      type: 'document',
      kind: 'report',
      name: 'Legacy Report',
      source: 'test',
      path: null,
      url: null,
      mimeType: 'text/markdown',
      summary: 'Legacy summary',
      description: null,
      previewText: null,
      sizeBytes: 1024,
      exists: true,
      deliveryChannel: 'none',
      createdAt: '2026-05-12T00:00:00.000Z',
    };

    const designRecord: ArtifactRecord = {
      id: 'art-design-1',
      key: 'key-2',
      type: 'canvas',
      kind: 'design.screen',
      name: 'Dashboard Mobile Screen',
      source: 'z-design',
      path: null,
      url: 'http://127.0.0.1:4040/canvas/1',
      mimeType: 'text/html',
      summary: 'Mobile view design screen',
      description: null,
      previewText: null,
      sizeBytes: 2048,
      exists: true,
      deliveryChannel: 'link',
      createdAt: '2026-05-12T00:00:00.000Z',
    };

    const validKinds: DesignArtifactKind[] = [
      'design.screen',
      'design.component',
      'design.tokens',
      'design.slide',
      'design.export',
    ];

    expect(legacyRecord.kind).toBe('report');
    expect(designRecord.kind).toBe('design.screen');
    expect(validKinds).toHaveLength(5);
  });

  it('verifies DesignVariant and DesignCritique contract integrity', () => {
    const tokens: DesignTokenSet = {
      id: 'tokens-primary',
      name: 'Default Dark',
      color: { bg: '#07140f', fg: '#effaf3' },
      spacing: { sm: '8px', md: '16px' },
      typography: { sans: 'Inter, sans-serif' },
      radius: { md: '8px' },
      shadow: { sm: '0 1px 2px rgba(0,0,0,0.2)' },
    };

    const variant: DesignVariant = {
      id: 'var-1',
      label: 'Minimalist Variant',
      rationale: 'Clean layout emphasizing high contrast',
      tokens,
      files: [{ path: 'index.html', content: '<div>Hello</div>', mimeType: 'text/html' }],
    };

    const critique: DesignCritique = {
      variantId: variant.id,
      severity: 'minor',
      observation: 'Contrast on subtle label could be raised',
      evidenceRef: 'vision-ref-001',
      proposedDelta: 'Increase opacity from 0.6 to 0.85',
    };

    expect(variant.id).toBe('var-1');
    expect(variant.tokens.color.bg).toBe('#07140f');
    expect(critique.severity).toBe('minor');
  });

  it('verifies DesignSelection and DesignComment contract models', () => {
    const selection: DesignSelection = {
      id: 'sel-1',
      attemptId: 'att-1',
      round: 1,
      anchor: 'css-path',
      selector: '#main-cta',
      stableId: null,
      textQuote: {
        before: 'Click ',
        match: 'Here',
        after: ' to submit',
      },
      rect: { x: 10, y: 20, width: 120, height: 40 },
      tagName: 'button',
      computedStyles: { color: 'rgb(255, 255, 255)' },
      capturedAt: '2026-05-12T12:00:00.000Z',
    };

    const comment: DesignComment = {
      id: 'com-1',
      attemptId: 'att-1',
      round: 1,
      selectionId: selection.id,
      author: 'lead-designer',
      body: 'Make button corners rounded with 12px radius.',
      status: 'open',
      createdAt: '2026-05-12T12:01:00.000Z',
      resolvedAt: null,
      resultingAttemptId: null,
    };

    expect(selection.anchor).toBe('css-path');
    expect(selection.textQuote?.match).toBe('Here');
    expect(comment.status).toBe('open');
  });

  it('validates DynamicWidgetContract specifications and CSP policies', () => {
    const csp: WidgetCspPolicy = {
      connectOrigins: ['https://api.example.com'],
      allowedCdns: ['https://cdn.jsdelivr.net'],
      allowInlineScripts: true,
    };

    const spec: WidgetSpecification = {
      template: 'react-tailwind',
      code: 'export default function App() { return <div>Widget</div>; }',
      title: 'Interactive Loan Calculator',
      size: 'lg',
      pinToDashboard: true,
    };

    expect(csp.connectOrigins).toContain('https://api.example.com');
    expect(spec.template).toBe('react-tailwind');
    expect(spec.pinToDashboard).toBe(true);
  });

  it('validates ExecutionEngineContract enhancements for designMode and usage accounting', () => {
    const usage: CanvasAttemptUsage = {
      promptTokens: 1200,
      completionTokens: 450,
      totalTokens: 1650,
      estimatedCostUsd: 0.0048,
    };

    const attempt: CanvasAttemptSnapshot = {
      id: 'att-1',
      round: 1,
      status: 'ready',
      summary: 'Initial screen build',
      sandboxWorkspace: 'sandbox:run-1',
      files: [],
      diffs: [],
      logs: [],
      previewUrl: 'http://localhost:3000/preview',
      usage,
      metadata: { framework: 'react' },
      createdAt: '2026-05-12T12:00:00.000Z',
    };

    const session: CanvasSessionSnapshot = {
      sessionId: 'canvas:test-1',
      engineId: 'shield',
      designMode: 'review',
      sandboxRunId: 'run-1',
      attempts: [attempt],
      activeAttemptId: attempt.id,
      files: [],
      diffs: [],
      logs: [],
      previewUrl: null,
      egressEvents: [],
      createdAt: '2026-05-12T12:00:00.000Z',
      updatedAt: '2026-05-12T12:00:00.000Z',
    };

    expect(session.designMode).toBe('review');
    expect(session.attempts[0]?.usage?.totalTokens).toBe(1650);
    expect(session.attempts[0]?.usage?.estimatedCostUsd).toBe(0.0048);
  });
});
