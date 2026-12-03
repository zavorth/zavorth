import { describe, expect, it } from '@jest/globals';
import { localizeChannelsForLocale } from '../../../src/application/services/UnifiedOnboardingCatalogService.js';
import type { UnifiedOnboardingChannelCatalogItem } from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/onboardingTypes.js';

function makeChannelItem(
  overrides: Partial<UnifiedOnboardingChannelCatalogItem> = {},
): UnifiedOnboardingChannelCatalogItem {
  return {
    id: 'telegram',
    label: 'Telegram',
    aliases: [],
    summary: 'Telegram bot integration',
    description: 'Connect your Telegram bot.',
    hasManifest: true,
    supportLevel: 'official',
    category: 'remote',
    tags: [],
    capabilities: [],
    defaultMode: 'managed',
    safetyNotes: [],
    goodFor: [],
    onboardingQuestions: [],
    ...overrides,
  };
}

describe('localizeChannelsForLocale', () => {
  it('normalizes missing requirementLabels to an empty array', async () => {
    const channel = makeChannelItem();
    delete channel.requirementLabels;

    const localized = await localizeChannelsForLocale([channel], 'pt-BR');

    expect(localized).toHaveLength(1);
    expect(localized[0]?.requirementLabels).toEqual([]);
  });

  it('preserves empty requirementLabels as an empty array', async () => {
    const channel = makeChannelItem({ requirementLabels: [] });

    const localized = await localizeChannelsForLocale([channel], 'pt-BR');

    expect(localized).toHaveLength(1);
    expect(localized[0]?.requirementLabels).toEqual([]);
  });

  it('preserves and resolves valid requirementLabels entries', async () => {
    const channel = makeChannelItem({ requirementLabels: ['Bot Token', ''] });

    const localized = await localizeChannelsForLocale([channel], 'pt-BR');

    expect(localized).toHaveLength(1);
    expect(localized[0]?.requirementLabels).toHaveLength(2);
    expect(localized[0]?.requirementLabels?.[1]).toBe('');
  });

  it('returns channels unchanged for English locale even when requirementLabels is missing', async () => {
    const channel = makeChannelItem();
    delete channel.requirementLabels;

    const localized = await localizeChannelsForLocale([channel], 'en');

    expect(localized).toEqual([channel]);
  });
});
