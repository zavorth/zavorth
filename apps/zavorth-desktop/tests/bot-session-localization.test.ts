import { afterEach, describe, expect, it } from 'vitest';
import type { BotSummary } from '@zavorth/ui';
import { resetFeatureFlags, setFeatureFlag } from '../src/core/gateway/FeatureFlags';
import { localeStore } from '../src/core/i18n/LocaleBus';
import {
  botSessionsStore,
  ensureBotSession,
  legacyBotsStore,
} from '../src/core/session/SessionBus';

const bot: BotSummary = {
  id: 'localized-test-agent',
  name: 'Localized Test Agent',
  role: 'Runtime-backed test role',
  avatar: 'sparkles',
  composition: 'specialist',
  isolationMode: 'direct',
  presence: 'idle',
  look: 'face',
  shape: 'diamond',
};

afterEach(() => {
  resetFeatureFlags();
  localeStore.set('en');
  legacyBotsStore.set([]);
  botSessionsStore.set([]);
});

describe('bot session localization', () => {
  it('creates an empty bot session bound to the bot identity without synthetic opening chatter', () => {
    setFeatureFlag('FEAT_REAL_BOTS', false);
    legacyBotsStore.set([bot]);
    botSessionsStore.set([]);
    localeStore.set('it');

    const sessionId = ensureBotSession(bot.id);
    const session = botSessionsStore.get().find((entry) => entry.id === sessionId);
    expect(session).toBeDefined();
    expect(session?.title).toBe(bot.name);
    expect(session?.messages).toEqual([]);
  });
});
