import {
  defineChannelPlugin,
} from '../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import {
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import {
  declareChannelLocalCommands,
  resetChannelLocalCommandsForTests,
} from '../../../../src/domain/channels/application/commands/ChannelCommandCatalog.js';
import {
  getSharedSurfaceCommandContract,
  isCommandRegisteredForSurface,
} from '../../../../src/domain/channels/domain/contracts/SharedSurfaceCommandContract.js';
import { ChannelGatewayFactory } from '../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory';

/**
 * NEW-CHANNEL BIRTH SIMULATION (P8 — requested by the Dono).
 *
 * A brand-new channel ("demo-chat") is born INSIDE Zavorth using ONLY the
 * public plugin seams — the same code an agent or a dev would write in a
 * fresh plugin folder. Every assertion below is something the platform owes
 * a newborn channel WITHOUT any extra work from its author:
 *
 *   1. registration: the unified plugin registry accepts it
 *   2. activation: one declarative catalog entry turns it on
 *   3. inheritance: EVERY shared command works on it, automatically
 *   4. scoping: its own channel-local commands exist for it alone
 *   5. construction: the zero-channel-knowledge factory builds its gateway
 *   6. surface: it can even be the primary control surface of the boot
 *
 * The channel's ENTIRE source lives between the BIRTH markers below —
 * line-count it for the honest "how many lines to be born" answer.
 */

// ═══════════════ THE NEW CHANNEL'S ENTIRE SOURCE (birth lines) ═══════════════
// In a real plugin this is plugins/demo-chat/registerChannelGateway.ts.

// --- 1. The transport gateway class (a real one talks to the network) ---
class DemoChatGateway {
  public readonly id = 'demo-chat';
  public started = false;
  public sent: string[] = [];

  public async start(): Promise<void> {
    this.started = true; // a real gateway connects here (websocket/polling/webhook)
  }

  public async send(target: string, content: string): Promise<void> {
    this.sent.push(`${target}:${content}`); // a real gateway delivers to the network
  }
}

// --- 2. The manifest + module (honest capabilities, env-ref credentials) ---
const demoChatPlugin = defineChannelPlugin({
  manifest: {
    id: 'demo-chat',
    label: 'Demo Chat',
    manifestVersion: 1,
    capabilities: {
      sendMessage: true,
      editMessages: true,
      reactToMessages: false,
      interactiveApprovals: true,
      mediaAttachments: false,
      webhookIngress: true,
      sessionManagement: true,
    },
    limits: { maxMessageLength: 2000 },
    credentials: [{ name: 'bot token', envRef: 'DEMO_CHAT_BOT_TOKEN', required: true }],
  },
  module: {
    createGateway: () => new DemoChatGateway(),
    createSurfaceGateway: (context) => ({ id: 'demo-chat', context }),
    isConfigured: () => Boolean(String(process.env.DEMO_CHAT_BOT_TOKEN || '').trim()),
  },
});

// --- 3. Channel-local commands (the only commands that are ITS OWN) ---
declareChannelLocalCommands({
  surface: 'demo-chat',
  privateBindings: [
    { command: '/demoGame', description: 'Demo Chat exclusive mini-game' },
  ],
});

// ═══════════════ END OF THE CHANNEL'S SOURCE (≈48 birth lines) ═══════════════

describe('NEW-CHANNEL BIRTH SIMULATION — "demo-chat" (P8)', () => {
  beforeEach(() => {
    resetChannelPluginRegistry();
    resetChannelLocalCommandsForTests();
    declareChannelLocalCommands({
      surface: 'demo-chat',
      privateBindings: [{ command: '/demoGame', description: 'Demo Chat exclusive mini-game' }],
    });
  });

  it('1. is REGISTERED through the unified plugin registry (fail-closed manifest accepted)', () => {
    getChannelPluginRegistry().registerChannelPlugin(demoChatPlugin);
    const resolved = getChannelPluginRegistry().resolveChannelPlugin('demo-chat');
    expect(resolved?.tier).toBe('plugin');
    expect(resolved?.manifest?.label).toBe('Demo Chat');
    expect(resolved?.hasSurfaceGateway).toBe(true);
  });

  it('2. is ACTIVATED by ONE declarative catalog entry (and the catalog drift-checks)', () => {
    const registry = getChannelPluginRegistry();
    registry.registerChannelPlugin(demoChatPlugin);
    registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [{ id: 'demo-chat', enabled: true, primary: true }],
    });
    expect(registry.isChannelPluginEnabled('demo-chat')).toBe(true);
    // A catalog entry for an UNREGISTERED channel fails closed:
    expect(() => registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [{ id: 'ghost-channel', enabled: true, primary: true }],
    })).toThrow(/catalog drift/);
  });

  it('3. INHERITS every shared command automatically (zero declarations by the channel)', () => {
    getChannelPluginRegistry().registerChannelPlugin(demoChatPlugin);
    // Shared commands are declared ONCE in the canonical plane and belong to
    // every surface — the newborn gets them without writing a single command.
    expect(isCommandRegisteredForSurface('/status', 'demo-chat')).toBe(true);
    expect(isCommandRegisteredForSurface('/task', 'demo-chat')).toBe(true);
    expect(isCommandRegisteredForSurface('/selfmod', 'demo-chat')).toBe(true); // S1 central plane
    expect(isCommandRegisteredForSurface('/help', 'demo-chat')).toBe(true);
  });

  it('4. Its OWN channel-local commands exist for it alone (scoping by declaration)', () => {
    getChannelPluginRegistry().registerChannelPlugin(demoChatPlugin);
    expect(isCommandRegisteredForSurface('/demoGame', 'demo-chat')).toBe(true);
    // The same command does NOT exist on other surfaces (scoped by design)…
    expect(isCommandRegisteredForSurface('/demoGame', 'telegram')).toBe(false);
    // …and telegram's own local commands do not leak into demo-chat.
    expect(isCommandRegisteredForSurface('/zavorthControl', 'demo-chat')).toBe(false);
  });

  it('5. is CONSTRUCTED by the zero-channel-knowledge factory (no name written in the core)', () => {
    const registry = getChannelPluginRegistry();
    registry.registerChannelPlugin(demoChatPlugin);
    registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [{ id: 'demo-chat', enabled: true, primary: true }],
    });
    expect(ChannelGatewayFactory.listSupportedChannelIds()).toContain('demo-chat');
    const gateway = ChannelGatewayFactory.createGateway('demo-chat');
    expect(gateway).toBeInstanceOf(DemoChatGateway);
    // The full registry sweep includes exactly the enabled plugin:
    expect(registry.listEnabledSurfaceModules()).toHaveLength(1);
  });

  it('6. can be the PRIMARY control surface of the boot (catalog decides, not the code)', () => {
    const registry = getChannelPluginRegistry();
    registry.registerChannelPlugin(demoChatPlugin);
    registry.loadChannelPluginCatalog({
      version: 1,
      plugins: [{ id: 'demo-chat', enabled: true, primary: true }],
    });
    expect(registry.resolvePrimarySurfacePlugin()?.id).toBe('demo-chat');
    // The generic boot (bootstrapChannelSurface) resolves the primary from the
    // catalog — swapping the primary is a data change, not a code change.
  });

  it('7. its local commands show in the AGENT-WIDE catalog (visible everywhere, runnable where declared)', () => {
    getChannelPluginRegistry().registerChannelPlugin(demoChatPlugin);
    const contract = getSharedSurfaceCommandContract();
    const demoGame = contract.find((entry) => entry.commandType === '/demoGame');
    expect(demoGame).toMatchObject({
      handler: 'channel-local',
      surfaces: ['demo-chat'],
      description: 'Demo Chat exclusive mini-game',
    });
  });
});
