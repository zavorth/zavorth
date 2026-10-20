import fs from 'fs';
import path from 'path';

/**
 * P8/S0 structural gate — the generic boot layer names ZERO channels.
 *
 * These two files ARE the generic bootstrap after S0 (the telegram-named
 * bootstrap file was deleted). If a channel name reappears here, a privileged
 * channel is being reintroduced and this test fails — the "no privilege"
 * law enforced at every test run, not by hope.
 */

const REPO_ROOT = path.resolve(__dirname, '../..');

const GENERIC_BOOT_FILES = [
  'src/bootstrap/bootstrapChannelSurface.ts',
  'src/bootstrap/bootstrapChannelGateways.ts',
];

// The transport families registered by the scan loader (big transports +
// the simple webhook family). Any appearance of these names in the generic
// boot layer is a special-case regression.
const CHANNEL_NAMES = [
  'telegram',
  'discord',
  'whatsapp',
  'instagram',
  'slack',
  'signal',
  'imessage',
  'teams',
  'email',
  'matrix',
  'line',
  'google-chat',
  'feishu',
  'irc',
  'qq',
  'zalo',
  'wecom',
  'weixin',
  'yuanbao',
  'sms',
  'home-assistant',
  'voice-call',
  'google-meet',
  'twitch',
  'nextcloud-talk',
  'mattermost',
  'synology-chat',
  'clickclack',
  'nostr',
];

describe('generic channel boot (P8/S0 — zero channel names in the boot layer)', () => {
  for (const relativeFile of GENERIC_BOOT_FILES) {
    it(`keeps "${relativeFile}" free of channel names`, () => {
      const source = fs.readFileSync(path.join(REPO_ROOT, relativeFile), 'utf8');
      const offenders = CHANNEL_NAMES.filter((name) => {
        const pattern = new RegExp(`['"\`.\\/]${name}['"\`./]|\\b${name.replace(/-/g, '\\-')}\\b`, 'i');
        return pattern.test(source);
      });
      expect(offenders).toEqual([]);
    });
  }

  it('resolves the primary control surface through the declarative catalog', () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, 'src/bootstrap/bootstrapChannelSurface.ts'),
      'utf8',
    );
    expect(source).toContain('resolvePrimarySurfacePlugin');
    expect(source).toContain('loadChannelPluginCatalog');
    expect(source).toContain('readChannelPluginCatalogRaw');
  });
});
