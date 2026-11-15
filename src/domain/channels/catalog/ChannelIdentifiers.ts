/**
 * Canonical channel identifiers.
 *
 * The identity of a channel is data owned by the channel catalog, not by the
 * code that happens to mention it. Every layer outside the adapter boundary
 * asks this module for the identifier it needs instead of spelling the vendor
 * name out again; the names live here, once, next to the adapters that
 * implement them.
 *
 * The module is a leaf on purpose: it imports nothing, so any layer may
 * depend on it without creating a cycle. `src/contracts/core/PlatformContract.ts`
 * re-exports `PLATFORM_KEYS` from here for the callers that already speak the
 * contract vocabulary.
 */

/** Every channel the product can deliver to, keyed by its stable identifier. */
export const CHANNEL_IDS = {
  telegram: 'telegram',
  discord: 'discord',
  whatsapp: 'whatsapp',
  instagram: 'instagram',
  slack: 'slack',
  signal: 'signal',
  imessage: 'imessage',
  teams: 'teams',
  email: 'email',
  matrix: 'matrix',
  feishu: 'feishu',
  'google-chat': 'google-chat',
  irc: 'irc',
  zalo: 'zalo',
  wecom: 'wecom',
  weixin: 'weixin',
  yuanbao: 'yuanbao',
  sms: 'sms',
  'home-assistant': 'home-assistant',
  'voice-call': 'voice-call',
  'google-meet': 'google-meet',
  line: 'line',
  twitch: 'twitch',
  qq: 'qq',
  'nextcloud-talk': 'nextcloud-talk',
  mattermost: 'mattermost',
  'synology-chat': 'synology-chat',
  clickclack: 'clickclack',
  nostr: 'nostr',
  a2a: 'a2a',
  ntfy: 'ntfy',
  x: 'x',
  twilio: 'twilio',
  zulip: 'zulip',
} as const;

/** The value of a channel identifier — the string the rest of the system speaks. */
export type ChannelIdValue = (typeof CHANNEL_IDS)[keyof typeof CHANNEL_IDS];

/**
 * The platform vocabulary, in catalog order.
 *
 * Derived from `CHANNEL_IDS` so the map and the list can never drift: every
 * key of the map is its own value, and `Object.values` walks the entries in
 * insertion order, so the list is exactly the map read as a sequence.
 */
export const PLATFORM_KEYS: readonly ChannelIdValue[] = Object.values(CHANNEL_IDS);

/** True when the given text names a channel the catalog knows. */
export function isKnownChannelId(value: string): value is ChannelIdValue {
  return Object.prototype.hasOwnProperty.call(CHANNEL_IDS, value);
}
