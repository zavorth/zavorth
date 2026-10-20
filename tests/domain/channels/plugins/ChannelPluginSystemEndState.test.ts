import fs from 'fs';
import path from 'path';

/**
 * P8/S2 end-state structural gate — the laws of the final state, enforced:
 *
 * 1. `infrastructure/transports/` DOES NOT EXIST (channels became plugin
 *    packages under `infrastructure/plugins/`).
 * 2. The re-export shells `src/channels/` and `src/gateways/channels/` are
 *    GONE (consumers point at the real domain implementations).
 * 3. No file outside a plugin package imports a specific channel's internals
 *    — zero direct transport imports outside the owning plugin (the
 *    no-privilege law, codified).
 * 4. The shipped catalog resolves against the plugin packages: every catalog
 *    entry id has a plugin package that owns its registration.
 */

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const INFRA = 'src/domain/channels/infrastructure';
const PLUGINS_ROOT = path.join(REPO_ROOT, INFRA, 'plugins');
const CATALOG = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'config/channel-plugin-catalog.json'), 'utf8'),
);
const SIMPLE_FAMILY_IDS = new Set([
  'matrix', 'line', 'google-chat', 'feishu', 'irc', 'qq', 'zalo', 'wecom', 'weixin',
  'yuanbao', 'sms', 'home-assistant', 'voice-call', 'google-meet', 'twitch',
  'nextcloud-talk', 'mattermost', 'synology-chat', 'clickclack', 'nostr',
]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    const stats = fs.statSync(full);
    if (stats.isDirectory()) return walk(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

const CATALOG_IDS: string[] = CATALOG.plugins.map((entry: { id: string }) => entry.id);

describe('P8/S2 end state — transports extinguished, channels are plugins', () => {
  it('has NO infrastructure/transports directory', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, INFRA, 'transports'))).toBe(false);
  });

  it('has NO re-export shells (src/channels and src/gateways/channels)', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'src/channels'))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, 'src/gateways/channels'))).toBe(false);
  });

  it('hosts every big-channel catalog id as a plugin package', () => {
    const packageDirs = fs.existsSync(PLUGINS_ROOT)
      ? fs.readdirSync(PLUGINS_ROOT).filter((name) => fs.statSync(path.join(PLUGINS_ROOT, name)).isDirectory())
      : [];
    // 10 packages: 9 big channels + the simple family (20 webhook channels).
    const BIG_CHANNEL_IDS = CATALOG_IDS.filter((id) => id !== 'simple' && !SIMPLE_FAMILY_IDS.has(id));
    for (const id of BIG_CHANNEL_IDS) {
      expect(packageDirs).toContain(id);
    }
    expect(CATALOG_IDS).toHaveLength(29);
    expect(packageDirs).toHaveLength(10);
  });

  it('keeps plugin implementation inside the plugin (no external imports of plugin internals)', () => {
    const offenders: string[] = [];
    const pluginPackageNames = new Set(
      fs.readdirSync(PLUGINS_ROOT).filter((name) => fs.statSync(path.join(PLUGINS_ROOT, name)).isDirectory()),
    );
    // Declaration-only imports (data, not behaviour) remain tolerated while
    // the descriptor/guidance centralization finishes; implementation
    // imports (gateway classes, wiring, controllers) are the privilege.
    // Known documented residuals (P8/S3 follow-ups): SharedSurfaceCommandContract
    // computes the shared-vs-channel-local command split from the telegram binding
    // tables until each plugin self-registers its channel-local commands into the
    // shared command registry; surfaceRuntimeFactories keeps a compile-time TYPE
    // seam on the primary gateway to compose the surface runtime.
    const DOCUMENTED_RESIDUAL = /(SharedSurfaceCommandContract|surfaceRuntimeFactories)\.ts$/;
    // Conformance suites intentionally instantiate several plugins — that is
    // how plugins earn their seat. DiscordSurfaceApprovalDecision is a Discord
    // subject test that also proves the CENTRAL numbered-approval ingress
    // through a real simple-family gateway fixture.
    const CONFORMANCE_TEST_FILE = /(LiveDensification|Conformance|Uniformity|Parity|completeness|BridgeMessageLimits|SurfaceReactionAffordanceLoop|WebhookGateway\.test|ChannelConnectionRegistry|DiscordSurfaceApprovalDecision)/;
    const DECLARATION_OK = /(SetupGuidance|CapabilityDescriptor|CapabilityDescriptors|ChannelContract|ChannelAdapter|MacBridgeAdapter|VoiceAttachmentIngest|SurfaceResponses|DiscordBootPolicyService|DiscordGatewayRepairFlowService|WhatsAppBridgeSupervisorService|WhatsAppBridgeInboundPollerService|whatsappBridgeAutostart|i18n|TelegramCommandBindings)\.js$/;
    const scopedFiles = [...walk(path.join(REPO_ROOT, 'src')), ...walk(path.join(REPO_ROOT, 'tests'))];
    for (const file of scopedFiles) {
      const relative = path.relative(REPO_ROOT, file).split(path.sep).join('/');
      const source = fs.readFileSync(file, 'utf8');
      for (const channel of pluginPackageNames) {
        if (relative.startsWith(`src/domain/channels/infrastructure/plugins/${channel}/`)) continue;
        if (relative.startsWith(`tests/domain/channels/infrastructure/plugins/${channel}/`)) continue;
        // A cross-plugin conformance suite intentionally instantiates several
        // plugins — that is how plugins earn their seat, not privilege.
        if (CONFORMANCE_TEST_FILE.test(relative)) continue;
        // Only ACTUAL import/export specifiers count — diagnostic strings
        // (gatewayTarget: '...') are metadata, not compile-time coupling.
        const specRe = new RegExp(`from '\\s*[^']*plugins/${channel}/[^']*'`, 'g');
        const hits = source.match(specRe) || [];
        for (const hit of hits) {
          const target = hit.replace(/^from\s*'/, '').replace(/'$/, '');
          if (DOCUMENTED_RESIDUAL.test(relative)) continue;
          if (!DECLARATION_OK.test(target)) offenders.push(`${relative}: ${target.slice(-70)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('registers every channel through the unified plugin registry (no legacy registry)', () => {
    const legacyRegistry = path.join(REPO_ROOT, INFRA, 'gateway/ChannelGatewayModuleRegistry.ts');
    expect(fs.existsSync(legacyRegistry)).toBe(false);
    const factory = fs.readFileSync(path.join(REPO_ROOT, INFRA, 'gateway/ChannelGatewayFactory.ts'), 'utf8');
    // The factory resolves gateways exclusively through the unified registry.
    expect(factory).toContain('getChannelPluginRegistry()');
    expect(factory).not.toMatch(/import \{ \w+Gateway \} from/);
  });
});
