import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { DesignDirectEditService } from '../../surface/design/DesignDirectEditService.js';
import type {
  BoundingBoxInput,
  DesignGeometryDelta,
} from '../../../contracts/design/DesignDirectEditContract.js';

export class DesignDirectEditTool extends BaseTool {
  public readonly name = 'zavorth_design_direct_edit';

  public readonly description =
    'Performs direct text editing, geometry manipulation (drag/resize), alignment snapping, and governed global transforms in Zavorth Studio at zero LLM token cost.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['edit_text', 'apply_geometry', 'compute_align', 'global_apply'],
        description:
          'Operation to execute: "edit_text" (in-place text copy editing), "apply_geometry" (adjust element bounds or transform), "compute_align" (calculate alignment snap lines against siblings), or "global_apply" (governed propagation of classes/styles/tokens across all elements).',
      },
      session_id: {
        type: 'string',
        description: 'Target canvas session ID.',
      },
      target_anchor: {
        type: 'string',
        description: 'Target element anchor: stableId (zv-*), CSS selector (#id, .class), or selection ID.',
      },
      new_text: {
        type: 'string',
        description: 'New sanitized plain text copy to insert into the target element (for edit_text).',
      },
      delta: {
        type: 'object',
        description: 'Geometry adjustments (for apply_geometry): { x, y, width, height, margin, padding, transform }.',
      },
      commit: {
        type: 'boolean',
        description: 'Whether to commit geometry changes permanently as Round N+1 (for apply_geometry).',
      },
      target_rect: {
        type: 'object',
        description: 'Bounding box for alignment calculations: { x, y, width, height } (for compute_align).',
      },
      sibling_rects: {
        type: 'array',
        description: 'List of sibling bounding boxes to calculate snap guides against (for compute_align).',
      },
      target_selector: {
        type: 'string',
        description: 'Target CSS selector or HTML tag for global transformation (for global_apply).',
      },
      token_key: {
        type: 'string',
        description: 'Design token key to update globally (e.g., "--zv-primary", "--zv-radius") (for global_apply).',
      },
      token_value: {
        type: 'string',
        description: 'New value for the design token (e.g., "#00e88f", "16px") (for global_apply).',
      },
      class_transform: {
        type: 'object',
        description: 'Classes to add or remove: { add?: string[], remove?: string[] } (for global_apply).',
      },
      style_transform: {
        type: 'object',
        description: 'Inline styles to apply: Record<string, string> (for global_apply).',
      },
      require_approval: {
        type: 'boolean',
        description: 'Whether global apply should produce a governed mutation plan requiring operator approval.',
      },
      user_approved: {
        type: 'boolean',
        description: 'Explicit user approval signal for governed global apply mutation plans.',
      },
      mutation_plan_id: {
        type: 'string',
        description: 'Optional pre-approved mutation plan ID to execute against the canvas session.',
      },
      summary: {
        type: 'string',
        description: 'Optional change summary recorded in session audit.',
      },
    },
    required: ['action'],
  };

  private readonly service: DesignDirectEditService;

  public constructor(options?: { service?: DesignDirectEditService }) {
    super();
    this.service = options?.service || new DesignDirectEditService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'edit_text';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    if (action === 'compute_align') {
      const targetRect = args.target_rect as BoundingBoxInput | undefined;
      const siblingRects = (args.sibling_rects || []) as BoundingBoxInput[];
      if (!targetRect || typeof targetRect.x !== 'number') {
        throw new Error('Field "target_rect" with x, y, width, height is required for compute_align.');
      }

      const guides = this.service.computeAlignGuides({
        targetRect,
        siblingRects,
      });

      if (guides.length === 0) {
        return `### Zavorth Studio — Alignment Snap Guides\n- No alignment snap lines detected within threshold.`;
      }

      const rows = guides.map(
        (g) => `| \`${g.type}\` | **${g.label}** | Position: \`${g.position}px\` | Snap Delta: \`${g.snapDistance}px\` |`,
      );

      return [
        `### Zavorth Studio — Alignment Snap Guides (${guides.length} guides)`,
        `| Orientation | Alignment | Coordinate | Delta |`,
        `|---|---|---|---|`,
        ...rows,
      ].join('\n');
    }

    if (!sessionId) {
      throw new Error(`Field "session_id" is required for action "${action}".`);
    }

    if (action === 'edit_text') {
      const targetAnchor = typeof args.target_anchor === 'string' ? args.target_anchor.trim() : '';
      const newText = typeof args.new_text === 'string' ? args.new_text : '';

      if (!targetAnchor) {
        throw new Error('Field "target_anchor" is required for edit_text.');
      }

      const result = await this.service.editText({
        sessionId,
        targetAnchor,
        newText,
        summary: typeof args.summary === 'string' ? args.summary : undefined,
      });

      return [
        `### Zavorth Studio — Direct Text Edit Applied (Zero Token Cost)`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Target Anchor**: \`${targetAnchor}\``,
        `- **New Text**: "${result.textEdit.newText}"`,
        `- **Round**: Round ${result.round} (Attempt: \`${result.newAttemptId}\`)`,
        `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
        `- **Live Preview**: ${result.previewUrl ? `[View in Studio Preview](${result.previewUrl})` : 'Active'}`,
        `- **Status**: Persisted into \`${result.modifiedFile}\``,
      ].join('\n');
    }

    if (action === 'apply_geometry') {
      const targetAnchor = typeof args.target_anchor === 'string' ? args.target_anchor.trim() : '';
      const delta = (args.delta && typeof args.delta === 'object' ? args.delta : {}) as DesignGeometryDelta;
      const commit = Boolean(args.commit);

      if (!targetAnchor) {
        throw new Error('Field "target_anchor" is required for apply_geometry.');
      }

      const result = await this.service.applyGeometry({
        sessionId,
        targetAnchor,
        delta,
        commit,
        summary: typeof args.summary === 'string' ? args.summary : undefined,
      });

      const styleList = Object.entries(result.normalizedStyles)
        .map(([k, v]) => `  - \`${k}\`: **${v}**`)
        .join('\n');

      return [
        `### Zavorth Studio — Geometry Delta Applied (${commit ? 'Committed Round' : 'Live In-Frame'})`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Target Anchor**: \`${targetAnchor}\``,
        `- **Styles Applied**:\n${styleList || '  (none)'}`,
        `- **Committed Attempt**: ${result.committedAttemptId ? `Round ${result.round} (\`${result.committedAttemptId}\`)` : 'Live preview only'}`,
        `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
      ].join('\n');
    }

    if (action === 'global_apply') {
      const targetSelector = typeof args.target_selector === 'string' ? args.target_selector.trim() : undefined;
      const tokenKey = typeof args.token_key === 'string' ? args.token_key.trim() : undefined;
      const tokenValue = typeof args.token_value === 'string' ? args.token_value.trim() : undefined;
      const classTransform = args.class_transform as { remove?: string[]; add?: string[] } | undefined;
      const styleTransform = args.style_transform as Record<string, string> | undefined;
      const requireApproval = Boolean(args.require_approval);
      const userApproved = typeof args.user_approved === 'boolean' ? args.user_approved : undefined;
      const mutationPlanId = typeof args.mutation_plan_id === 'string' ? args.mutation_plan_id.trim() : undefined;

      const result = await this.service.applyGlobal({
        sessionId,
        targetSelector,
        tokenKey,
        tokenValue,
        classTransform,
        styleTransform,
        requireApproval,
        userApproved,
        mutationPlanId,
        summary: typeof args.summary === 'string' ? args.summary : undefined,
      });

      return [
        `### Zavorth Studio — Governed Global Apply Completed`,
        `- **Session ID**: \`${sessionId}\``,
        `- **Matched Elements**: ${result.matchedElementsCount}`,
        `- **Modified Files**: ${result.modifiedFiles.map((f) => `\`${f}\``).join(', ')}`,
        `- **Round**: Round ${result.round} (Attempt: \`${result.newAttemptId}\`)`,
        `- **Mutation Plan**: ${result.mutationPlanId ? `\`${result.mutationPlanId}\` (Governed approval)` : 'Standard inline apply'}`,
        `- **Diffs**:\n${result.diffs.map((d) => `  - ${d}`).join('\n')}`,
        `- **LLM Cost**: **$0.00 USD (0 tokens consumed)**`,
      ].join('\n');
    }

    throw new Error(`Unsupported action "${action}" for zavorth_design_direct_edit.`);
  }
}
