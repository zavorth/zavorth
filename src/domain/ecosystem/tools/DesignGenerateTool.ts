import { BaseTool } from './BaseTool.js';
import type { ToolDefinition, ILlmProvider } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  DesignGenerationService,
  type DesignGenerateInput,
  type DesignGenerationResult,
} from '../../surface/design/DesignGenerationService.js';
import { loadDesignReference } from '../../surface/design/DesignReferenceLoader.js';
import { createStudioLlmProvider } from '../../surface/design/StudioDesignLlmProvider.js';
import { getRuntimeCompositionRoot } from '../../execution/infrastructure/agent/RuntimeCompositionRoot.js';

export class DesignGenerateTool extends BaseTool {
  public readonly name = 'zavorth_design_generate';

  public readonly description =
    'Generates an interactive, living visual UI prototype in Zavorth Studio from a natural language brief. Supports Tailwind styling, stateful vanilla JS interactions, stable DOM selection anchors, and token cost metering.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'Detailed natural language design brief describing the layout, components, interactive controls, and visual aesthetics.',
      },
      session_id: {
        type: 'string',
        description: 'Optional existing canvas session ID to create an incremental design attempt round.',
      },
      title: {
        type: 'string',
        description: 'Optional display title for the design screen or prototype.',
      },
      design_mode: {
        type: 'string',
        enum: ['draft', 'review', 'publish'],
        description: 'Workflow stage for the canvas session: draft (initial exploration), review (inspection and critique), or publish (production readiness).',
      },
      framework: {
        type: 'string',
        enum: ['html-tailwind', 'react', 'svg'],
        description: 'Target rendering framework for the generated artifact.',
      },
      reference_path: {
        type: 'string',
        description:
          'Optional local path to a reference image (.png, .jpg, .jpeg, .webp) the generated prototype must reproduce. Use when the user provides a mock, screenshot or wireframe.',
      },
      live: {
        type: 'boolean',
        description:
          'When true, the generated HTML includes a live-data bridge script so the host can push real-time updates into data-zv-id elements.',
      },
    },
    required: ['prompt'],
  };

  public readonly service: DesignGenerationService;
  public lastResult: DesignGenerationResult | null = null;

  public constructor(options?: { service?: DesignGenerationService; llmProvider?: ILlmProvider | null }) {
    super();
    let llmProvider = options?.llmProvider;
    if (llmProvider === undefined && !options?.service) {
      try {
        llmProvider = createStudioLlmProvider(getRuntimeCompositionRoot('tool').getLlmRuntimeService());
      } catch {
        llmProvider = null;
      }
    }
    this.service = options?.service || new DesignGenerationService({ llmProvider });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
    if (!prompt) {
      throw new Error('A non-empty prompt is required to generate a design prototype.');
    }

    const sessionId = typeof args.session_id === 'string' && args.session_id.trim() ? args.session_id.trim() : null;
    const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : undefined;
    const designMode = args.design_mode === 'review' || args.design_mode === 'publish' ? args.design_mode : 'draft';
    const framework = args.framework === 'react' || args.framework === 'svg' ? args.framework : 'html-tailwind';
    const reference = await loadDesignReference({
      referencePath: typeof args.reference_path === 'string' ? args.reference_path : null,
    });
    const live = args.live === true;

    const input: DesignGenerateInput = {
      prompt,
      sessionId,
      title,
      designMode,
      framework,
      reference,
      live,
    };

    const result = await this.service.generate(input);
    this.lastResult = result;

    const costDisplay = result.usage.estimatedCostUsd !== undefined
      ? `$${result.usage.estimatedCostUsd.toFixed(5)} USD`
      : 'N/A';

    return [
      `### Zavorth Studio — Prototype Generated`,
      `- **Session ID**: \`${result.sessionId}\``,
      `- **Attempt Round**: \`${result.round}\``,
      `- **Attempt ID**: \`${result.attemptId}\``,
      `- **Preview URL**: ${result.previewUrl ? `[Open Preview](${result.previewUrl})` : '*(Preview server offline or pending registration)*'}`,
      `- **Tokens**: ${result.usage.totalTokens ?? 'N/A'} (Prompt: ${result.usage.promptTokens ?? 'N/A'}, Completion: ${result.usage.completionTokens ?? 'N/A'})`,
      `- **Estimated Cost**: ${costDisplay}`,
      `- **Files Generated**: ${result.files.map((file) => `\`${file.path}\``).join(', ')}`,
      ...(reference ? [`- **Reference**: \`${reference.mimeType}\``] : []),
      `- **Summary**: ${result.summary}`,
    ].join('\n');
  }
}
