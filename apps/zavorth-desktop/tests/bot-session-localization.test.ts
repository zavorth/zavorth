import { afterEach, describe, expect, it } from 'vitest';
import { createTranslator, DICTIONARIES, type BotSummary } from '@zavorth/ui';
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
  it('builds the opening message from the active locale catalog', () => {
    setFeatureFlag('FEAT_REAL_BOTS', false);
    legacyBotsStore.set([bot]);
    botSessionsStore.set([]);
    localeStore.set('it');

    const sessionId = ensureBotSession(bot.id);
    const content = botSessionsStore.get().find((session) => session.id === sessionId)?.messages[0]?.content;
    const translate = createTranslator('it', DICTIONARIES.it);
    const expected = [
      translate('bots.chat.greeting', { name: bot.name }),
      `${bot.role}.`,
      translate('bots.chat.howCanIHelp'),
    ].join('\n\n');

    expect(content).toBe(expected);
  });
});
