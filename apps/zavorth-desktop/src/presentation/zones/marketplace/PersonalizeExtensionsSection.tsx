import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconActivity,
  IconAppWindow,
  IconArrowLeft,
  IconCheck,
  IconCpu,
  IconGitBranch,
  IconHeadphones,
  IconNetwork,
  IconPlugConnected,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconSparkles,
  IconStethoscope,
  IconWebhook,
  IconX,
} from '@tabler/icons-react';
import { BrandIcon, useTranslator, type MessageKey } from '@zavorth/ui';
import {
  messagingChannelsStore,
  syncChannelsStatusFromGateway,
  webhookEndpointsStore,
  type MessagingPlatformId,
} from '@/core/settings/ChannelsRuntimeService';
import { MessagingChannelsPanel } from '@/presentation/zones/settings/panels/MessagingChannelsPanel';
import { EcosystemWorkshopPanel } from '@/presentation/zones/settings/panels/EcosystemWorkshopPanel';
import { GitWorktreesPanel } from '@/presentation/zones/settings/panels/GitWorktreesPanel';
import { GovernanceOpsPanel } from '@/presentation/zones/settings/panels/GovernanceOpsPanel';
import { ActivityPulseModalBody } from './ActivityPulseModalBody';
import { AmbientRadioModalBody } from './AmbientRadioModalBody';
import { UnifiedEcosystemStudio } from './UnifiedEcosystemStudioModal';
import { CoupledExternalAgentsPanel, ToolsetsPanel } from './ToolsetsAndExternalAgentsPanel';
import { CanonicalCapabilitiesModalBody } from './CanonicalCapabilitiesModalBody';
import { PluginSchemaConfigPanel } from './PluginSchemaConfigPanel';
import { AgentStudioPanel } from './AgentStudioPanel';
import { TemplateCatalogSection } from './TemplateCatalogSection';
import { ambientRadioStore } from '@/core/audio/AmbientRadioEngine';
import { desktopPreferencesStore } from '@/core/settings/DesktopPreferencesBus';

const DEVELOPER_OPERATION_IDS = new Set<string>([
  'mcp-studio',
  'plugin-kernel',
  'worktrees',
  'mcp-apps',
  'external-agents',
]);

export interface PersonalizeExtensionsSectionProps {
  readonly searchQuery?: string;
}

type OperationModalId =
  | 'mcp-studio'
  | 'plugin-kernel'
  | 'toolsets'
  | 'external-agents'
  | 'webhooks'
  | 'mcp-apps'
  | 'worktrees'
  | 'custodian'
  | 'activity-pulse'
  | 'canonical-lab'
  | 'ambient-radio';

type ExtensionModalId = MessagingPlatformId | OperationModalId;

interface ExtensionCatalogCard {
  readonly id: ExtensionModalId;
  readonly group: 'channels' | 'operations';
  readonly title: string;
  readonly description: string;
  readonly connected: boolean;
  readonly badgeText: string;
  readonly brandIcon?: string;
  readonly icon?: React.ReactElement;
}

type ChannelCategoryFilter = 'popular' | 'corporate' | 'protocol' | 'all';

interface ChannelCatalogMeta {
  readonly id: MessagingPlatformId;
  readonly title?: string;
  readonly titleKey?: MessageKey;
  readonly description?: string;
  readonly descriptionKey?: MessageKey;
  readonly badgeText?: string;
  readonly badgeKey?: MessageKey;
  readonly brandIcon: string;
  readonly bucket?: Exclude<ChannelCategoryFilter, 'all'>;
}

const POPULAR_CHANNEL_IDS = new Set<MessagingPlatformId>([
  'whatsapp',
  'telegram',
  'discord',
  'slack',
  'instagram',
  'teams',
  'email',
  'signal',
]);

const CORPORATE_CHANNEL_IDS = new Set<MessagingPlatformId>([
  'google-chat',
  'mattermost',
  'feishu',
  'wecom',
  'twilio',
  'sms',
  'voice-call',
  'synology-chat',
]);

const CHANNEL_CATALOG: readonly ChannelCatalogMeta[] = [
  {
    id: 'telegram',
    title: 'Telegram',
    descriptionKey: 'extensions.channel.telegram.desc',
    badgeText: 'QR Code',
    brandIcon: 'telegram',
  },
  {
    id: 'whatsapp',
    title: 'WhatsApp',
    descriptionKey: 'extensions.channel.whatsapp.desc',
    badgeKey: 'extensions.channel.whatsapp.badge',
    brandIcon: 'whatsapp',
  },
  {
    id: 'discord',
    title: 'Discord',
    descriptionKey: 'extensions.channel.discord.desc',
    badgeText: 'Bot · Bridge',
    brandIcon: 'discord',
  },
  {
    id: 'slack',
    title: 'Slack',
    descriptionKey: 'extensions.channel.slack.desc',
    badgeText: 'Web API',
    brandIcon: 'slack',
  },
  {
    id: 'instagram',
    title: 'Instagram',
    descriptionKey: 'extensions.channel.instagram.desc',
    badgeText: 'Meta API',
    brandIcon: 'instagram',
  },
  {
    id: 'signal',
    title: 'Signal',
    descriptionKey: 'extensions.channel.signal.desc',
    badgeKey: 'extensions.channel.signal.badge',
    brandIcon: 'signal',
  },
  {
    id: 'teams',
    title: 'Microsoft Teams',
    descriptionKey: 'extensions.channel.teams.desc',
    badgeKey: 'extensions.channel.teams.badge',
    brandIcon: 'teams',
  },
  {
    id: 'email',
    titleKey: 'extensions.channel.email.title',
    descriptionKey: 'extensions.channel.email.desc',
    badgeText: 'IMAP · SMTP',
    brandIcon: 'email',
  },
  {
    id: 'imessage',
    title: 'iMessage',
    descriptionKey: 'extensions.channel.imessage.desc',
    badgeText: 'Mac Bridge',
    brandIcon: 'imessage',
  },
  {
    id: 'x',
    title: 'X (Twitter)',
    descriptionKey: 'extensions.channel.x.desc',
    badgeText: 'API v2',
    brandIcon: 'x',
  },
  {
    id: 'twilio',
    titleKey: 'extensions.channel.twilio.title',
    descriptionKey: 'extensions.channel.twilio.desc',
    badgeKey: 'extensions.channel.twilio.badge',
    brandIcon: 'twilio',
  },
  {
    id: 'matrix',
    title: 'Matrix',
    descriptionKey: 'extensions.channel.matrix.desc',
    badgeKey: 'extensions.channel.matrix.badge',
    brandIcon: 'matrix',
  },
  {
    id: 'google-chat',
    title: 'Google Chat',
    descriptionKey: 'extensions.channel.googleChat.desc',
    badgeText: 'Webhook',
    brandIcon: 'google-chat',
  },
  {
    id: 'mattermost',
    title: 'Mattermost',
    descriptionKey: 'extensions.channel.mattermost.desc',
    badgeText: 'Webhook',
    brandIcon: 'mattermost',
  },
  {
    id: 'line',
    title: 'LINE',
    descriptionKey: 'extensions.channel.line.desc',
    badgeText: 'Messaging API',
    brandIcon: 'line',
  },
  {
    id: 'feishu',
    title: 'Feishu / Lark',
    descriptionKey: 'extensions.channel.feishu.desc',
    badgeText: 'Webhook',
    brandIcon: 'feishu',
  },
  {
    id: 'twitch',
    title: 'Twitch',
    descriptionKey: 'extensions.channel.twitch.desc',
    badgeText: 'Chat Live',
    brandIcon: 'twitch',
  },
  {
    id: 'nextcloud-talk',
    title: 'Nextcloud Talk',
    descriptionKey: 'extensions.channel.nextcloudTalk.desc',
    badgeText: 'Self-hosted',
    brandIcon: 'nextcloud-talk',
  },
  {
    id: 'home-assistant',
    title: 'Home Assistant',
    descriptionKey: 'extensions.channel.homeAssistant.desc',
    badgeKey: 'extensions.channel.homeAssistant.badge',
    brandIcon: 'home-assistant',
  },
  {
    id: 'ntfy',
    title: 'ntfy',
    descriptionKey: 'extensions.channel.ntfy.desc',
    badgeText: 'Push',
    brandIcon: 'ntfy',
  },
  {
    id: 'irc',
    title: 'IRC',
    description: 'Join classic IRC networks and channels with low latency.',
    badgeText: 'Protocol',
    brandIcon: 'irc',
  },
  {
    id: 'qq',
    title: 'QQ',
    description: 'Connect QQ groups and messages via bridge or webhook.',
    badgeText: 'Messaging',
    brandIcon: 'qq',
  },
  {
    id: 'zalo',
    title: 'Zalo',
    description: 'Automate support on your official Zalo account.',
    badgeText: 'Official API',
    brandIcon: 'zalo',
  },
  {
    id: 'wecom',
    title: 'WeCom',
    description: 'Integrate enterprise groups on WeCom (WeChat Work).',
    badgeText: 'Webhook',
    brandIcon: 'wecom',
  },
  {
    id: 'weixin',
    title: 'Weixin / WeChat',
    description: 'Integrate Weixin messages through the local connector.',
    badgeText: 'Bridge',
    brandIcon: 'weixin',
  },
  {
    id: 'yuanbao',
    title: 'Yuanbao',
    description: 'Connect workflows and messages from the Yuanbao ecosystem.',
    badgeText: 'Webhook',
    brandIcon: 'yuanbao',
  },
  {
    id: 'sms',
    title: 'SMS',
    description: 'Send and receive SMS messages directly through your provider.',
    badgeText: 'Telephony',
    brandIcon: 'sms',
  },
  {
    id: 'voice-call',
    title: 'Voice Call',
    description: 'Answer full-duplex voice calls connected to the Zavorth audio engine.',
    badgeText: 'Duplex',
    brandIcon: 'voice-call',
  },
  {
    id: 'synology-chat',
    title: 'Synology Chat',
    description: 'Connect Zavorth to internal channels on your Synology NAS server.',
    badgeText: 'NAS · Webhook',
    brandIcon: 'synology-chat',
  },
  {
    id: 'clickclack',
    title: 'ClickClack',
    description: 'Integrate ClickClack events and messages via webhook.',
    badgeText: 'Webhook',
    brandIcon: 'clickclack',
  },
  {
    id: 'nostr',
    title: 'Nostr',
    description: 'Publish and reply to decentralized messages across Nostr relays.',
    badgeText: 'Decentralized',
    brandIcon: 'nostr',
  },
  {
    id: 'a2a',
    title: 'A2A (Agent-to-Agent)',
    description: 'Direct standardized communication between A2A-compatible agents.',
    badgeText: 'A2A Protocol',
    brandIcon: 'a2a',
  },
];

const MESSAGING_IDS = new Set<string>(CHANNEL_CATALOG.map((c) => c.id));

export const PersonalizeExtensionsSection: React.FC<PersonalizeExtensionsSectionProps> = ({
  searchQuery = '',
}) => {
  const t = useTranslator();
  const channels = useStore(messagingChannelsStore);
  const webhooks = useStore(webhookEndpointsStore);
  const radioState = useStore(ambientRadioStore);
  const desktopPrefs = useStore(desktopPreferencesStore);
  const [activeModal, setActiveModal] = useState<ExtensionModalId | null>(null);
  const [channelFilter, setChannelFilter] = useState<ChannelCategoryFilter>('popular');
  const [showDeveloperOps, setShowDeveloperOps] = useState(false);

  useEffect(() => {
    void syncChannelsStatusFromGateway();
  }, []);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  const cards = useMemo<readonly ExtensionCatalogCard[]>(() => {
    const channelState = (id: string) => channels.find((c) => c.id === id);
    const channelEntries: ExtensionCatalogCard[] = CHANNEL_CATALOG.map((meta) => ({
      id: meta.id,
      group: 'channels',
      title: meta.titleKey ? t(meta.titleKey) : (meta.title ?? meta.id),
      description: meta.descriptionKey ? t(meta.descriptionKey) : (meta.description ?? ''),
      connected: channelState(meta.id)?.status === 'connected',
      badgeText: meta.badgeKey ? t(meta.badgeKey) : (meta.badgeText ?? ''),
      brandIcon: meta.brandIcon,
    }));

    const operationEntries: ExtensionCatalogCard[] = [
      {
        id: 'mcp-studio',
        group: 'operations',
        title: 'MCP Servers & Agnostic Importer',
        description: 'Connect real MCPs (stdio/HTTP/OAuth), paste Claude/Cursor JSON, probe connections, and import from any URL or folder.',
        connected: true,
        badgeText: 'MCP · Ingest',
        icon: <IconPlugConnected size={22} stroke={1.7} />,
      },
      {
        id: 'plugin-kernel',
        group: 'operations',
        title: 'Plugin Kernel & Zavorth Forge',
        description: 'Manage the live Desktop and Backend plugin kernel or build native extensions with Zavorth Forge.',
        connected: true,
        badgeText: 'Kernel · Forge',
        icon: <IconCpu size={22} stroke={1.7} />,
      },
      {
        id: 'toolsets',
        group: 'operations',
        title: 'Agent Toolsets',
        description: 'Enable or pause entire capability groups (Web, Browser, Terminal, Vision, Voice, Memory).',
        connected: true,
        badgeText: '9 groups',
        icon: <IconAdjustmentsHorizontal size={22} stroke={1.7} />,
      },
      {
        id: 'external-agents',
        group: 'operations',
        title: 'Coupled External Agents',
        description: 'Connect Claude Code, Codex, Gemini CLI, ACP, HTTP, and closed desktop apps via UI Bridge.',
        connected: true,
        badgeText: 'CLI · ACP · HTTP',
        icon: <IconNetwork size={22} stroke={1.7} />,
      },
      {
        id: 'webhooks',
        group: 'operations',
        title: 'Webhooks',
        description: t('extensions.op.webhooks.desc'),
        connected: webhooks.length > 0,
        badgeText: t('extensions.op.webhooks.badgeActive', { count: webhooks.length }),
        icon: <IconWebhook size={22} stroke={1.7} />,
      },
      {
        id: 'mcp-apps',
        group: 'operations',
        title: 'MCP Apps & Portals',
        description: t('extensions.op.mcpApps.desc'),
        connected: false,
        badgeText: 'Sandboxed',
        icon: <IconAppWindow size={22} stroke={1.7} />,
      },
      {
        id: 'worktrees',
        group: 'operations',
        title: 'Git Worktrees',
        description: t('extensions.op.worktrees.desc'),
        connected: false,
        badgeText: 'Workspace',
        icon: <IconGitBranch size={22} stroke={1.7} />,
      },
      {
        id: 'custodian',
        group: 'operations',
        title: t('extensions.op.custodian.title'),
        description: t('extensions.op.custodian.desc'),
        connected: true,
        badgeText: t('extensions.op.custodian.badge'),
        icon: <IconStethoscope size={22} stroke={1.7} />,
      },
      {
        id: 'activity-pulse',
        group: 'operations',
        title: 'Activity Pulse & Run Inspector',
        description: t('extensions.op.activityPulse.desc'),
        connected: true,
        badgeText: t('extensions.op.activityPulse.badge'),
        icon: <IconActivity size={22} stroke={1.7} />,
      },
      {
        id: 'canonical-lab',
        group: 'operations',
        title: t('mediaStudio.cardTitle'),
        description: t('mediaStudio.cardDesc'),
        connected: true,
        badgeText: t('mediaStudio.cardBadge'),
        icon: <IconSparkles size={22} stroke={1.7} />,
      },
      {
        id: 'ambient-radio',
        group: 'operations',
        title: t('extensions.op.ambientRadio.title'),
        description: t('extensions.op.ambientRadio.desc'),
        connected: radioState.playing,
        badgeText: radioState.playing ? t('extensions.radio.playing') : 'Local-First',
        icon: <IconHeadphones size={22} stroke={1.7} />,
      },
    ];

    return [...channelEntries, ...operationEntries];
  }, [channels, webhooks.length, radioState.playing, t]);

  const query = searchQuery.trim().toLowerCase();
  const visibleCards = useMemo(() => {
    if (!query) return cards;
    return cards.filter(
      (card) =>
        card.title.toLowerCase().includes(query) ||
        card.description.toLowerCase().includes(query) ||
        card.id.toLowerCase().includes(query),
    );
  }, [cards, query]);

  const channelCards = visibleCards.filter((c) => c.group === 'channels');
  const filteredChannelCards = useMemo(() => {
    if (query || channelFilter === 'all') return channelCards;
    return channelCards.filter((card) => {
      const id = card.id as MessagingPlatformId;
      if (channelFilter === 'popular') return POPULAR_CHANNEL_IDS.has(id);
      if (channelFilter === 'corporate') return CORPORATE_CHANNEL_IDS.has(id);
      return !POPULAR_CHANNEL_IDS.has(id) && !CORPORATE_CHANNEL_IDS.has(id);
    });
  }, [channelCards, channelFilter, query]);
  const allOperationCards = visibleCards.filter((c) => c.group === 'operations');
  const isSimpleMode = desktopPrefs.interfaceMode === 'simple' && !showDeveloperOps && !query;
  const operationCards = isSimpleMode
    ? allOperationCards.filter((card) => !DEVELOPER_OPERATION_IDS.has(card.id))
    : allOperationCards;
  const hiddenDeveloperCount = allOperationCards.length - operationCards.length;

  if (query && visibleCards.length === 0) {
    return null;
  }

  const activeCard = cards.find((c) => c.id === activeModal) ?? null;

  const renderGrid = (items: readonly ExtensionCatalogCard[]) => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {items.map((item, index) => (
        <div
          key={item.id}
          data-testid={`personalize-card-${item.id}`}
          onClick={() => setActiveModal(item.id)}
          style={{ '--zv-stagger-index': Math.min(index, 12) } as React.CSSProperties}
          className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/35 hover:border-zv-line/70 hover:shadow-sm transition-all duration-200 cursor-pointer zv-card-elevated zv-animate-card-stagger hover:-translate-y-0.5 active:scale-[0.99] gap-4"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            {item.brandIcon ? (
              <div className="shrink-0 transition-transform duration-200 group-hover:scale-105">
                <BrandIcon name={item.brandIcon} size={42} />
              </div>
            ) : (
              <div className="flex size-[42px] shrink-0 items-center justify-center rounded-xl bg-zv-raised border border-zv-line/50 text-zv-primary transition-transform duration-200 group-hover:scale-105">
                {item.icon}
              </div>
            )}
            <div className="min-w-0 flex flex-col flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm text-zv-primary truncate">
                  {item.title}
                </span>
                {item.connected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0 zv-animate-pulse-soft" />
                )}
              </div>
              <p className="m-0 text-xs text-zv-secondary line-clamp-2 mt-0.5 leading-relaxed">
                {item.description}
              </p>
              <div className="flex items-center gap-2 mt-1.5 text-[11px] text-zv-muted">
                <span>{t('extensions.nativeBadge')}</span>
                <span>• {item.badgeText}</span>
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center">
            <button
              type="button"
              data-testid={`personalize-connect-${item.id}`}
              onClick={(event) => {
                event.stopPropagation();
                setActiveModal(item.id);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer flex items-center gap-1.5 ${
                item.connected
                  ? 'bg-zv-success-soft text-zv-success hover:opacity-90'
                  : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/40 hover:border-transparent shadow-xs'
              }`}
            >
              {item.connected ? (
                <>
                  <IconCheck size={13} stroke={2.2} />
                  <span>{t('marketplace.connected')}</span>
                </>
              ) : (
                <>
                  <IconPlus size={13} stroke={2.2} />
                  <span>{t('marketplace.connect')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-6 pt-2" data-testid="personalize-extensions-section">
      {channelCards.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h2 className="m-0 text-lg font-bold tracking-tight text-zv-primary">
                {t('extensions.section.messagingChannels')}
              </h2>
              <span className="text-sm text-zv-muted font-normal">({channelCards.length})</span>
            </div>
            {!query && (
              <div
                className="flex flex-wrap items-center gap-4 border-b border-zv-line/35"
                data-testid="channels-category-filter"
              >
                {(
                  [
                    { id: 'popular', label: 'Popular' },
                    { id: 'corporate', label: 'Enterprise' },
                    { id: 'protocol', label: 'Self-hosted & Other' },
                    { id: 'all', label: `All (${channelCards.length})` },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`channels-filter-${cat.id}`}
                    onClick={() => setChannelFilter(cat.id)}
                    className={`pb-1.5 text-[12px] font-medium transition-colors cursor-pointer border-b-2 -mb-px ${
                      channelFilter === cat.id
                        ? 'border-zv-primary text-zv-primary'
                        : 'border-transparent text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {renderGrid(filteredChannelCards)}
          {!query && channelFilter === 'popular' && channelCards.length > filteredChannelCards.length && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                data-testid="channels-show-all-btn"
                onClick={() => setChannelFilter('all')}
                className="rounded-full border border-zv-line/60 bg-zv-surface hover:bg-zv-hover px-4 py-1.5 text-[12px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              >
                {t('marketplace.showAll')} ({channelCards.length})
              </button>
            </div>
          )}
        </section>
      )}

      {operationCards.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h2 className="m-0 text-lg font-bold tracking-tight text-zv-primary">
                {t('extensions.section.operationsDiagnostics')}
              </h2>
              <span className="text-sm text-zv-muted font-normal">({operationCards.length})</span>
            </div>
            {(hiddenDeveloperCount > 0 || showDeveloperOps) && desktopPrefs.interfaceMode === 'simple' && !query && (
              <button
                type="button"
                data-testid="personalize-toggle-developer-ops"
                onClick={() => setShowDeveloperOps((prev) => !prev)}
                className="rounded-full border border-zv-line/60 px-3 py-1 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                {showDeveloperOps
                  ? 'Hide developer tools'
                  : `Show developer tools (+${hiddenDeveloperCount})`}
              </button>
            )}
          </div>
          {renderGrid(operationCards)}
        </section>
      )}

      <TemplateCatalogSection />

      {activeCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeCard.title}
          data-testid={`personalize-modal-${activeCard.id}`}
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl border border-zv-line/70 bg-zv-surface shadow-zv-lg overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-zv-line/45 px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                >
                  <IconArrowLeft size={14} />
                  <span>{t('action.back')}</span>
                </button>
                {activeCard.brandIcon && (
                  <div className="shrink-0">
                    <BrandIcon name={activeCard.brandIcon} size={32} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="m-0 text-[15px] font-semibold text-zv-primary truncate">
                      {activeCard.title}
                    </h3>
                    {activeCard.group === 'channels' && (
                      <span
                        className={`text-[11px] font-medium ${
                          activeCard.connected ? 'text-zv-success' : 'text-zv-muted'
                        }`}
                      >
                        · {activeCard.connected ? t('marketplace.connected') : t('statusbar.state.disconnected')}
                      </span>
                    )}
                  </div>
                  <p className="m-0 text-[12px] text-zv-muted truncate">
                    {activeCard.description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label={t('action.close')}
                data-testid="personalize-modal-close"
                className="rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="overflow-y-auto p-6">
              {MESSAGING_IDS.has(activeCard.id) && (
                <MessagingChannelsPanel
                  initialTab="messaging"
                  focusPlatform={activeCard.id as MessagingPlatformId}
                />
              )}
              {activeCard.id === 'mcp-studio' && <UnifiedEcosystemStudio initialTab="mcp" />}
              {activeCard.id === 'plugin-kernel' && (
                <>
                  <UnifiedEcosystemStudio initialTab="kernel" />
                  <PluginSchemaConfigPanel />
                </>
              )}
              {activeCard.id === 'toolsets' && <ToolsetsPanel />}
              {activeCard.id === 'external-agents' && (
                <>
                  <CoupledExternalAgentsPanel />
                  <AgentStudioPanel />
                </>
              )}
              {activeCard.id === 'webhooks' && <MessagingChannelsPanel initialTab="webhooks" />}

              {activeCard.id === 'mcp-apps' && <EcosystemWorkshopPanel />}
              {activeCard.id === 'worktrees' && <GitWorktreesPanel />}
              {activeCard.id === 'custodian' && <GovernanceOpsPanel />}
              {activeCard.id === 'activity-pulse' && <ActivityPulseModalBody />}
              {activeCard.id === 'canonical-lab' && <CanonicalCapabilitiesModalBody />}
              {activeCard.id === 'ambient-radio' && <AmbientRadioModalBody />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
