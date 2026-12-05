import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import type {
  ConversationSendWireResult,
} from '../../../../packages/gateway-client-core/src/protocol.js';

interface ConversationsFixture {
  readonly version: string;
  readonly messages: readonly { readonly id: string }[];
  readonly rpc: {
    readonly 'conversation.send': ConversationSendWireResult;
  } & Record<string, unknown>;
}

const FIXTURE_PATH = path.resolve(
  process.cwd(),
  'docs/protocol/fixtures/conversations-v1.json',
);

function readFixture(): ConversationsFixture {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as ConversationsFixture;
}

describe('Conversations v1 protocol fixture', () => {
  it('keeps conversation.send aligned with the wire result contract', () => {
    const fixture = readFixture();
    const send = fixture.rpc['conversation.send'];

    expect(fixture.version).toBe('conversations/v1');
    expect(Object.keys(send).sort()).toEqual([
      'clientId',
      'conversationId',
      'orgId',
      'replayed',
      'result',
    ]);
    expect(typeof send.conversationId).toBe('string');
    expect(typeof send.orgId).toBe('string');
    expect(typeof send.clientId).toBe('string');
    expect(typeof send.replayed).toBe('boolean');
    expect(send.result).toEqual(
      expect.objectContaining({ ok: true, messageId: expect.any(String) }),
    );
  });

  it('references a persisted message instead of a synthetic delivery id', () => {
    const fixture = readFixture();
    const result = fixture.rpc['conversation.send'].result as { messageId?: string };

    expect(result.messageId).toBeDefined();
    expect(fixture.messages.some((message) => message.id === result.messageId)).toBe(true);
    expect(result.messageId).not.toMatch(/^msg-client-/);
  });
});
