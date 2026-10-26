import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CentralConversationDeliveryAdapter } from '../../../src/infrastructure/companion/adapters/CentralConversationDeliveryAdapter.js';
import type { CompanionBriefResult } from '../../../src/domain/channels/companion/contracts/CompanionBriefContracts.js';

function gateway(platform: string, configured: boolean) {
  return {
    platform,
    outboxDirectory: fs.mkdtempSync(path.join(os.tmpdir(), `zavorth-outbox-${platform}-`)),
    resolveConfigured: () => configured,
  };
}

const brief: CompanionBriefResult = {
  briefId: 'b1', generatedAt: '2026-10-24T08:00:00.000Z', factsCount: 2, redactedText: 'linha 1\nlinha 2',
  facts: [], deliveryTargets: [], ok: true, llmUsed: false, warnings: [],
};

describe('CentralConversationDeliveryAdapter', () => {
  test('enqueues a brief envelope in every CONFIGURED channel gateway outbox', async () => {
    const g1 = gateway('telegram', true);
    const g2 = gateway('discord', true);
    const g3 = gateway('whatsapp', false);
    const adapter = new CentralConversationDeliveryAdapter({ registry: { listGateways: () => [g1, g2, g3] } });

    const result = await adapter.deliver(brief, 'ignored-hint');

    expect(result.delivered).toBe(true);
    expect(result.channel).toBe('telegram+discord');
    for (const g of [g1, g2]) {
      const files = fs.readdirSync(g.outboxDirectory).filter((f) => f.endsWith('.json'));
      expect(files).toHaveLength(1);
      const envelope = JSON.parse(fs.readFileSync(path.join(g.outboxDirectory, files[0]), 'utf8'));
      expect(envelope.platform).toBeTruthy();
      expect(envelope.message).toContain('Daily Brief (2 itens)');
      expect(envelope.recipients).toEqual([]);
    }
    expect(fs.readdirSync(g3.outboxDirectory)).toHaveLength(0);
  });

  test('no configured channel fails loudly, never silently', async () => {
    const adapter = new CentralConversationDeliveryAdapter({ registry: { listGateways: () => [gateway('telegram', false)] } });
    await expect(adapter.deliver(brief, 'x')).rejects.toThrow(/NO_CONFIGURED_CHANNEL/);
  });

  test('ask notifications ride the same central path', async () => {
    const g = gateway('telegram', true);
    const adapter = new CentralConversationDeliveryAdapter({ registry: { listGateways: () => [g] } });

    const result = await adapter.deliverNotification('⚠️ O Companion precisa da tua decisão: X');

    expect(result.delivered).toBe(true);
    const files = fs.readdirSync(g.outboxDirectory).filter((f) => f.endsWith('.json'));
    const envelope = JSON.parse(fs.readFileSync(path.join(g.outboxDirectory, files[0]), 'utf8'));
    expect(envelope.message).toContain('decisão: X');
  });
});
