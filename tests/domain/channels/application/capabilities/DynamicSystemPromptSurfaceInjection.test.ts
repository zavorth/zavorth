import { DynamicSystemPromptService } from '../../../../../src/application/services/DynamicSystemPromptService.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

describe('DynamicSystemPromptService Surface Capability Injection', () => {
  const FULL_PROMPT = 'Base system prompt instructions for tests.';
  let tempDir: string;
  let testStore: ChannelCapabilityEvidenceStore;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-prompt-test-'));
    testStore = new ChannelCapabilityEvidenceStore(path.join(tempDir, 'evidence.sqlite'));
  });

  afterEach(() => {
    testStore.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('keeps minimal tier lightweight without surface capabilities block', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('conversation', FULL_PROMPT, {
      channel: 'telegram',
      chatId: 'chat_123',
      evidenceStore: testStore,
    });

    expect(result.tier).toBe('minimal');
    expect(result.prompt).not.toContain('## Surface Capabilities & Active Hints');
  });

  it('injects active surface capabilities and limits on standard tier for healthy channel', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('information', FULL_PROMPT, {
      channel: 'telegram',
      chatId: 'chat_123',
      evidenceStore: testStore,
    });

    expect(result.tier).toBe('standard');
    expect(result.prompt).toContain('## Surface Capabilities & Active Hints');
    expect(result.prompt).toContain('Platform: telegram');
    expect(result.prompt).toContain('Max Text Length: 4096 characters');
    expect(result.prompt).toContain('Native Interactive Buttons: Enabled');
  });

  it('dynamically adapts prompt to fallback numbered text when affordance degrades in evidence store', async () => {
    const channel = 'telegram';
    const chatId = 'chat_degraded_456';

    // Record degradation for inline buttons in SQLite
    testStore.recordDegradation({
      channelId: channel,
      chatId,
      affordanceId: 'inline_buttons',
      reason: 'Telegram API 400 button format rejected',
      negativeCacheTtlMs: 60000,
    });
    testStore.recordDegradation({
      channelId: channel,
      chatId,
      affordanceId: 'button_rows',
      reason: 'Telegram API 400 button format rejected',
      negativeCacheTtlMs: 60000,
    });

    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('execution', FULL_PROMPT, {
      channel,
      chatId,
      evidenceStore: testStore,
    });

    expect(result.tier).toBe('full');
    expect(result.prompt).toContain('## Surface Capabilities & Active Hints');
    expect(result.prompt).toContain('Native Interactive Buttons: Unavailable or Degraded');
    expect(result.prompt).toContain('structure user choices as numbered text options "[1] Option 1\\n[2] Option 2"');
    expect(result.prompt).toContain('Live Surface Evidence Hints:');
  });

  it('gracefully handles unknown channels by using default profile', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('configuration', FULL_PROMPT, {
      channel: 'custom_matrix_channel',
      chatId: 'room_abc',
      evidenceStore: testStore,
    });

    expect(result.tier).toBe('standard');
    expect(result.prompt).toContain('## Surface Capabilities & Active Hints');
    expect(result.prompt).toContain('Platform: custom_matrix_channel');
  });

  it('offers the visual widget path on interactive surfaces without forcing it', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('information', FULL_PROMPT, {
      channel: 'web',
      chatId: 'chat_web_1',
      evidenceStore: testStore,
    });

    expect(result.prompt).toContain('## Generative Visual Widget Affordance');
    expect(result.prompt).toContain('Interactive visual widgets: Enabled on this surface');
    expect(result.prompt).toContain('as a suggestion');
    expect(result.prompt).toContain('never force it');
    expect(result.prompt).toContain('If the user asked for a plain text answer, answer in text.');
  });

  it('marks the visual widget path unavailable on surfaces that cannot render it', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('information', FULL_PROMPT, {
      channel: 'telegram',
      chatId: 'chat_tg_1',
      evidenceStore: testStore,
    });

    expect(result.prompt).toContain('Interactive visual widgets: Unavailable on this surface');
    expect(result.prompt).toContain('Do not call `zavorth_show_widget`');
  });
});
