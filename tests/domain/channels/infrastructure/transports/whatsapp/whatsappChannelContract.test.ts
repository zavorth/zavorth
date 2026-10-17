import path from 'node:path';
import {
  WHATSAPP_ENV_KEY_LIST,
  describeWhatsAppReadiness,
  isWhatsAppCloudApiMode,
  resolveWhatsAppAccessToken,
  resolveWhatsAppProviderMode,
  resolveWhatsAppSessionDir,
} from '../../../../../../src/domain/channels/infrastructure/transports/whatsapp/whatsappChannelContract.js';
import { whatsappDescriptor } from '../../../../../../src/domain/channels/infrastructure/transports/channelDescriptorCatalog.js';

/**
 * Locks the canonical WhatsApp env contract: one source of truth for env
 * keys, provider modes, session defaults, and readiness. Before this
 * contract, seven copies disagreed (bridge-only readiness, two mode
 * selectors with different names and values, three different session
 * directories, four token aliases).
 */
describe('whatsappChannelContract', () => {
  it('locks the canonical env key list (no legacy aliases leak into it)', () => {
    expect([...WHATSAPP_ENV_KEY_LIST].sort()).toEqual([
      'WHATSAPP_ENABLED',
      'WHATSAPP_PROVIDER',
      'WHATSAPP_BOT_TOKEN',
      'WHATSAPP_CLOUD_API_VERSION',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
      'WHATSAPP_ALLOWED_CHAT_IDS',
      'WHATSAPP_SESSION_DIR',
      'WHATSAPP_OUTBOX_DIR',
      'WHATSAPP_STATUS_FILE',
    ].sort());
  });

  it('resolves the provider mode from the canonical key and the legacy selector', () => {
    expect(resolveWhatsAppProviderMode({ WHATSAPP_PROVIDER: 'cloud-api' })).toBe('cloud-api');
    expect(resolveWhatsAppProviderMode({ WHATSAPP_PROVIDER: 'baileys' })).toBe('baileys');
    expect(resolveWhatsAppProviderMode({ WHATSAPP_MODE: 'cloud_api' })).toBe('cloud-api');
    expect(resolveWhatsAppProviderMode({ WHATSAPP_MODE: 'anything-else' })).toBeNull();
    expect(resolveWhatsAppProviderMode({})).toBeNull();
    expect(isWhatsAppCloudApiMode({ WHATSAPP_MODE: 'cloud_api' })).toBe(true);
    expect(isWhatsAppCloudApiMode({ WHATSAPP_PROVIDER: 'baileys' })).toBe(false);
  });

  it('resolves the session dir with canonical-first precedence and one default', () => {
    expect(resolveWhatsAppSessionDir({ WHATSAPP_SESSION_DIR: 'a', WHATSAPP_SESSION_PATH: 'b' }))
      .toBe(resolveWhatsAppSessionDir({ WHATSAPP_SESSION_DIR: 'a' }));
    expect(resolveWhatsAppSessionDir({ WHATSAPP_SESSION_PATH: 'legacy' }, '/proj'))
      .toBe(path.resolve('legacy'));
    expect(resolveWhatsAppSessionDir({ WHATSAPP_SESSION_DIR: 'custom' }))
      .toBe(path.resolve('custom'));
    expect(resolveWhatsAppSessionDir({}, '/proj'))
      .toBe(path.resolve('/proj', 'data', 'whatsapp-session'));
  });

  it('resolves the access token canonical-first across the legacy alias family', () => {
    expect(resolveWhatsAppAccessToken({ WHATSAPP_ACCESS_TOKEN: 'primary', WHATSAPP_TOKEN: 'legacy' })).toBe('primary');
    expect(resolveWhatsAppAccessToken({ WHATSAPP_TOKEN: 'legacy' })).toBe('legacy');
    expect(resolveWhatsAppAccessToken({ WHATSAPP_CLOUD_TOKEN: 'cloud' })).toBe('cloud');
    expect(resolveWhatsAppAccessToken({ META_WHATSAPP_TOKEN: 'meta' })).toBe('meta');
    expect(resolveWhatsAppAccessToken({})).toBe('');
  });

  it('describes readiness across every supported mode', () => {
    expect(describeWhatsAppReadiness({
      WHATSAPP_PROVIDER: 'cloud-api',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_ACCESS_TOKEN: 'tok',
    })).toMatchObject({ ready: true, mode: 'live' });

    expect(describeWhatsAppReadiness({ WHATSAPP_PROVIDER: 'cloud-api' }))
      .toMatchObject({ ready: false, mode: 'degraded' });

    expect(describeWhatsAppReadiness({ WHATSAPP_PROVIDER: 'baileys', WHATSAPP_SESSION_DIR: 's' }))
      .toMatchObject({ ready: true, mode: 'live' });

    expect(describeWhatsAppReadiness({ WHATSAPP_PROVIDER: 'baileys' }))
      .toMatchObject({ ready: false, mode: 'degraded' });

    expect(describeWhatsAppReadiness({ WHATSAPP_BRIDGE_URL: 'http://bridge' }))
      .toMatchObject({ ready: true, mode: 'live' });

    expect(describeWhatsAppReadiness({}))
      .toMatchObject({ ready: false, mode: 'unavailable' });
  });

  it('lets the surface descriptor see Baileys and Cloud API modes, not just the bridge', () => {
    const probe = whatsappDescriptor.probeReadiness!;
    expect(probe({ WHATSAPP_PROVIDER: 'baileys', WHATSAPP_SESSION_DIR: 's' }))
      .toMatchObject({ ready: true, status: 'pass', mode: 'live' });
    expect(probe({
      WHATSAPP_MODE: 'cloud_api',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_TOKEN: 'legacy-token',
    })).toMatchObject({ ready: true, status: 'pass', mode: 'live' });
    expect(probe({ WHATSAPP_BRIDGE_URL: 'http://bridge' }))
      .toMatchObject({ ready: true, mode: 'live' });
    expect(probe({})).toMatchObject({ ready: false, mode: 'unavailable' });
  });
});
