import { DesignDirectEditTool } from '../../../../src/domain/ecosystem/tools/DesignDirectEditTool.js';
import type { DesignDirectEditService } from '../../../../src/domain/surface/design/DesignDirectEditService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignDirectEditTool (zavorth_design_direct_edit)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({}),
    });

    expect(tool.name).toBe('zavorth_design_direct_edit');
    expect(tool.description).toContain('zero LLM token cost');
    expect(tool.parameters.properties.action).toBeDefined();
    expect(tool.parameters.required).toContain('action');
  });

  it('executes "edit_text" and returns formatted markdown with zero token cost', async () => {
    const editTextMock = jest.fn().mockResolvedValue({
      textEdit: {
        id: 'dte_123',
        sessionId: 'session-tool-test',
        attemptId: 'att_1',
        round: 2,
        anchor: 'stable-id',
        targetSelector: '[data-zv-id="cta-title"]',
        stableId: 'cta-title',
        newText: 'Start Building Today',
        previousText: 'Old Title',
        sanitized: true,
        appliedAt: new Date().toISOString(),
      },
      sessionId: 'session-tool-test',
      previousAttemptId: 'att_1',
      newAttemptId: 'att_2',
      round: 2,
      previewUrl: 'http://127.0.0.1:4040/canvas/session-tool-test/variant/att_2',
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
      modifiedFile: 'index.html',
      summary: 'Direct text edit on <h2/>: "Start Building Today"',
    });

    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({ editText: editTextMock }),
    });

    const response = await tool.execute({
      action: 'edit_text',
      session_id: 'session-tool-test',
      target_anchor: 'cta-title',
      new_text: 'Start Building Today',
    });

    expect(editTextMock).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-tool-test',
      targetAnchor: 'cta-title',
      newText: 'Start Building Today',
    }));

    expect(response).toContain('Direct Text Edit Applied (Zero Token Cost)');
    expect(response).toContain('Start Building Today');
    expect(response).toContain('$0.00 USD (0 tokens consumed)');
    expect(response).toContain('Round 2');
  });

  it('executes "apply_geometry" and formats applied styles', async () => {
    const applyGeometryMock = jest.fn().mockResolvedValue({
      sessionId: 'session-tool-test',
      targetAnchor: 'card-1',
      normalizedStyles: {
        width: '320px',
        height: '240px',
        transform: 'translate(10px, 20px)',
      },
      committedAttemptId: 'att_geo_2',
      round: 2,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
    });

    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({ applyGeometry: applyGeometryMock }),
    });

    const response = await tool.execute({
      action: 'apply_geometry',
      session_id: 'session-tool-test',
      target_anchor: 'card-1',
      delta: { width: 320, height: 240, x: 10, y: 20 },
      commit: true,
    });

    expect(applyGeometryMock).toHaveBeenCalled();
    expect(response).toContain('Geometry Delta Applied (Committed Round)');
    expect(response).toContain('`width`: **320px**');
    expect(response).toContain('`transform`: **translate(10px, 20px)**');
    expect(response).toContain('$0.00 USD (0 tokens consumed)');
  });

  it('executes "compute_align" and returns markdown alignment guides table', async () => {
    const computeAlignGuidesMock = jest.fn().mockReturnValue([
      { type: 'vertical', position: 100, snapDistance: 1, label: 'Align Left' },
      { type: 'horizontal', position: 200, snapDistance: 3, label: 'Align Top' },
    ]);

    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({ computeAlignGuides: computeAlignGuidesMock }),
    });

    const response = await tool.execute({
      action: 'compute_align',
      target_rect: { x: 101, y: 203, width: 100, height: 50 },
      sibling_rects: [{ x: 100, y: 200, width: 100, height: 50 }],
    });

    expect(computeAlignGuidesMock).toHaveBeenCalled();
    expect(response).toContain('Alignment Snap Guides (2 guides)');
    expect(response).toContain('Align Left');
    expect(response).toContain('Align Top');
  });

  it('executes "global_apply" and formats governed propagation report', async () => {
    const applyGlobalMock = jest.fn().mockResolvedValue({
      sessionId: 'session-tool-test',
      previousAttemptId: 'att_1',
      newAttemptId: 'att_3',
      round: 3,
      matchedElementsCount: 8,
      modifiedFiles: ['index.html'],
      diffs: ['~ index.html (classes updated on 8 elements)'],
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0.0 },
      mutationPlanId: 'plan_global_456',
      isApproved: false,
      summary: 'Governed global apply',
    });

    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({ applyGlobal: applyGlobalMock }),
    });

    const response = await tool.execute({
      action: 'global_apply',
      session_id: 'session-tool-test',
      token_key: '--zv-radius',
      token_value: '12px',
      require_approval: true,
    });

    expect(applyGlobalMock).toHaveBeenCalled();
    expect(response).toContain('Governed Global Apply Completed');
    expect(response).toContain('Matched Elements**: 8');
    expect(response).toContain('plan_global_456');
    expect(response).toContain('$0.00 USD (0 tokens consumed)');
  });

  it('throws helpful errors on invalid parameters', async () => {
    const tool = new DesignDirectEditTool({
      service: asPartial<DesignDirectEditService>({}),
    });

    await expect(tool.execute({ action: 'edit_text' })).rejects.toThrow('session_id');
    await expect(tool.execute({ action: 'edit_text', session_id: 's1' })).rejects.toThrow('target_anchor');
    await expect(tool.execute({ action: 'compute_align' })).rejects.toThrow('target_rect');
    await expect(tool.execute({ action: 'unknown_action', session_id: 's1' })).rejects.toThrow('Unsupported action');
  });
});
