import { DesignCritiqueTool } from '../../../../src/domain/ecosystem/tools/DesignCritiqueTool.js';
import type { DesignCritiqueService } from '../../../../src/domain/surface/design/DesignCritiqueService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignCritiqueTool (zavorth_design_critique)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new DesignCritiqueTool({
      service: asPartial<DesignCritiqueService>({}),
    });

    expect(tool.name).toBe('zavorth_design_critique');
    expect(tool.description).toContain('WCAG 2.2 accessibility');
    expect(tool.parameters.properties.action).toBeDefined();
    expect(tool.parameters.required).toContain('action');
    expect(tool.parameters.required).toContain('session_id');
  });

  it('executes "audit" action and outputs accessibility score report', async () => {
    const critiqueMock = jest.fn().mockResolvedValue({
      sessionId: 'session-critique-tool',
      attemptId: 'att_1',
      variantId: 'att_1',
      round: 1,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
      summary: 'Audit completed',
      critiques: [
        {
          variantId: 'att_1',
          severity: 'major',
          observation: 'Insufficient contrast ratio of 2.1:1 on "p.text-gray-400".',
          proposedDelta: 'Update color to #4b5563',
          evidenceRef: 'ev_1',
        },
      ],
      a11yAudit: {
        score: 75,
        passed: false,
        contrastIssues: [
          {
            elementSelector: 'p.text-gray-400',
            textColor: '#9ca3af',
            backgroundColor: '#ffffff',
            contrastRatio: 2.1,
            requiredRatio: 4.5,
            passesAA: false,
            passesAAA: false,
            suggestedColor: '#4b5563',
          },
        ],
        tapTargetIssues: [],
        semanticIssues: [],
        focusIssues: [],
        colorBlindWarnings: [],
      },
      visionArtifactRef: null,
      promptInjectionDetected: false,
      autoFixApplied: false,
      autoFixAttemptId: null,
    });

    const tool = new DesignCritiqueTool({
      service: asPartial<DesignCritiqueService>({ critique: critiqueMock }),
    });

    const response = await tool.execute({
      action: 'audit',
      session_id: 'session-critique-tool',
    });

    expect(critiqueMock).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-critique-tool',
      captureScreenshot: false,
      autoFix: false,
    }));

    expect(response).toContain('Accessibility & Visual Critique Report');
    expect(response).toContain('75/100 (NEEDS WORK)');
    expect(response).toContain('Contrast Violations (1)');
    expect(response).toContain('$0.00 USD (0 tokens consumed)');
  });

  it('executes "critique_visual" action and includes vision control plane evidence', async () => {
    const critiqueMock = jest.fn().mockResolvedValue({
      sessionId: 'session-critique-tool',
      attemptId: 'att_2',
      variantId: 'att_2',
      round: 1,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
      summary: 'Visual critique completed',
      critiques: [],
      a11yAudit: {
        score: 95,
        passed: true,
        contrastIssues: [],
        tapTargetIssues: [],
        semanticIssues: [],
        focusIssues: [],
        colorBlindWarnings: [],
      },
      visionArtifactRef: {
        id: 'vision-art-123',
        kind: 'screen',
        displayName: 'canvas-att_2-desktop.png',
      },
      promptInjectionDetected: false,
      autoFixApplied: false,
      autoFixAttemptId: null,
    });

    const tool = new DesignCritiqueTool({
      service: asPartial<DesignCritiqueService>({ critique: critiqueMock }),
    });

    const response = await tool.execute({
      action: 'critique_visual',
      session_id: 'session-critique-tool',
    });

    expect(critiqueMock).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-critique-tool',
      captureScreenshot: true,
      autoFix: false,
    }));

    expect(response).toContain('canvas-att_2-desktop.png');
    expect(response).toContain('95/100 (PASSED)');
  });

  it('executes "auto_fix" action and reports committed round at zero tokens', async () => {
    const critiqueMock = jest.fn().mockResolvedValue({
      sessionId: 'session-critique-tool',
      attemptId: 'att_3',
      variantId: 'att_3',
      round: 2,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
      summary: 'Auto-fix completed',
      critiques: [],
      a11yAudit: {
        score: 85,
        passed: true,
        contrastIssues: [],
        tapTargetIssues: [],
        semanticIssues: [],
        focusIssues: [],
        colorBlindWarnings: [],
      },
      visionArtifactRef: null,
      promptInjectionDetected: false,
      autoFixApplied: true,
      autoFixAttemptId: 'att_fixed_4',
    });

    const tool = new DesignCritiqueTool({
      service: asPartial<DesignCritiqueService>({ critique: critiqueMock }),
    });

    const response = await tool.execute({
      action: 'auto_fix',
      session_id: 'session-critique-tool',
    });

    expect(critiqueMock).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-critique-tool',
      autoFix: true,
    }));

    expect(response).toContain('Auto-Fix Committed**: Round 2 (`att_fixed_4`)');
    expect(response).toContain('$0.00 USD (0 tokens consumed)');
  });

  it('throws when session_id is missing', async () => {
    const tool = new DesignCritiqueTool({
      service: asPartial<DesignCritiqueService>({}),
    });

    await expect(tool.execute({ action: 'audit' })).rejects.toThrow('session_id');
  });
});
