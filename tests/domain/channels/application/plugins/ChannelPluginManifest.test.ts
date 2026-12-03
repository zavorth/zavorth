import {
  parseChannelPluginManifest,
  channelPluginManifestSchema,
} from '../../../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';

const validManifest = {
  id: 'telegram',
  label: 'Telegram',
  manifestVersion: 1,
  // Fail-closed default: a plugin is never advertised as fully live unless it
  // says so explicitly.
  readinessLevel: 'partial-live',
  capabilities: {
    sendMessage: true,
    editMessages: true,
    reactToMessages: true,
    interactiveApprovals: true,
    mediaAttachments: true,
    webhookIngress: false,
    sessionManagement: true,
  },
  limits: { maxMessageLength: 4096 },
  credentials: [{ name: 'bot token', envRef: 'TELEGRAM_BOT_TOKEN', required: true }],
};

describe('ChannelPluginManifest (P8/S0 fail-closed contract)', () => {
  it('parses a valid manifest and applies the credentials default', () => {
    const { credentials, ...rest } = validManifest;
    const parsed = parseChannelPluginManifest(rest);
    expect(parsed.id).toBe('telegram');
    expect(parsed.credentials).toEqual([]);
  });

  it('round-trips a fully populated manifest', () => {
    const parsed = parseChannelPluginManifest(validManifest);
    expect(parsed).toEqual(validManifest);
  });

  it('defaults readinessLevel to partial-live when omitted', () => {
    const { readinessLevel, ...withoutReadiness } = validManifest;
    expect(readinessLevel).toBe('partial-live');
    expect(parseChannelPluginManifest(withoutReadiness).readinessLevel).toBe('partial-live');
  });

  it('rejects an unknown root key (strict object)', () => {
    expect(() => parseChannelPluginManifest({ ...validManifest, sneaky: true }))
      .toThrow(/Invalid channel plugin manifest/);
  });

  it('rejects an unknown capability key (honest capability set)', () => {
    const inflated = {
      ...validManifest,
      capabilities: { ...validManifest.capabilities, quantumEntanglement: true },
    };
    expect(() => parseChannelPluginManifest(inflated)).toThrow(/capabilities/);
  });

  it('rejects a malformed plugin id', () => {
    expect(() => parseChannelPluginManifest({ ...validManifest, id: 'Telegram Prime' }))
      .toThrow(/lowercase slug/);
    expect(() => parseChannelPluginManifest({ ...validManifest, id: '' })).toThrow();
  });

  it('rejects a non-boolean capability flag', () => {
    const bad = { ...validManifest, capabilities: { ...validManifest.capabilities, sendMessage: 'yes' } };
    expect(() => parseChannelPluginManifest(bad)).toThrow(/sendMessage/);
  });

  it('rejects a non-positive maxMessageLength', () => {
    const bad = { ...validManifest, limits: { maxMessageLength: 0 } };
    expect(() => parseChannelPluginManifest(bad)).toThrow();
  });

  it('rejects a credential without an envRef', () => {
    const bad = { ...validManifest, credentials: [{ name: 'token', required: true }] };
    expect(() => parseChannelPluginManifest(bad)).toThrow(/envRef/);
  });

  it('caps the credential list (max 32)', () => {
    const credentials = Array.from({ length: 33 }, (_, index) => ({
      name: `cred-${index}`,
      envRef: `CRED_${index}`,
      required: false,
    }));
    expect(() => parseChannelPluginManifest({ ...validManifest, credentials })).toThrow();
  });

  it('exposes the strict zod schema for direct validation consumers', () => {
    expect(channelPluginManifestSchema.safeParse(validManifest).success).toBe(true);
  });
});
