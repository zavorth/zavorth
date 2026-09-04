import type { ChatMessage, ToolDefinition } from '../ILlmProvider.js';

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
      if (message.role === 'assistant') {
        return { role: 'assistant', content: message.content || '' };
      }
      if (message.role === 'tool') {
        return {
          role: 'user',
          content: [{
            type: 'tool_result',
            tool_use_id: message.toolCallId || 'unknown',
            content: message.content || '',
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
        if (contentParts.length === 1 && contentParts[0].type === 'text') {
          return { role: 'user', content: contentParts[0].text };
        }
        return { role: 'user', content: contentParts };
      }

      return { role: 'user', content: message.content || '' };
    });
}

export function toAnthropicTool(tool: ToolDefinition): Record<string, unknown> {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  };
}

export function parseAnthropicResponse(response: Record<string, unknown>): import('../ILlmProvider.js').LlmResponse {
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
