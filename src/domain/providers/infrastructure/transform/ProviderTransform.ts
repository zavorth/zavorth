/**
 * Provider message normalization pipeline.
 *
 * Applies provider-specific message quirks (stricter tool-message schemas,
 * empty-content handling, reasoning-field mapping) in one composable place
 * before chat payloads reach the wire. Each transform is a pure function over
 * the shared ChatMessage shape, keyed by provider family with a no-op default.
 */

import type { ChatMessage } from '../../domain/ports/ILanguageModelProvider.js';

export type MessageTransform = (messages: ChatMessage[]) => ChatMessage[];

function cloneMessage(message: ChatMessage): ChatMessage {
  return { ...message };
}

/**
 * Some OpenAI-compatible endpoints (NVIDIA NIM among them) reject tool
 * messages carrying `name`/`toolName` metadata alongside `toolCallId`. The
 * call identity is already conveyed by `toolCallId`, so the extra fields are
 * dropped.
 */
const dropToolMessageMetadata: MessageTransform = (messages) => {
  const needsTransform = messages.some(
    (message) => message.role === 'tool' && (message.toolName !== undefined),
  );
  if (!needsTransform) {
    return messages;
  }
  return messages.map((message) => {
    if (message.role !== 'tool' || message.toolName === undefined) {
      return message;
    }
    const sanitized = cloneMessage(message);
    delete sanitized.toolName;
    return sanitized;
  });
};

/**
 * Anthropic-style endpoints reject empty-string content on assistant/user
 * messages; empty content becomes a single space-safe placeholder.
 */
const padEmptyContent: MessageTransform = (messages) => {
  const needsTransform = messages.some(
    (message) => message.role !== 'tool' && message.content === '' && !message.toolCalls,
  );
  if (!needsTransform) {
    return messages;
  }
  return messages.map((message) => {
    if (message.role !== 'tool' && message.content === '' && !message.toolCalls) {
      return { ...cloneMessage(message), content: ' ' };
    }
    return message;
  });
};

/**
 * Reasoning models emit `reasoning_content` alongside `content`. The shared
 * transport already preserves it; this transform guards against null content
 * paired with tool calls, which several compatible endpoints reject.
 */
const stabilizeNullAssistantContent: MessageTransform = (messages) => {
  const needsTransform = messages.some(
    (message) => message.role === 'assistant' && message.content === null && !message.toolCalls,
  );
  if (!needsTransform) {
    return messages;
  }
  return messages.map((message) => {
    if (message.role === 'assistant' && message.content === null && !message.toolCalls) {
      return { ...cloneMessage(message), content: '' };
    }
    return message;
  });
};

const NO_OP: MessageTransform = (messages) => messages;

const FAMILY_TRANSFORMS: Array<{ match: RegExp; transforms: MessageTransform[] }> = [
  { match: /^(nvidia|nvidia-nim)$/i, transforms: [dropToolMessageMetadata, stabilizeNullAssistantContent] },
  { match: /^anthropic|^claude|bedrock/i, transforms: [padEmptyContent, stabilizeNullAssistantContent] },
  { match: /^deepseek/i, transforms: [stabilizeNullAssistantContent] },
  { match: /^mistral|^mixtral|^codestral/i, transforms: [stabilizeNullAssistantContent] },
];

export function resolveProviderTransforms(providerId: string): MessageTransform[] {
  const normalized = String(providerId ?? '').trim();
  for (const family of FAMILY_TRANSFORMS) {
    if (family.match.test(normalized)) {
      return family.transforms;
    }
  }
  return [NO_OP];
}

export function applyProviderTransforms(providerId: string, messages: ChatMessage[]): ChatMessage[] {
  const transforms = resolveProviderTransforms(providerId);
  return transforms.reduce((current, transform) => transform(current), messages);
}
