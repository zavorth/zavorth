import type { ProviderChatOptions, ProviderNativeToolRequest, ToolDefinition } from '../../domain/ports/ILanguageModelProvider.js';

export type OpenAiFunctionTool = {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ProviderSpecificNativeTool = {
  type: string;
  function?: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
  [key: string]: unknown;
};

export type OpenAiCompatibleNativeToolPayload = {
  tools: Array<OpenAiFunctionTool | ProviderSpecificNativeTool> | undefined;
  extraBody: Record<string, unknown>;
  metadata: Record<string, unknown>;
};

const TOOL_DESCRIPTION_PAYLOAD_MAX_CHARS = 400;

function clampToolDescription(description: string | undefined): string | undefined {
  if (description === undefined) return undefined;
  const trimmed = description.trim();
  if (trimmed.length <= TOOL_DESCRIPTION_PAYLOAD_MAX_CHARS) return description;
  return `${trimmed.slice(0, TOOL_DESCRIPTION_PAYLOAD_MAX_CHARS - 3)}...`;
}

export function buildFunctionTools(tools?: ToolDefinition[]): OpenAiFunctionTool[] {
  return (tools || []).map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: clampToolDescription(tool.description),
      parameters: tool.parameters,
    },
  }));
}

export function buildOpenAiCompatibleNativeToolPayload(input: {
  providerName: string;
  tools?: ToolDefinition[];
  options?: ProviderChatOptions;
}): OpenAiCompatibleNativeToolPayload {
  const providerName = normalize(input.providerName);
  const requested = input.options?.providerNativeTools || [];
  const functionTools = buildFunctionTools(input.tools);
  const nativeTools: ProviderSpecificNativeTool[] = [];
  const extraBody: Record<string, unknown> = {};
  const activated: string[] = [];
  const unsupported: string[] = [];

  for (const request of requested) {
    if (request.name === 'provider_web_search') {
      if (providerName === 'grok' || providerName === 'xai') {
        extraBody.search_parameters = { mode: 'auto' };
        activated.push(request.name);
        continue;
      }
      if (providerName === 'kimi' || providerName === 'moonshot') {
        nativeTools.push({
          type: 'builtin_function',
          function: { name: '$web_search' },
        });
        activated.push(request.name);
        continue;
      }
      if (providerName === 'perplexity') {
        activated.push(request.name);
        extraBody.zavorth_native_search_hint = 'provider-model-native';
        continue;
      }
      unsupported.push(request.name);
      continue;
    }
    unsupported.push(request.name);
  }

  const mergedTools = [...functionTools, ...nativeTools];
  return {
    tools: mergedTools.length > 0 ? mergedTools : undefined,
    extraBody,
    metadata: {
      providerNativeTools: {
        requested: requested.map(summarizeRequest),
        activated,
        unsupported,
      },
    },
  };
}

function summarizeRequest(request: ProviderNativeToolRequest): Record<string, unknown> {
  return {
    name: request.name,
    reason: request.reason,
    requiredEvidence: request.requiredEvidence || 'none',
  };
}

function normalize(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}
