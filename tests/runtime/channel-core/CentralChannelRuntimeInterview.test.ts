import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CentralChannelRuntimeService } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type { CanonicalChannelMessage, ChannelSessionContext } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { ProviderFactory } from '../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';

describe('CentralChannelRuntimeService Provider Interview (Omnichannel Acceptance Test)', () => {
  let tempDir: string;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-channel-interview-'));

    // Mock global fetch to simulate provider behavior
    let chatModelConfigured = false;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      // Models listing fails with empty models (triggers interview)
      if (urlStr.includes('/models')) {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Chat completion succeeds once model is provided
      if (urlStr.includes('/chat/completions')) {
        const bodyStr = String(init?.body || '');
        if (bodyStr.includes('chat-model-v1')) {
          chatModelConfigured = true;
          return new Response(
            JSON.stringify({
              id: 'chatcmpl-mock',
              choices: [{ message: { role: 'assistant', content: 'hello from chat-model-v1' } }],
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;
  });

  afterEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
    globalThis.fetch = originalFetch;
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('registers an API without model discovery solely via interview initiated in a chat channel', async () => {
    const runtime = new CentralChannelRuntimeService();

    const session: ChannelSessionContext & { projectRoot?: string } = {
      sessionId: 'sess-chat-001',
      channelId: 'telegram',
      chatId: '123456789',
      projectRoot: tempDir,
      actor: {
        actorId: 'telegram-user-42',
        isOwner: true,
        isPrivileged: true,
        metadata: {},
      },
    };

    // 1. Initial chat message: /provider add chat-api http://127.0.0.1:8000
    const addMessage: CanonicalChannelMessage = {
      messageId: 'msg-001',
      text: '/provider add chat-api http://127.0.0.1:8000',
      timestamp: new Date().toISOString(),
    };

    const firstResponse = await runtime.dispatchToAgent(session, addMessage);

    expect(firstResponse).toBeDefined();
    expect(firstResponse.surfaceResponse).toBeDefined();
    expect(firstResponse.surfaceResponse?.intent).toBe('approval');
    expect(firstResponse.surfaceResponse?.title).toContain('Model Discovery Failed');

    // Extract callbackData action to get session ID
    const manualAction = firstResponse.surfaceResponse?.actions?.find((a) => a.id === 'manual_model_ids');
    expect(manualAction).toBeDefined();
    expect(manualAction?.callbackData).toMatch(/^\/interview\s+[a-f0-9-]+\s+manual_model_ids$/);

    const parts = manualAction!.callbackData!.split(/\s+/);
    const interviewSessionId = parts[1];

    // 2. Chat reply answering the question with the model name: /interview <sessionId> manual_model_ids chat-model-v1
    const answerMessage: CanonicalChannelMessage = {
      messageId: 'msg-002',
      text: `/interview ${interviewSessionId} manual_model_ids chat-model-v1`,
      timestamp: new Date().toISOString(),
    };

    const secondResponse = await runtime.dispatchToAgent(session, answerMessage);

    expect(secondResponse).toBeDefined();
    expect(secondResponse.surfaceResponse).toBeDefined();
    expect(secondResponse.surfaceResponse?.title).toContain('Resolved & Registered');
    expect(secondResponse.surfaceResponse?.tone).toBe('success');

    // 3. Provider is registered and operational in the system
    const provider = ProviderFactory.create('chat-api');
    expect(provider).toBeDefined();
    expect(provider.name).toBe('chat-api');
  });
});
