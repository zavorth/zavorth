import type { ChatMessage, ToolDefinition } from '../../domain/ports/ILanguageModelProvider.js';

export function extractSystemPrompt(messages: ChatMessage[]): string {
  return messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content || '').trim())
    .filter(Boolean)
    .join('\n');
}

export type AnthropicSystemBlock = {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
};

/**
 * System prompt as Anthropic content blocks. When any system message carries
 * cacheBreakpoint (or by default on the first system block), the breakpoint
 * pins the immutable head for prompt caching. Falls back to plain string
 * when caching is disabled so payloads stay byte-identical to before.
 */
export function toAnthropicSystemBlocks(
  messages: ChatMessage[],
  enableCache: boolean,
): string | AnthropicSystemBlock[] {
  const prompt = extractSystemPrompt(messages);
  if (!prompt || !enableCache) return prompt;
  return [{ type: 'text', text: prompt, cache_control: { type: 'ephemeral' } }];
}

/** Pins the last tool definition so the static tool catalog caches as one block. */
export function withAnthropicToolCacheBreakpoint(tools: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  if (tools.length === 0) return tools;
  return tools.map((tool, index) =>
    index === tools.length - 1 ? { ...tool, cache_control: { type: 'ephemeral' } } : tool,
  );
}

/**
 * Anthropic (and Claude-compatible) wire format: `cache_control: { type: 'ephemeral' }`
 * marks a block as a prefix-cache boundary. The EphemeralBreakpointStrategy stamps
 * `cacheBreakpoint: true` on ChatMessages; this converter is the only place those
 * marks become real wire metadata. Without it the optimizer's markers were noise.
 */
function cacheBreakpointBlock(message: ChatMessage): { type: 'ephemeral' } | undefined {
  return message.cacheBreakpoint ? { type: 'ephemeral' } : undefined;
}

export function toAnthropicMessages(messages: ChatMessage[]): Array<Record<string, unknown>> {
  const systemImages: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    if (msg.role === 'system' && msg.inlineData && msg.inlineData.length > 0) {
      for (const item of msg.inlineData) {
        systemImages.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: item.mimeType || 'image/png',
            data: item.data,
          },
        });
      }
    }
  }

  let attachedSystemImages = false;

  return messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      const breakpoint = cacheBreakpointBlock(message);
      if (message.role === 'assistant') {
        const text = message.content || '';
        return breakpoint
          ? { role: 'assistant', content: [{ type: 'text', text, cache_control: breakpoint }] }
          : { role: 'assistant', content: text };
      }
      if (message.role === 'tool') {
        return {
          role: 'user',
          content: [{
            type: 'tool_result',
            tool_use_id: message.toolCallId || 'unknown',
            content: message.content || '',
            ...(breakpoint ? { cache_control: breakpoint } : {}),
          }],
        };
      }

      const contentParts: Array<Record<string, unknown>> = [];

      if (!attachedSystemImages && systemImages.length > 0) {
        contentParts.push({ type: 'text', text: '[System Context Visual Attachment]' });
        for (const img of systemImages) {
          contentParts.push(img);
        }
        attachedSystemImages = true;
      }

      if (message.inlineData && message.inlineData.length > 0) {
        for (const item of message.inlineData) {
          contentParts.push({
            type: 'image',
            source: {
              type: 'base64',
              media_type: item.mimeType || 'image/png',
              data: item.data,
            },
          });
        }
      }

      if (message.content) {
        contentParts.push({ type: 'text', text: message.content });
      }

      if (contentParts.length > 0) {
        if (breakpoint) {
          const last = contentParts.length - 1;
          contentParts[last] = { ...contentParts[last], cache_control: breakpoint };
        }
        if (contentParts.length === 1 && contentParts[0].type === 'text' && !breakpoint) {
          return { role: 'user', content: contentParts[0].text };
        }
        return { role: 'user', content: contentParts };
      }

      const plain = message.content || '';
      return breakpoint
        ? { role: 'user', content: [{ type: 'text', text: plain, cache_control: breakpoint }] }
        : { role: 'user', content: plain };
    });
}

export function toAnthropicTool(tool: ToolDefinition): Record<string, unknown> {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  };
}

export function parseAnthropicResponse(response: Record<string, unknown>): import('../../domain/ports/ILanguageModelProvider.js').LlmResponse {
  const contentBlocks = Array.isArray(response.content) ? response.content : [];
  const text = contentBlocks
    .map((block) => {
      const record = asRecord(block);
      return record?.type === 'text' ? String(record.text || '') : '';
    })
    .filter(Boolean)
    .join('\n');
  const toolCalls = contentBlocks.flatMap((block) => {
    const record = asRecord(block);
    if (record?.type !== 'tool_use') return [];
    return [{
      id: String(record.id || `tool_${Date.now()}`),
      name: String(record.name || 'unknown_tool'),
      arguments: asRecord(record.input) || {},
    }];
  });

  return {
    content: text || null,
    toolCalls,
    finishReason: String(response.stop_reason || 'stop'),
  };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}
