import type {
  ConversationId,
  MessageId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import { GatewayConversationError } from '../application/GatewayConversationService.js';

export function requireConversationId(value: unknown, field: string): ConversationId {
  return requireMessageId(value, field) as unknown as ConversationId;
}

export function requireMessageId(value: unknown, field: string): MessageId {
  if (typeof value !== 'string') {
    throw new GatewayConversationError('invalid_params', `${field} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new GatewayConversationError('invalid_params', `${field} must not be empty.`);
  }
  return trimmed as MessageId;
}

export function parseOptionalMessageId(value: unknown, field: string): MessageId | null {
  if (value === undefined || value === null) return null;
  return requireMessageId(value, field);
}

export function parseOptionalTimestamp(value: unknown, fallback: number, field: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new GatewayConversationError(
      'invalid_params',
      `${field} must be a non-negative finite number.`,
    );
  }
  return value;
}

export function parseOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new GatewayConversationError('invalid_params', `${field} must be a boolean.`);
  }
  return value;
}
