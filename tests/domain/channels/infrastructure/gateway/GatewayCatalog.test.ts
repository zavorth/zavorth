
import fs from 'fs';
import path from 'path';
import { ChannelGatewayFactory } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory';
import { getChannelPluginRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { loadChannelGatewayModules } from '../../../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { PLATFORM_KEYS } from '../../../../../src/contracts/core/PlatformContract.js';

beforeAll(async () => {
  await loadChannelGatewayModules({ force: true });
});


const GATEWAYS_DIR = path.resolve(__dirname, '../../../../../src/gateways');
const ADAPTERS_DIR = path.resolve(__dirname, '../../../../../src/adapters/channels');
const CHANNEL_ADAPTERS_DIR = ADAPTERS_DIR;
// M3 consolidation: channel contracts/policies/gateways moved under the canonical domain.
const DOMAIN_CHANNELS_DIR = path.resolve(__dirname, '../../../../../src/domain/channels');
const CHANNEL_CONTRACTS_DIR = path.join(DOMAIN_CHANNELS_DIR, 'domain/contracts');
const CHANNEL_POLICIES_DIR = path.join(DOMAIN_CHANNELS_DIR, 'application/policies');
const CHANNEL_GATEWAYS_DIR = path.join(DOMAIN_CHANNELS_DIR, 'infrastructure/transports');
const DOMAIN_GATEWAY_DIR = path.join(DOMAIN_CHANNELS_DIR, 'infrastructure/gateway');
// P8/S2: vendor gateway classes moved into the channel plugin folders; the old
// `src/gateways` tree was retired. Keep only the shared gateway infrastructure
// that still lives outside the channel domain.
const LEGACY_GATEWAY_SRC_DIR = path.resolve(
  __dirname,
  '../../../../../src/infrastructure/gateway/src/gateways',
);
const PLUGIN_GATEWAYS_DIR = path.join(DOMAIN_CHANNELS_DIR, 'infrastructure/plugins');

let pluginGatewayIndex: Map<string, string> | null = null;

/** Lazily indexes plugin gateway files by basename so resolvers stay cheap. */
function getPluginGatewayIndex(): Map<string, string> {
  if (pluginGatewayIndex) {
    return pluginGatewayIndex;
  }
  const index = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && !index.has(entry.name)) {
        index.set(entry.name, full);
      }
    }
  };
  if (fs.existsSync(PLUGIN_GATEWAYS_DIR)) {
    walk(PLUGIN_GATEWAYS_DIR);
  }
  pluginGatewayIndex = index;
  return index;
}

function resolveGatewayPath(filename: string): string {
  // Moved channel gateway roots live in the domain (forwarders remain at the legacy paths).
  const domainGateway = path.join(DOMAIN_GATEWAY_DIR, filename);
  if (fs.existsSync(domainGateway)) return domainGateway;
  const direct = path.join(GATEWAYS_DIR, filename);
  if (fs.existsSync(direct)) return direct;
  const legacyGateway = path.join(LEGACY_GATEWAY_SRC_DIR, filename);
  if (fs.existsSync(legacyGateway)) return legacyGateway;
  const pluginGateway = getPluginGatewayIndex().get(filename);
  if (pluginGateway) return pluginGateway;
  return direct;
}

function readGatewayFile(filename: string): string {
  return fs.readFileSync(resolveGatewayPath(filename), 'utf-8');
}

function gatewayFileExists(filename: string): boolean {
  return fs.existsSync(resolveGatewayPath(filename));
}

const GATEWAY_FILES = [
  'ZaloGateway.ts',
  'YuanbaoGateway.ts',
  'WhatsAppGateway.ts',
  'WeixinGateway.ts',
  'WebhookGateway.ts',
  'WeComGateway.ts',
  'VoiceCallGateway.ts',
  'TwitchGateway.ts',
  'TelegramGateway.ts',
  'TeamsGateway.ts',
  'SynologyChatGateway.ts',
  'SmsGateway.ts',
  'SlackGateway.ts',
  'SignalGateway.ts',
  'QQGateway.ts',
  'NostrGateway.ts',
  'NextcloudTalkGateway.ts',
  'MattermostGateway.ts',
  'MatrixGateway.ts',
  'LineGateway.ts',
  'IrcGateway.ts',
  'InstagramGateway.ts',
  'IMessageGateway.ts',
  'HomeAssistantGateway.ts',
  'GoogleMeetGateway.ts',
  'GoogleChatGateway.ts',
  'GatewaySurfaceTemplate.ts',
  'FeishuGateway.ts',
  'EmailGateway.ts',
  'DiscordGatewayTypes.ts',
  'DiscordGatewayMessageHelpers.ts',
  'DiscordGateway.ts',
  'DiscordBridgeGateway.ts',
  'DiscordChannel.ts',
  'ClickClackGateway.ts',
  'ChannelGatewayFactory.ts',
  'ChannelGatewayBridge.ts',
  'ChannelGatewayRegistry.ts',
  'index.ts',
];

const STUB_GATEWAY_FILES: string[] = [];

// Phase C4.4: the dead discord-gateway block was incinerated; the catalog now
// tracks the canonical DiscordChannel transport instead of the four dead files.
const DISCORD_SUBDIR_FILES: string[] = [];

function resolveAdapterPath(filename: string): string {
  const direct = path.join(CHANNEL_ADAPTERS_DIR, filename);
  if (fs.existsSync(direct)) return direct;
  // Channel packs that stayed flat under the domain infrastructure layer.
  const domainAdapter = path.join(DOMAIN_CHANNELS_DIR, 'infrastructure/adapters', filename);
  if (fs.existsSync(domainAdapter)) return domainAdapter;
  const channelNames = ['telegram', 'discord', 'whatsapp', 'slack', 'signal', 'email', 'imessage', 'teams', 'instagram', 'matrix', 'irc', 'line', 'feishu', 'google-chat', 'qq', 'zalo', 'wecom', 'weixin', 'yuanbao', 'sms', 'home-assistant', 'voice-call', 'google-meet', 'twitch', 'nextcloud-talk', 'mattermost', 'synology-chat', 'nostr', 'clickclack', 'simple'];
  for (const ch of channelNames) {
    const candidate = path.join(CHANNEL_GATEWAYS_DIR, ch, filename);
    if (fs.existsSync(candidate)) return candidate;
  }
  const pluginAdapter = getPluginGatewayIndex().get(filename);
  if (pluginAdapter) return pluginAdapter;
  return direct;
}

const CHANNEL_ADAPTER_FILES = [
  'WhatsAppChannelPack.ts',
  'TeamsChannelAdapter.ts',
  'SlackChannelPack.ts',
  'SignalChannelAdapter.ts',
  'IMessageMacBridgeAdapter.ts',
  'EmailChannelAdapter.ts',
];

const CHANNEL_CONTRACT_FILES = ['ChannelMessageContract.ts'];
const CHANNEL_POLICY_FILES = ['ChannelPolicyManager.ts'];

const REGISTERED_GATEWAY_IDS = [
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
  'telegram',
  'discord',
  'slack',
  'whatsapp',
  'signal',
  'imessage',
  'teams',
  'email',
  'instagram',
];

const REGISTRY_ALIASES: Array<{ alias: string; target: string }> = [
  { alias: 'lark', target: 'feishu' },
  { alias: 'gchat', target: 'google-chat' },
  { alias: 'googlechat', target: 'google-chat' },
  { alias: 'microsoft-teams', target: 'teams' },
  { alias: 'msteams', target: 'teams' },
  { alias: 'wechat', target: 'weixin' },
  { alias: 'nc', target: 'nextcloud-talk' },
  { alias: 'nc-talk', target: 'nextcloud-talk' },
  { alias: 'qqbot', target: 'qq' },
  { alias: 'zlu', target: 'zalo' },
  { alias: 'yb', target: 'yuanbao' },
  { alias: 'tencent-yuanbao', target: 'yuanbao' },
  { alias: 'qywx', target: 'wecom' },
  { alias: 'wework', target: 'wecom' },
];

describe('Gateway file catalog', () => {
  it('domain channels directory exists', () => {
    expect(fs.existsSync(DOMAIN_CHANNELS_DIR)).toBe(true);
  });

  it('domain gateway directory exists', () => {
    expect(fs.existsSync(DOMAIN_GATEWAY_DIR)).toBe(true);
  });

  it('channel plugin directory exists', () => {
    expect(fs.existsSync(PLUGIN_GATEWAYS_DIR)).toBe(true);
  });

  it('discord canonical channel file exists', () => {
    expect(gatewayFileExists('DiscordChannel.ts')).toBe(true);
  });

    GATEWAY_FILES.forEach((filename) => {
    it(`gateway file exists: ${filename}`, () => {
      expect(gatewayFileExists(filename)).toBe(true);
    });
  });

  STUB_GATEWAY_FILES.forEach((filename) => {
    it(`stub gateway file exists: ${filename}`, () => {
      expect(gatewayFileExists(filename)).toBe(true);
    });
  });

  DISCORD_SUBDIR_FILES.forEach((filename) => {
    it(`discord subdir file exists: ${filename}`, () => {
      expect(gatewayFileExists(filename)).toBe(true);
    });
  });

  CHANNEL_ADAPTER_FILES.forEach((filename) => {
    it(`channel adapter file exists: ${filename}`, () => {
      expect(fs.existsSync(resolveAdapterPath(filename))).toBe(true);
    });
  });

  CHANNEL_CONTRACT_FILES.forEach((filename) => {
    it(`channel contract file exists: ${filename}`, () => {
      expect(fs.existsSync(path.join(CHANNEL_CONTRACTS_DIR, filename))).toBe(true);
    });
  });

  CHANNEL_POLICY_FILES.forEach((filename) => {
    it(`channel policy file exists: ${filename}`, () => {
      expect(fs.existsSync(path.join(CHANNEL_POLICIES_DIR, filename))).toBe(true);
    });
  });
});

describe('ChannelGatewayFactory structure', () => {
  const content = readGatewayFile('ChannelGatewayFactory.ts');

  it('exports ChannelGatewayFactory class', () => {
    expect(content).toMatch(/export\s+class\s+ChannelGatewayFactory/);
  });

  it('has static createGateway method', () => {
    expect(content).toMatch(/static\s+createGateway\s*\(/);
  });

  it('has static createAll method', () => {
    expect(content).toMatch(/static\s+createAll\s*\(/);
  });

  it('has static createConfigured method', () => {
    expect(content).toMatch(/static\s+createConfigured\s*\(/);
  });

  it('has static listSupportedChannelIds method', () => {
    expect(content).toMatch(/static\s+listSupportedChannelIds\s*\(/);
  });

  it('delegates registrations to the plugin registry', () => {
    expect(content).toMatch(/getChannelPluginRegistry\s*\(\s*\)/);
  });

  it('imports GatewayEventBus', () => {
    expect(content).toMatch(/import.*GatewayEventBus/);
  });

  it('imports ChannelPolicyManager', () => {
    expect(content).toMatch(/import.*ChannelPolicyManager/);
  });

  it('imports SecurityAuditLogger', () => {
    expect(content).toMatch(/import.*SecurityAuditLogger/);
  });

  it('imports ChannelGatewayRegistry', () => {
    expect(content).toMatch(/import.*ChannelGatewayRegistry/);
  });

  REGISTERED_GATEWAY_IDS.forEach((id) => {
    it(`registers gateway id: ${id}`, () => {
      // The platform contract is the single source of channel identity; the
      // plugin registry must be able to resolve every declared id.
      expect(PLATFORM_KEYS).toContain(id);
      expect(getChannelPluginRegistry().resolveChannelPlugin(id)).not.toBeNull();
    });
  });
});

describe('ChannelGatewayRegistry structure', () => {
  const content = readGatewayFile('ChannelGatewayRegistry.ts');

  it('exports ChannelGatewayRegistry class', () => {
    expect(content).toMatch(/export\s+class\s+ChannelGatewayRegistry/);
  });

  it('has registerGateway method', () => {
    expect(content).toMatch(/registerGateway\s*\(/);
  });

  it('has resolveGateway method', () => {
    expect(content).toMatch(/resolveGateway\s*\(/);
  });

  it('has listGateways method', () => {
    expect(content).toMatch(/listGateways\s*\(/);
  });

  it('has hasGateway method', () => {
    expect(content).toMatch(/hasGateway\s*\(/);
  });

  it('has size getter', () => {
    expect(content).toMatch(/get\s+size\s*\(\)/);
  });

  REGISTRY_ALIASES.forEach(({ alias, target }) => {
    it(`resolves alias "${alias}" to "${target}"`, () => {
      expect(content).toContain(alias);
      expect(content).toContain(target);
    });
  });
});

describe('ChannelGatewayBridge structure', () => {
  const content = readGatewayFile('ChannelGatewayBridge.ts');

  it('exports ChannelGatewayBridge class or function', () => {
    expect(content).toMatch(/export\s+(class|function|const)/);
  });
});

describe('Gateway registry exports', () => {
  const registryBarrel = readGatewayFile('transportsIndex.ts');

  it('exports WebhookGateway', () => {
    const content = readGatewayFile('WebhookGateway.ts');
    expect(content).toMatch(/export.*WebhookGateway/);
  });

  it('exports ChannelGatewayRegistry through the canonical barrel', () => {
    expect(registryBarrel).toMatch(/export[\s\S]*ChannelGatewayRegistry/);
  });

  it('exports ChannelGatewayFactory', () => {
    const content = readGatewayFile('ChannelGatewayFactory.ts');
    expect(content).toMatch(/export.*ChannelGatewayFactory/);
  });

  it('exports ChannelGatewayBridge', () => {
    const content = readGatewayFile('ChannelGatewayBridge.ts');
    expect(content).toMatch(/export.*ChannelGatewayBridge/);
  });

  it('keeps the static vendor barrel eliminated in favor of the registry', () => {
    // P8/S2: the monolithic `src/gateways/index.ts` vendor barrel was retired;
    // channels now resolve through ChannelGatewayRegistry descriptors.
    expect(registryBarrel).not.toMatch(/export\s+\*\s+from\s+['"].*(gateways|channels)/);
    expect(registryBarrel).toContain('ChannelGatewayRegistry');
  });

  const channelExports: Array<{ channel: string; className: string }> = [
    { channel: 'telegram', className: 'TelegramGateway' },
    { channel: 'discord', className: 'DiscordGateway' },
    { channel: 'slack', className: 'SlackGateway' },
    { channel: 'whatsapp', className: 'WhatsAppGateway' },
    { channel: 'signal', className: 'SignalGateway' },
    { channel: 'email', className: 'EmailGateway' },
    { channel: 'teams', className: 'TeamsGateway' },
    { channel: 'instagram', className: 'InstagramGateway' },
    { channel: 'simple', className: 'MatrixGateway' },
    { channel: 'imessage', className: 'IMessageGateway' },
  ];

  channelExports.forEach(({ channel, className }) => {
    it(`channel ${channel} exports ${className}`, () => {
      const channelModule = resolveGatewayPath(`${className}.ts`);
      expect(fs.existsSync(channelModule)).toBe(true);
      const channelContent = fs.readFileSync(channelModule, 'utf-8');
      expect(channelContent).toMatch(new RegExp(`export.*${className}`));
    });
  });
});

describe('Individual gateway files structure', () => {
  const mainGateways = [
    'TelegramGateway.ts',
    'DiscordGateway.ts',
    'SlackGateway.ts',
    'WhatsAppGateway.ts',
    'SignalGateway.ts',
    'EmailGateway.ts',
    'TeamsGateway.ts',
    'InstagramGateway.ts',
    'MatrixGateway.ts',
    'IMessageGateway.ts',
  ];

  mainGateways.forEach((filename) => {
    const content = readGatewayFile(filename);
    const className = filename.replace('.ts', '');

    it(`${className} exports a class`, () => {
      expect(content).toMatch(/export\s+class\s+/);
    });
  });
});

describe('WebhookGateway base structure', () => {
  const content = readGatewayFile('WebhookGateway.ts');

  it('exports WebhookGateway', () => {
    expect(content).toMatch(/export.*WebhookGateway/);
  });

  it('exports WebhookGatewayOptions type', () => {
    expect(content).toMatch(/export.*WebhookGatewayOptions/);
  });

  it('exports WebhookGatewayMode type', () => {
    expect(content).toMatch(/export.*WebhookGatewayMode/);
  });

  it('exports WebhookGatewayStatusSnapshot type', () => {
    expect(content).toMatch(/export.*WebhookGatewayStatusSnapshot/);
  });
});

describe('DiscordGateway types and helpers', () => {
  it('DiscordGatewayTypes.ts exports types', () => {
    const content = readGatewayFile('DiscordGatewayTypes.ts');
    expect(content).toMatch(/export\s+(type|interface)/);
  });

  it('DiscordGatewayMessageHelpers.ts exports helpers', () => {
    const content = readGatewayFile('DiscordGatewayMessageHelpers.ts');
    expect(content).toMatch(/export\s+(function|const|class)/);
  });
});

describe('GatewaySurfaceTemplate structure', () => {
  const content = readGatewayFile('GatewaySurfaceTemplate.ts');

  it('exports something', () => {
    expect(content).toMatch(/export\s+(class|function|const|type|interface)/);
  });
});

describe('Channel adapters structure', () => {
  CHANNEL_ADAPTER_FILES.forEach((filename) => {
    const content = fs.readFileSync(resolveAdapterPath(filename), 'utf-8');
    const adapterName = filename.replace('.ts', '');

    it(`${adapterName} exports a class or function`, () => {
      expect(content).toMatch(/export\s+(class|function|const)/);
    });
  });
});

describe('Channel contracts and policies', () => {
  it('ChannelMessageContract exports types', () => {
    const content = fs.readFileSync(path.join(CHANNEL_CONTRACTS_DIR, 'ChannelMessageContract.ts'), 'utf-8');
    expect(content).toMatch(/export\s+(type|interface)/);
  });

  it('ChannelPolicyManager exports a class', () => {
    const content = fs.readFileSync(path.join(CHANNEL_POLICIES_DIR, 'ChannelPolicyManager.ts'), 'utf-8');
    expect(content).toMatch(/export\s+class\s+ChannelPolicyManager/);
  });
});

describe('Channel adapter exports', () => {
  // Adapters are owned by their channel plugin folders now; there is no
  // domain-level barrel. Each contract is verified on the canonical file.
  it('exports SlackChannelAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('SlackChannelAdapter.ts'), 'utf-8')).toMatch(/export\s+class\s+SlackChannelAdapter/);
  });

  it('exports WhatsAppChannelAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('WhatsAppChannelAdapter.ts'), 'utf-8')).toMatch(/export\s+class\s+WhatsAppChannelAdapter/);
  });

  it('exports SignalChannelAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('SignalChannelAdapter.ts'), 'utf-8')).toMatch(/SignalChannelAdapter/);
  });

  it('exports IMessageMacBridgeAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('IMessageMacBridgeAdapter.ts'), 'utf-8')).toMatch(/IMessageMacBridgeAdapter/);
  });

  it('exports TeamsChannelAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('TeamsChannelAdapter.ts'), 'utf-8')).toMatch(/TeamsChannelAdapter/);
  });

  it('exports EmailChannelAdapter', () => {
    expect(fs.readFileSync(resolveAdapterPath('EmailChannelAdapter.ts'), 'utf-8')).toMatch(/EmailChannelAdapter/);
  });

  it('exports ChannelMessageContract', () => {
    expect(fs.readFileSync(path.join(CHANNEL_CONTRACTS_DIR, 'ChannelMessageContract.ts'), 'utf-8')).toMatch(/export\s+(type|interface)\s+CanonicalChannel(Inbound|Outbound)/);
  });

  it('exports ChannelPolicyManager', () => {
    expect(fs.readFileSync(path.join(CHANNEL_POLICIES_DIR, 'ChannelPolicyManager.ts'), 'utf-8')).toMatch(/ChannelPolicyManager/);
  });
});

describe('Stub gateway files', () => {
  STUB_GATEWAY_FILES.forEach((filename) => {
    const content = readGatewayFile(filename);

    it(`${filename} is a valid TypeScript file`, () => {
      expect(content.length).toBeGreaterThan(0);
    });

    it(`${filename} exports something`, () => {
      expect(content).toMatch(/export/);
    });
  });
});

describe('ChannelGatewayFactory gateway count', () => {
  it('registers exactly all PLATFORM_KEYS channels', () => {
    // Dynamic single-source check: factory list must equal PLATFORM_KEYS.
    expect(ChannelGatewayFactory.listSupportedChannelIds().sort()).toEqual([...PLATFORM_KEYS].sort());
  });

  it('each registration has a gateway factory', () => {
    const registry = getChannelPluginRegistry();
    for (const id of ChannelGatewayFactory.listSupportedChannelIds()) {
      const registration = registry.resolveChannelPlugin(id);
      expect(registration).not.toBeNull();
      expect(typeof registration!.module.createGateway).toBe('function');
    }
  });

  it('each registration has isConfigured callback', () => {
    const registry = getChannelPluginRegistry();
    for (const id of ChannelGatewayFactory.listSupportedChannelIds()) {
      const registration = registry.resolveChannelPlugin(id);
      expect(registration).not.toBeNull();
      expect(typeof registration!.module.isConfigured).toBe('function');
    }
  });
});

describe('ChannelGatewayFactory gateway imports', () => {
  const importedGateways = [
    'MatrixGateway',
    'LineGateway',
    'GoogleChatGateway',
    'FeishuGateway',
    'IrcGateway',
    'QQGateway',
    'ZaloGateway',
    'WeComGateway',
    'WeixinGateway',
    'YuanbaoGateway',
    'SmsGateway',
    'HomeAssistantGateway',
    'VoiceCallGateway',
    'GoogleMeetGateway',
    'TwitchGateway',
    'NextcloudTalkGateway',
    'MattermostGateway',
    'SynologyChatGateway',
    'ClickClackGateway',
    'NostrGateway',
    'TelegramGateway',
    'DiscordGateway',
    'SlackGateway',
    'WhatsAppGateway',
    'SignalGateway',
    'IMessageGateway',
    'TeamsGateway',
    'EmailGateway',
    'InstagramGateway',
  ];

  importedGateways.forEach((gateway) => {
    it(`registers ${gateway}`, () => {
      const gatewayPath = resolveGatewayPath(`${gateway}.ts`);
      expect(fs.existsSync(gatewayPath)).toBe(true);
      expect(fs.readFileSync(gatewayPath, 'utf-8')).toMatch(new RegExp(`export\\s+(class|const|function)\\s+${gateway}`));
    });
  });
});

describe('ChannelGatewayFactory buildBaseOptions', () => {
  const content = readGatewayFile('ChannelGatewayFactory.ts');

  it('has private buildBaseOptions method', () => {
    expect(content).toMatch(/private\s+static\s+buildBaseOptions/);
  });

  it('buildBaseOptions creates GatewayEventBus', () => {
    expect(content).toMatch(/new\s+GatewayEventBus\s*\(\s*\)/);
  });

  it('buildBaseOptions creates ChannelPolicyManager', () => {
    expect(content).toMatch(/new\s+ChannelPolicyManager\s*\(\s*\)/);
  });

  it('buildBaseOptions creates SecurityAuditLogger', () => {
    expect(content).toMatch(/new\s+SecurityAuditLogger\s*\(/);
  });

  it('buildBaseOptions creates LogRepository', () => {
    expect(content).toMatch(/new\s+LogRepository\s*\(\s*\)/);
  });
});

describe('ChannelGatewayRegistry internals', () => {
  const content = readGatewayFile('ChannelGatewayRegistry.ts');

  it('uses Map for gateway storage', () => {
    expect(content).toMatch(/new\s+Map\s*</);
  });

  it('has private normalizeId method', () => {
    expect(content).toMatch(/private\s+normalizeId\s*\(/);
  });

  it('has private resolveAlias method', () => {
    expect(content).toMatch(/private\s+resolveAlias\s*\(/);
  });

  it('normalizeId lowercases input', () => {
    expect(content).toMatch(/\.toLowerCase\s*\(\s*\)/);
  });

  it('resolveGateway checks normalized id first', () => {
    expect(content).toMatch(/this\.gates?\w*\.get\s*\(\s*normalized\s*\)/);
  });
});

describe('WebhookGateway base class', () => {
  const content = readGatewayFile('WebhookGateway.ts');

  it('has id property or getter', () => {
    expect(content).toMatch(/(?:readonly\s+|get\s+)id\b/);
  });

  it('has start or initialize method', () => {
    expect(content).toMatch(/(?:start|initialize)\s*\(/);
  });

  it('has stop or shutdown method', () => {
    expect(content).toMatch(/(?:stop|shutdown)\s*\(/);
  });

  it('WebhookGatewayOptions has eventBus field', () => {
    expect(content).toMatch(/eventBus/);
  });

  it('WebhookGatewayOptions has policyManager field', () => {
    expect(content).toMatch(/policyManager/);
  });

  it('WebhookGatewayOptions has auditLogger field', () => {
    expect(content).toMatch(/auditLogger/);
  });
});

describe('Individual gateway details', () => {
  it('TelegramGateway has Telegram-specific config', () => {
    const content = readGatewayFile('TelegramGateway.ts');
    expect(content).toMatch(/telegram|Telegram|bot/i);
  });

  it('DiscordGateway has Discord-specific config', () => {
    const content = readGatewayFile('DiscordGateway.ts');
    expect(content).toMatch(/discord|Discord/i);
  });

  it('SlackGateway has Slack-specific config', () => {
    const content = readGatewayFile('SlackGateway.ts');
    expect(content).toMatch(/slack|Slack/i);
  });

  it('WhatsAppGateway has WhatsApp-specific config', () => {
    const content = readGatewayFile('WhatsAppGateway.ts');
    expect(content).toMatch(/whatsapp|WhatsApp/i);
  });

  it('SignalGateway has Signal-specific config', () => {
    const content = readGatewayFile('SignalGateway.ts');
    expect(content).toMatch(/signal|Signal/i);
  });

  it('EmailGateway has email-specific config', () => {
    const content = readGatewayFile('EmailGateway.ts');
    expect(content).toMatch(/email|Email|smtp|imap/i);
  });

  it('TeamsGateway has Teams-specific config', () => {
    const content = readGatewayFile('TeamsGateway.ts');
    expect(content).toMatch(/teams|Teams/i);
  });

  it('InstagramGateway has Instagram-specific config', () => {
    const content = readGatewayFile('InstagramGateway.ts');
    expect(content).toMatch(/instagram|Instagram/i);
  });

  it('MatrixGateway has Matrix-specific config', () => {
    const content = readGatewayFile('MatrixGateway.ts');
    expect(content).toMatch(/matrix|Matrix/i);
  });

  it('LineGateway has Line-specific config', () => {
    const content = readGatewayFile('LineGateway.ts');
    expect(content).toMatch(/line|Line/i);
  });

  it('GoogleChatGateway has Google Chat config', () => {
    const content = readGatewayFile('GoogleChatGateway.ts');
    expect(content).toMatch(/google.*chat|GoogleChat/i);
  });

  it('FeishuGateway has Feishu config', () => {
    const content = readGatewayFile('FeishuGateway.ts');
    expect(content).toMatch(/feishu|Feishu/i);
  });

  it('IrcGateway has IRC config', () => {
    const content = readGatewayFile('IrcGateway.ts');
    expect(content).toMatch(/irc|IRC/i);
  });

  it('QQGateway has QQ config', () => {
    const content = readGatewayFile('QQGateway.ts');
    expect(content).toMatch(/qq|QQ/i);
  });

  it('ZaloGateway has Zalo config', () => {
    const content = readGatewayFile('ZaloGateway.ts');
    expect(content).toMatch(/zalo|Zalo/i);
  });

  it('WeComGateway has WeCom config', () => {
    const content = readGatewayFile('WeComGateway.ts');
    expect(content).toMatch(/wecom|WeCom/i);
  });

  it('WeixinGateway has Weixin config', () => {
    const content = readGatewayFile('WeixinGateway.ts');
    expect(content).toMatch(/weixin|Weixin/i);
  });

  it('YuanbaoGateway has Yuanbao config', () => {
    const content = readGatewayFile('YuanbaoGateway.ts');
    expect(content).toMatch(/yuanbao|Yuanbao/i);
  });

  it('SmsGateway has SMS config', () => {
    const content = readGatewayFile('SmsGateway.ts');
    expect(content).toMatch(/sms|SMS/i);
  });

  it('HomeAssistantGateway has Home Assistant config', () => {
    const content = readGatewayFile('HomeAssistantGateway.ts');
    expect(content).toMatch(/home.*assistant|HomeAssistant/i);
  });

  it('VoiceCallGateway has voice call config', () => {
    const content = readGatewayFile('VoiceCallGateway.ts');
    expect(content).toMatch(/voice|Voice/i);
  });

  it('GoogleMeetGateway has Google Meet config', () => {
    const content = readGatewayFile('GoogleMeetGateway.ts');
    expect(content).toMatch(/google.*meet|GoogleMeet/i);
  });

  it('TwitchGateway has Twitch config', () => {
    const content = readGatewayFile('TwitchGateway.ts');
    expect(content).toMatch(/twitch|Twitch/i);
  });

  it('NextcloudTalkGateway has Nextcloud config', () => {
    const content = readGatewayFile('NextcloudTalkGateway.ts');
    expect(content).toMatch(/nextcloud|Nextcloud/i);
  });

  it('MattermostGateway has Mattermost config', () => {
    const content = readGatewayFile('MattermostGateway.ts');
    expect(content).toMatch(/mattermost|Mattermost/i);
  });

  it('SynologyChatGateway has Synology config', () => {
    const content = readGatewayFile('SynologyChatGateway.ts');
    expect(content).toMatch(/synology|Synology/i);
  });

  it('ClickClackGateway has ClickClack config', () => {
    const content = readGatewayFile('ClickClackGateway.ts');
    expect(content).toMatch(/clickclack|ClickClack/i);
  });

  it('NostrGateway has Nostr config', () => {
    const content = readGatewayFile('NostrGateway.ts');
    expect(content).toMatch(/nostr|Nostr/i);
  });

  it('IMessageGateway has iMessage config', () => {
    const content = readGatewayFile('IMessageGateway.ts');
    expect(content).toMatch(/imessage|iMessage/i);
  });
});

describe('DiscordChannel canonical structure', () => {
  const content = readGatewayFile('DiscordChannel.ts');

  it('exports the DiscordChannel class', () => {
    expect(content).toMatch(/export\s+class\s+DiscordChannel/);
  });

  it('declares the canonical pacing, text and media limits', () => {
    expect(content).toContain('DISCORD_MIN_EDIT_INTERVAL_MS = 1250');
    expect(content).toContain('DISCORD_MESSAGE_MAX_LENGTH = 2000');
    expect(content).toContain('DISCORD_MAX_PAYLOAD_BYTES = 25 * 1024 * 1024');
    expect(content).toContain('streamMode');
    expect(content).toContain('supportsEmbeds');
    expect(content).toContain('supportsComponents');
  });

  it('consumes the shared runtime event bus port (Rule M9, no contracts)', () => {
    expect(content).toContain('ChannelRuntimeEventBusPort');
    expect(content).not.toContain('contracts/');
  });

  it('gates ingress through the AgentActionBarrier (fail-closed)', () => {
    expect(content).toContain("'discord_ingress'");
    expect(content).toContain('barrier.admit');
  });

  it('resolves canonical session ids in the discord:${channelId} format', () => {
    expect(content).toContain('`discord:${channelId}`');
  });
});

describe('Channel adapter details', () => {
  it('SlackChannelPack handles Slack messages', () => {
    const content = fs.readFileSync(resolveAdapterPath('SlackChannelPack.ts'), 'utf-8');
    expect(content).toMatch(/slack|Slack/i);
  });

  it('WhatsAppChannelPack handles WhatsApp messages', () => {
    const content = fs.readFileSync(resolveAdapterPath('WhatsAppChannelPack.ts'), 'utf-8');
    expect(content).toMatch(/whatsapp|WhatsApp/i);
  });

  it('SignalChannelAdapter handles Signal messages', () => {
    const content = fs.readFileSync(resolveAdapterPath('SignalChannelAdapter.ts'), 'utf-8');
    expect(content).toMatch(/signal|Signal/i);
  });

  it('TeamsChannelAdapter handles Teams messages', () => {
    const content = fs.readFileSync(resolveAdapterPath('TeamsChannelAdapter.ts'), 'utf-8');
    expect(content).toMatch(/teams|Teams/i);
  });

  it('EmailChannelAdapter handles email messages', () => {
    const content = fs.readFileSync(resolveAdapterPath('EmailChannelAdapter.ts'), 'utf-8');
    expect(content).toMatch(/email|Email/i);
  });

  it('IMessageMacBridgeAdapter handles iMessage', () => {
    const content = fs.readFileSync(resolveAdapterPath('IMessageMacBridgeAdapter.ts'), 'utf-8');
    expect(content).toMatch(/imessage|iMessage/i);
  });
});

describe('ChannelMessageContract structure', () => {
  const content = fs.readFileSync(path.join(CHANNEL_CONTRACTS_DIR, 'ChannelMessageContract.ts'), 'utf-8');

  it('defines message contract interface or type', () => {
    expect(content).toMatch(/export\s+(type|interface)/);
  });

  it('has content or body field', () => {
    expect(content).toMatch(/(?:content|body|text|message)\s*[:?]/);
  });
});

describe('ChannelPolicyManager structure', () => {
  const content = fs.readFileSync(path.join(CHANNEL_POLICIES_DIR, 'ChannelPolicyManager.ts'), 'utf-8');

  it('exports ChannelPolicyManager class', () => {
    expect(content).toMatch(/export\s+class\s+ChannelPolicyManager/);
  });

  it('has policy-related methods', () => {
    expect(content).toMatch(/(?:check|evaluate|allow|validate|isAllowed|canSend|canReceive|verify|setPolicy|getPolicy)\s*\(/);
  });
});

describe('Gateway file sizes are non-trivial', () => {
  const significantGateways = [
    'TelegramGateway.ts',
    'DiscordGateway.ts',
    'SlackGateway.ts',
    'WhatsAppGateway.ts',
    'SignalGateway.ts',
    'EmailGateway.ts',
    'TeamsGateway.ts',
    'InstagramGateway.ts',
    'MatrixGateway.ts',
  ];

  significantGateways.forEach((filename) => {
    it(`${filename} has substantial content (>500 bytes)`, () => {
      const resolvedPath = resolveGatewayPath(filename);
      expect(fs.existsSync(resolvedPath)).toBe(true);
      const stats = fs.statSync(resolvedPath);
      expect(stats.size).toBeGreaterThan(500);
    });
  });
});

describe('GatewayFactory method return types', () => {
  const content = readGatewayFile('ChannelGatewayFactory.ts');

  it('createGateway returns WebhookGateway or null', () => {
    expect(content).toMatch(/createGateway\s*\([^)]*\)\s*:\s*WebhookGateway\s*\|\s*null/);
  });

  it('createAll returns ChannelGatewayRegistry', () => {
    expect(content).toMatch(/createAll\s*\([^)]*\)\s*:\s*ChannelGatewayRegistry/);
  });

  it('createConfigured returns ChannelGatewayRegistry', () => {
    expect(content).toMatch(/createConfigured\s*\([^)]*\)\s*:\s*ChannelGatewayRegistry/);
  });

  it('listSupportedChannelIds returns string array', () => {
    expect(content).toMatch(/listSupportedChannelIds\s*\([^)]*\)\s*:\s*string\[\]/);
  });
});

describe('Gateway configuration checks use config object', () => {
  // Channel configuration is owned by the shared config factory now; the
  // plugin modules consume these canonical keys instead of the factory
  // re-declaring per-channel predicates.
  const content = fs.readFileSync(
    path.resolve(__dirname, '../../../../../src/shared/config/sections/channelConfig.ts'),
    'utf-8',
  );

  it('telegram checks telegramBotToken', () => {
    expect(content).toMatch(/telegramBotToken/);
  });

  it('discord checks discordWebhookUrl', () => {
    expect(content).toMatch(/discordWebhookUrl/);
  });

  it('slack checks slackWebhookUrl', () => {
    expect(content).toMatch(/slackWebhookUrl/);
  });

  it('whatsapp checks whatsappBridgeUrl or whatsappWebhookUrl', () => {
    expect(content).toMatch(/whatsapp(?:Bridge|Webhook)Url/);
  });

  it('signal checks signalJsonRpcUrl or signalCliPath', () => {
    expect(content).toMatch(/signal(?:JsonRpcUrl|CliPath)/);
  });

  it('email checks emailSmtpHost or emailImapHost', () => {
    expect(content).toMatch(/email(?:SmtpHost|ImapHost)/);
  });

  it('teams checks teamsWebhookUrl', () => {
    expect(content).toMatch(/teamsWebhookUrl/);
  });

  it('instagram checks instagramAccessToken', () => {
    expect(content).toMatch(/instagramAccessToken/);
  });

  it('matrix checks matrixBaseUrl and matrixAccessToken', () => {
    expect(content).toMatch(/matrixBaseUrl/);
    expect(content).toMatch(/matrixAccessToken/);
  });

  it('line checks lineChannelAccessToken', () => {
    expect(content).toMatch(/lineChannelAccessToken/);
  });
});

describe('GatewayChannelAdapter files have content', () => {
  CHANNEL_ADAPTER_FILES.forEach((filename) => {
    const filePath = resolveAdapterPath(filename);
    const stats = fs.statSync(filePath);

    it(`${filename} has non-zero size`, () => {
      expect(stats.size).toBeGreaterThan(0);
    });
  });
});
