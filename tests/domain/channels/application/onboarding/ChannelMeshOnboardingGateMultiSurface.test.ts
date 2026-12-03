import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  BUTTON_CAPABLE_PLATFORMS,
  ChannelMeshOnboardingGate,
  isSkipToken,
  paginateButtons,
} from '../../../../../src/domain/channels/application/onboarding/ChannelMeshOnboardingGate.js';

function makeTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mesh-multisurface-'));
}

describe('ChannelMeshOnboardingGate - Multi-Surface Adaptations', () => {
  it('correctly identifies button-capable platforms', () => {
    expect(BUTTON_CAPABLE_PLATFORMS.has('telegram')).toBe(true);
    expect(BUTTON_CAPABLE_PLATFORMS.has('discord')).toBe(true);
    expect(BUTTON_CAPABLE_PLATFORMS.has('slack')).toBe(true);
    expect(BUTTON_CAPABLE_PLATFORMS.has('whatsapp')).toBe(false);
    expect(BUTTON_CAPABLE_PLATFORMS.has('signal')).toBe(false);
    expect(BUTTON_CAPABLE_PLATFORMS.has('sms')).toBe(false);
  });

  it('paginates buttons with max 5 items per page and adds navigation rows', () => {
    const items = [
      { label: 'Item 1', data: '1' },
      { label: 'Item 2', data: '2' },
      { label: 'Item 3', data: '3' },
      { label: 'Item 4', data: '4' },
      { label: 'Item 5', data: '5' },
      { label: 'Item 6', data: '6' },
      { label: 'Item 7', data: '7' },
    ];

    const page1 = paginateButtons(items, 1, 5);
    expect(page1.pagination.page).toBe(1);
    expect(page1.pagination.totalPages).toBe(2);
    expect(page1.pagination.totalItems).toBe(7);
    // 5 items + 1 Next button
    expect(page1.buttons.length).toBe(6);
    expect(page1.buttons[5].label).toContain('➡️ Next');
    expect(page1.buttons[5].data).toBe('onboard:page:2');

    const page2 = paginateButtons(items, 2, 5);
    expect(page2.pagination.page).toBe(2);
    // 2 items + 1 Previous button
    expect(page2.buttons.length).toBe(3);
    expect(page2.buttons[2].label).toContain('⬅️ Previous');
    expect(page2.buttons[2].data).toBe('onboard:page:1');
  });

  it('recognizes 37-locale skip tokens and universal 0', () => {
    expect(isSkipToken('0')).toBe(true);
    expect(isSkipToken('skip')).toBe(true);
    expect(isSkipToken('pular')).toBe(true);
    expect(isSkipToken('saltar')).toBe(true);
    expect(isSkipToken('omettre')).toBe(true);
    expect(isSkipToken('überspringen')).toBe(true);
    expect(isSkipToken('salta')).toBe(true);
    expect(isSkipToken('пропустить')).toBe(true);
    expect(isSkipToken('跳过')).toBe(true);
    expect(isSkipToken('スキップ')).toBe(true);
    expect(isSkipToken('건너뛰기')).toBe(true);
    expect(isSkipToken('random string')).toBe(false);
  });

  it('serves interactive buttons and handles button pagination on Telegram', async () => {
    const projectRoot = makeTempRoot();
    const gate = new ChannelMeshOnboardingGate({ projectRoot });
    const tgTarget = { platform: 'telegram', userId: 'tg-user-1', chatId: 'chat-tg-1' };

    // Initial greeting
    const greeting = await gate.intercept(tgTarget, 'start');
    expect(greeting.handled).toBe(true);
    if (greeting.handled) {
      expect(greeting.buttons).toBeDefined();
      expect(greeting.pagination).toBeDefined();
      expect(greeting.pagination?.totalPages).toBeGreaterThan(1);
      expect(greeting.buttons?.length).toBe(6); // 5 items + Next
    }

    // Navigating to page 2 via callback data
    const page2 = await gate.intercept(tgTarget, 'onboard:page:2');
    expect(page2.handled).toBe(true);
    if (page2.handled) {
      expect(page2.pagination?.page).toBe(2);
      expect(page2.buttons?.some((b) => b.data.includes('onboard:page:1'))).toBe(true);
    }
  });

  it('supports numbered options on plain text channels (WhatsApp) and finishes with 37-locale skip', async () => {
    const projectRoot = makeTempRoot();
    const gate = new ChannelMeshOnboardingGate({ projectRoot });
    const waTarget = { platform: 'whatsapp', userId: 'wa-user-1', chatId: 'chat-wa-1' };

    // Initial greeting on WhatsApp has numbered menu in replies
    const greeting = await gate.intercept(waTarget, 'ola');
    expect(greeting.handled).toBe(true);
    if (greeting.handled) {
      expect(greeting.buttons).toBeUndefined();
      const reply = greeting.replies.join('\n');
      expect(reply).toContain('[1]');
      expect(reply).toContain('[0] Skip');
    }

    // Answering '2' picks Português
    const langReply = await gate.intercept(waTarget, '2');
    expect(langReply.handled).toBe(true);
    if (langReply.handled) {
      expect(langReply.completedNow).toBe(false);
      expect(langReply.replies.join('\n').toLowerCase()).toContain('language set: pt');
    }

    // Answering with pt-BR skip token 'pular' skips the remaining steps
    const skipReply = await gate.intercept(waTarget, 'pular');
    expect(skipReply.handled).toBe(true);
    if (skipReply.handled) {
      expect(skipReply.completedNow).toBe(true);
    }
  });
});
