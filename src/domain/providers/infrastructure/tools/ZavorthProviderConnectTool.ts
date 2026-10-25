import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { ProviderConnect } from '../../application/services/ProviderConnect.js';
import type { ProviderConnectOutcome } from '../../application/services/ProviderConnect.js';
import { createProviderConnectPorts } from '../adapters/ProviderConnectAdapters.js';

export interface ZavorthProviderConnectToolOptions {
  readonly providerConnect?: ProviderConnect;
}

/**
 * ZavorthProviderConnectTool — lets the agent connect any LLM provider
 * endpoint through the unified cascade (probe → smoke test → wire schema →
 * interview → agent-authored adapter). Infrastructure is created lazily on
 * the first execute call so tool registration at bootstrap stays side-effect
 * free and unit tests can validate the contract without provisioning
 * adapters.
 */
export class ZavorthProviderConnectTool extends BaseTool {
  public readonly name = 'zavorth_provider_connect';

  public readonly description =
    'Connects an LLM provider endpoint through the unified cascade: mechanical probe, smoke test, '
    + 'wire-schema compilation, structured interview, and agent-authored adapter as last resort. '
    + 'The API key is sealed in the encrypted vault before any network probe. '
    + 'Use when the user wants to add, connect, or configure a new AI provider.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      provider_id: {
        type: 'string',
        description: 'Unique short identifier for this provider (lowercase, no spaces).',
      },
      base_url: {
        type: 'string',
        description: 'The provider API base URL (e.g., https://api.example.com/v1).',
      },
      api_key: {
        type: 'string',
        description: 'Optional API key. Sealed in the encrypted vault immediately; never stored in plaintext.',
      },
      auth_header: {
        type: 'string',
        description: 'Optional custom auth header (e.g., "X-Custom-Key: abc123").',
      },
    },
    required: ['provider_id', 'base_url'],
  };

  private readonly injectedService: ProviderConnect | null;
  private lazyService: ProviderConnect | null = null;

  constructor(options?: ZavorthProviderConnectToolOptions) {
    super();
    this.injectedService = options?.providerConnect ?? null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const providerId = readRequiredString(args.provider_id, 'provider_id');
    const baseUrl = readRequiredString(args.base_url, 'base_url');
    const apiKey = readOptionalString(args.api_key);
    const authHeader = readOptionalString(args.auth_header);

    const service = this.resolveService();
    const outcome = await service.connect({
      providerId,
      baseUrl,
      ...(apiKey ? { apiKey } : {}),
      ...(authHeader ? { authHeader } : {}),
    });
    return formatOutcome(outcome);
  }

  private resolveService(): ProviderConnect {
    if (this.injectedService) {
      return this.injectedService;
    }
    if (!this.lazyService) {
      this.lazyService = new ProviderConnect(createProviderConnectPorts());
    }
    return this.lazyService;
  }
}

function readRequiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  return value.trim();
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function formatOutcome(outcome: ProviderConnectOutcome): string {
  switch (outcome.status) {
    case 'connected':
      return [
        '### Provider Connected',
        `- **Strategy**: \`${outcome.strategy}\``,
        `- **Operations**: ${outcome.operations.join(', ')}`,
        `- **Models**: ${outcome.models.map((model) => model.id).join(', ') || '(default)'}`,
        '- **Credential**: sealed in encrypted vault',
      ].join('\n');
    case 'needs-input':
      return [
        '### Provider Connection — Input Needed',
        `- **Question**: ${outcome.questionTitle}`,
        `- **Details**: ${outcome.questionDescription}`,
        outcome.inputPrompt ? `- **Prompt**: ${outcome.inputPrompt}` : '',
        `- **Resume Token**: \`${outcome.resumeToken}\``,
      ].filter(Boolean).join('\n');
    default:
      return [
        '### Provider Connection Failed',
        `- **Reason**: ${outcome.reason}`,
        `- **Probe Observation**: ${outcome.probeObservation}`,
      ].join('\n');
  }
}
