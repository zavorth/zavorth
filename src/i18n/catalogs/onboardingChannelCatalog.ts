import { resolveLocaleTag, type SupportedLocale } from '../localization/localeContracts.js';
import { channelTranslations as af } from './onboardingChannels/af.js';
import { channelTranslations as ar } from './onboardingChannels/ar.js';
import { channelTranslations as bg } from './onboardingChannels/bg.js';
import { channelTranslations as bn } from './onboardingChannels/bn.js';
import { channelTranslations as cs } from './onboardingChannels/cs.js';
import { channelTranslations as da } from './onboardingChannels/da.js';
import { channelTranslations as de } from './onboardingChannels/de.js';
import { channelTranslations as el } from './onboardingChannels/el.js';
import { channelTranslations as es } from './onboardingChannels/es.js';
import { channelTranslations as fa } from './onboardingChannels/fa.js';
import { channelTranslations as fi } from './onboardingChannels/fi.js';
import { channelTranslations as fil } from './onboardingChannels/fil.js';
import { channelTranslations as fr } from './onboardingChannels/fr.js';
import { channelTranslations as ga } from './onboardingChannels/ga.js';
import { channelTranslations as he } from './onboardingChannels/he.js';
import { channelTranslations as hi } from './onboardingChannels/hi.js';
import { channelTranslations as hu } from './onboardingChannels/hu.js';
import { channelTranslations as id } from './onboardingChannels/id.js';
import { channelTranslations as it } from './onboardingChannels/it.js';
import { channelTranslations as ja } from './onboardingChannels/ja.js';
import { channelTranslations as ko } from './onboardingChannels/ko.js';
import { channelTranslations as ms } from './onboardingChannels/ms.js';
import { channelTranslations as nl } from './onboardingChannels/nl.js';
import { channelTranslations as no } from './onboardingChannels/no.js';
import { channelTranslations as pl } from './onboardingChannels/pl.js';
import { channelTranslations as pt } from './onboardingChannels/pt.js';
import { channelTranslations as ro } from './onboardingChannels/ro.js';
import { channelTranslations as ru } from './onboardingChannels/ru.js';
import { channelTranslations as sk } from './onboardingChannels/sk.js';
import { channelTranslations as sv } from './onboardingChannels/sv.js';
import { channelTranslations as th } from './onboardingChannels/th.js';
import { channelTranslations as tr } from './onboardingChannels/tr.js';
import { channelTranslations as uk } from './onboardingChannels/uk.js';
import { channelTranslations as vi } from './onboardingChannels/vi.js';
import { channelTranslations as zh } from './onboardingChannels/zh.js';
import { channelTranslations as zhHant } from './onboardingChannels/zh-hant.js';

export type ChannelCatalogLocaleMap = Partial<Record<SupportedLocale, Readonly<Record<string, string>>>>;

/**
 * Shipped 37-locale translations for channel manifest summaries, descriptions,
 * and non-secret requirement labels, keyed by canonical English source text.
 * Unknown or newly registered plugin channel strings fall through to
 * `ZavorthOnDemandTranslationService` at runtime.
 */
export const ONBOARDING_CHANNEL_TRANSLATIONS: ChannelCatalogLocaleMap = {
  af,
  ar,
  bg,
  bn,
  cs,
  da,
  de,
  el,
  es,
  fa,
  fi,
  fr,
  ga,
  he,
  hi,
  hu,
  id,
  it,
  ja,
  ko,
  ms,
  nl,
  no,
  phi: fil,
  pl,
  pt,
  ro,
  ru,
  sk,
  sv,
  th,
  tr,
  uk,
  vi,
  zh,
  'zh-hant': zhHant,
};

export function resolveOnboardingCatalogLocale(input?: string | null): SupportedLocale {
  const resolved = resolveLocaleTag(input ?? '');
  return resolved ?? 'en';
}

export function getShippedChannelTranslation(locale: SupportedLocale, englishText: string): string | null {
  if (!englishText || locale === 'en') {
    return englishText || null;
  }
  const translated = ONBOARDING_CHANNEL_TRANSLATIONS[locale]?.[englishText];
  return typeof translated === 'string' && translated.trim().length > 0 ? translated.trim() : null;
}
