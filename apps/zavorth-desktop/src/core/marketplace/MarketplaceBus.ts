import type {
  MarketplaceItem,
  MarketplaceOperations,
  CustomItemPayload,
} from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';

const CANONICAL_PLUGINS: readonly MarketplaceItem[] = [
  // 1. Messaging Channels
  {
    id: 'telegram',
    name: 'Telegram Bot',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'telegram',
    description: 'Bilateral communication through official Telegram Bot API and long polling.',
    installed: true,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'discord',
    name: 'Discord Gateway',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'discord',
    description: 'Discord bot gateway with voice, thread, and reaction triggers.',
    installed: true,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'whatsapp',
    description: 'Official WhatsApp Business Cloud API connector with template support.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'instagram',
    name: 'Instagram Direct',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'instagram',
    description: 'Instagram Graph API for direct messaging and creator accounts.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'slack',
    name: 'Slack App',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'slack',
    description: 'Enterprise Slack Socket Mode integration with interactive blocks.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'twitter',
    name: 'X / Twitter Bot',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'twitter',
    description: 'X API v2 bot connector with mentions and direct messages.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'signal',
    name: 'Signal Messenger',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'signal',
    description: 'Privacy-first messaging via signald daemon and end-to-end encryption.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'email',
    name: 'Email Bridge',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'email',
    description: 'IMAP/SMTP transactional and discussion inbox synchronization.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'matrix',
    name: 'Matrix Protocol',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'matrix',
    description: 'Decentralized end-to-end encrypted messaging via Matrix client-server API.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'teams',
    name: 'Microsoft Teams',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'teams',
    description: 'Microsoft Graph API & Bot Framework integration for enterprise tenants.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'github',
    name: 'GitHub Events',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'github',
    description: 'Bilateral webhook and event bridge for GitHub developer discussions.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },
  {
    id: 'googlechat',
    name: 'Google Chat',
    version: '2.4.0',
    author: 'Zavorth Core Team',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'googlechat',
    description: 'Google Workspace Chat app with card interactions and spaces.',
    installed: false,
    capabilities: ['bi-directional', 'streaming'],
  },

  // 2. Integration Bridges
  {
    id: 'postgres',
    name: 'PostgreSQL MCP',
    version: '1.2.0',
    author: 'Model Context Protocol',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'database',
    description: 'Direct relational database access with schema inspection and parameterized queries.',
    installed: true,
    capabilities: ['read', 'write'],
  },
  {
    id: 'docker',
    name: 'Docker MCP',
    version: '1.1.0',
    author: 'Model Context Protocol',
    category: 'plugins',
    section: 'infrastructure',
    brandIcon: 'docker',
    description: 'Inspect containers, streams logs, and manages isolated application environments.',
    installed: false,
    capabilities: ['admin'],
  },
  {
    id: 'brave-search',
    name: 'Brave Web Search',
    version: '1.0.0',
    author: 'Brave Software',
    category: 'plugins',
    section: 'search',
    brandIcon: 'search',
    description: 'Privacy-focused web search API for grounding LLM facts and references.',
    installed: false,
    capabilities: ['search'],
  },
];

const CANONICAL_SKILLS: readonly MarketplaceItem[] = [
  {
    id: 'arquiteto',
    name: 'Arquiteto de Software',
    version: '2.1.0',
    author: 'Zavorth Engineering',
    category: 'skills',
    filterGroup: 'system',
    description: 'Planeja e implementa arquiteturas agnósticas de microsserviços e software modular.',
    installed: true,
  },
  {
    id: 'clean-code',
    name: 'Clean Code Standards',
    version: '1.8.0',
    author: 'Zavorth Engineering',
    category: 'skills',
    filterGroup: 'system',
    description: 'Padrões de engenharia de software, zero dead-code e agnosticism estrito.',
    installed: true,
  },
  {
    id: 'frontend-design',
    name: 'UI/UX Intentional Design',
    version: '1.5.0',
    author: 'Zavorth Engineering',
    category: 'skills',
    filterGroup: 'personal',
    description: 'Diretrizes de estética refinada, tipografia sem clichês e hierarquia visual.',
    installed: false,
  },
];

let localPluginsState = [...CANONICAL_PLUGINS];
let localSkillsState = [...CANONICAL_SKILLS];

export const desktopMarketplaceOperations: MarketplaceOperations = {
  listPlugins: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      const items = await desktopBridge.marketplaceListPlugins();
      if (items && items.length > 0) {
        return items as readonly MarketplaceItem[];
      }
      return localPluginsState;
    } catch (err) {
      console.error('[MarketplaceBus] Error listing plugins:', err);
      return localPluginsState;
    }
  },

  listSkills: async (): Promise<readonly MarketplaceItem[]> => {
    try {
      const items = await desktopBridge.marketplaceListSkills();
      if (items && items.length > 0) {
        return items as readonly MarketplaceItem[];
      }
      return localSkillsState;
    } catch (err) {
      console.error('[MarketplaceBus] Error listing skills:', err);
      return localSkillsState;
    }
  },

  togglePluginInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceTogglePlugin({
          id: item.id,
          name: item.name,
          enable: nextState,
          category: 'plugins',
        });
        return result.success;
      }
      localPluginsState = localPluginsState.map((p) =>
        p.id === item.id ? { ...p, installed: nextState } : p
      );
      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling plugin ${item.id}:`, err);
      return false;
    }
  },

  toggleSkillInstall: async (item: MarketplaceItem, nextState: boolean): Promise<boolean> => {
    try {
      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceToggleSkill({
          id: item.id,
          name: item.name,
          enable: nextState,
          category: 'skills',
        });
        return result.success;
      }
      localSkillsState = localSkillsState.map((s) =>
        s.id === item.id ? { ...s, installed: nextState } : s
      );
      return true;
    } catch (err) {
      console.error(`[MarketplaceBus] Error toggling skill ${item.id}:`, err);
      return false;
    }
  },

  addCustomItem: async (payload: CustomItemPayload): Promise<boolean> => {
    try {
      if (desktopBridge.isElectron) {
        const result = await desktopBridge.marketplaceAddCustom({
          type: payload.type,
          name: payload.name,
          description: payload.description,
          command: payload.command,
        });
        return result.success;
      }
      const newItem: MarketplaceItem = {
        id: `custom-${Date.now()}`,
        name: payload.name,
        version: '1.0.0',
        author: 'Usuário',
        category: payload.type === 'skill' ? 'skills' : 'plugins',
        section: 'integrations',
        description: payload.description || 'Extensão personalizada adicionada localmente.',
        installed: true,
      };
      if (newItem.category === 'plugins') {
        localPluginsState = [newItem, ...localPluginsState];
      } else {
        localSkillsState = [newItem, ...localSkillsState];
      }
      return true;
    } catch (err) {
      console.error('[MarketplaceBus] Error adding custom item:', err);
      return false;
    }
  },
};
