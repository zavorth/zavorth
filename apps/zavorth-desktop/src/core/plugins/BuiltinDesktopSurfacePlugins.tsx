import React, { lazy, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { createDefaultTranslator, MarketplaceView } from '@zavorth/ui';
import { desktopPluginKernel } from './DesktopPluginKernel';
import { registerDesktopSurface } from './DesktopSurfaceRegistry';
import { isPluginDisabledInProfile } from './DesktopPluginProfileStore';
import {
  registerBuiltinDesktopChromePlugins,
  resetBuiltinDesktopChromePluginsForTests,
} from './DesktopChromePlugins';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import { $providersList, isProviderConfigured } from '@/core/providers/ProvidersBus';
import {
  editingBotStore,
  saveBot,
  setSelectedBotId,
  spawnBotSession,
} from '@/core/session/SessionBus';
import { setWorkspaceSurfaceMode } from '@/core/workspace/ideModeStore';

const UnifiedWorkspace = lazy(() =>
  import('@/presentation/zones/workspace/UnifiedWorkspace').then((m) => ({
    default: m.UnifiedWorkspace,
  })),
);

const BotCreatorView = lazy(() =>
  import('@/presentation/zones/bots/BotCreatorView').then((m) => ({ default: m.BotCreatorView })),
);
const ProvidersSettingsPanel = lazy(() =>
  import('@/presentation/zones/settings/panels/ProvidersSettingsPanel').then((m) => ({
    default: m.ProvidersSettingsPanel,
  })),
);
const MeetingConnectorsSection = lazy(() =>
  import('@/presentation/zones/marketplace/MeetingConnectorsSection').then((m) => ({
    default: m.MeetingConnectorsSection,
  })),
);
const PersonalizeExtensionsSection = lazy(() =>
  import('@/presentation/zones/marketplace/PersonalizeExtensionsSection').then((m) => ({
    default: m.PersonalizeExtensionsSection,
  })),
);
const IdeWorkspaceView = lazy(() =>
  import('@/presentation/zones/ide/IdeWorkspaceView').then((m) => ({
    default: m.IdeWorkspaceView,
  })),
);
const SettingsModal = lazy(() =>
  import('@/presentation/zones/settings/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  })),
);

const OnboardingSurface = lazy(() =>
  import('@/presentation/zones/onboarding/OnboardingSurface').then((m) => ({
    default: m.OnboardingSurface,
  })),
);
const ScheduleView = lazy(() =>
  import('@/presentation/zones/schedule/ScheduleView').then((m) => ({
    default: m.ScheduleView,
  })),
);
const UsageAndCostsView = lazy(() =>
  import('@/presentation/zones/usage/UsageAndCostsView').then((m) => ({
    default: m.UsageAndCostsView,
  })),
);
const ProfileView = lazy(() =>
  import('@/presentation/zones/profile/ProfileView').then((m) => ({
    default: m.ProfileView,
  })),
);
const ArtifactsLibraryView = lazy(() =>
  import('@/presentation/zones/artifacts/ArtifactsLibraryView').then((m) => ({
    default: m.ArtifactsLibraryView,
  })),
);
const KanbanBoardView = lazy(() =>
  import('@/presentation/zones/kanban/KanbanBoardView').then((m) => ({
    default: m.KanbanBoardView,
  })),
);
const CommandCenterView = lazy(() =>
  import('@/presentation/zones/command-center/CommandCenterView').then((m) => ({
    default: m.CommandCenterView,
  })),
);
const SwarmRoomsView = lazy(() =>
  import('@/presentation/zones/rooms/SwarmRoomsView').then((m) => ({
    default: m.SwarmRoomsView,
  })),
);
const WorkspaceConversationsView = lazy(() =>
  import('@/presentation/zones/conversations/WorkspaceConversationsView').then((m) => ({
    default: m.WorkspaceConversationsView,
  })),
);
const CodexView = lazy(() =>
  import('@/app/codex').then((m) => ({
    default: m.CodexView,
  })),
);
const PluginKernelManagerPanel = lazy(() =>
  import('@/presentation/zones/plugins/PluginKernelManagerPanel').then((m) => ({
    default: m.PluginKernelManagerPanel,
  })),
);

interface MarketplaceSurfacePluginProps {
  readonly onNavigateBack: () => void;
  readonly className?: string;
}

const MarketplaceSurfacePlugin: React.FC<MarketplaceSurfacePluginProps> = ({
  onNavigateBack,
  className,
}) => {
  const providersList = useStore($providersList);
  const activeProvidersCount = useMemo(
    () => providersList.filter(isProviderConfigured).length,
    [providersList],
  );

  return (
    <MarketplaceView
      operations={desktopMarketplaceOperations}
      onNavigateBack={onNavigateBack}
      renderProviders={(query) => (
        <ProvidersSettingsPanel externalSearchQuery={query ?? ''} />
      )}
      renderConnectorsExtra={(query) => (
        <div className="flex flex-col gap-6">
          <MeetingConnectorsSection searchQuery={query ?? ''} />
          <PersonalizeExtensionsSection searchQuery={query ?? ''} />
        </div>
      )}
      activeProvidersCount={activeProvidersCount}
      onInstallAgentTemplate={(bot) => {
        saveBot(bot);
        setSelectedBotId(bot.id);
      }}
      className={className}
    />
  );
};

const BotsSurfacePlugin: React.FC<MarketplaceSurfacePluginProps> = ({
  onNavigateBack,
  className,
}) => {
  const editingBot = useStore(editingBotStore);

  return (
    <BotCreatorView
      editingBot={editingBot}
      onNavigateBack={() => {
        editingBotStore.set(null);
        onNavigateBack();
      }}
      onBotCreated={(bot) => {
        saveBot(bot);
        setSelectedBotId(bot.id);
        void spawnBotSession(bot.id);
        editingBotStore.set(null);
        onNavigateBack();
      }}
      onBotUpdated={(bot) => {
        saveBot(bot);
        editingBotStore.set(null);
        onNavigateBack();
      }}
      className={className}
    />
  );
};

interface BuiltinSurfaceSpec {
  readonly surfaceId: string;
  readonly pluginId: string;
  readonly title: string;
  readonly order: number;
  readonly render: (onNavigateBack: () => void, className?: string) => React.ReactNode;
}

const tSurface = createDefaultTranslator();

const BUILTIN_SURFACE_SPECS: readonly BuiltinSurfaceSpec[] = [
  {
    surfaceId: 'onboarding',
    pluginId: 'zavorth.surface.onboarding',
    title: 'Onboarding',
    order: 10,
    render: (onNavigateBack, className) => (
      <OnboardingSurface onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'scheduled',
    pluginId: 'zavorth.surface.scheduled',
    title: 'Scheduled Tasks',
    order: 20,
    render: (onNavigateBack, className) => (
      <ScheduleView onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'usage',
    pluginId: 'zavorth.surface.usage',
    title: tSurface('blocoC.sidebar.navUsage'),
    order: 30,
    render: (onNavigateBack, className) => (
      <UsageAndCostsView onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'profile',
    pluginId: 'zavorth.surface.profile',
    title: 'Profile',
    order: 40,
    render: (onNavigateBack, className) => (
      <ProfileView onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'artifacts',
    pluginId: 'zavorth.surface.artifacts',
    title: tSurface('blocoC.artifacts.title'),
    order: 50,
    render: (onNavigateBack, className) => (
      <ArtifactsLibraryView onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'kanban',
    pluginId: 'zavorth.surface.kanban',
    title: 'Kanban Board',
    order: 60,
    render: (onNavigateBack) => <KanbanBoardView onNavigateBack={onNavigateBack} />,
  },
  {
    surfaceId: 'command-center',
    pluginId: 'zavorth.surface.command-center',
    title: tSurface('statusbar.item.commandCenter'),
    order: 65,
    render: (onNavigateBack, className) => (
      <CommandCenterView onClose={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'rooms',
    pluginId: 'zavorth.surface.rooms',
    title: tSurface('roomsSurface.title'),
    order: 70,
    render: (onNavigateBack, className) => (
      <SwarmRoomsView onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'conversations',
    pluginId: 'zavorth.surface.conversations',
    title: tSurface('sidebar.groupFlatList'),
    order: 80,
    render: () => <WorkspaceConversationsView />,
  },
  {
    surfaceId: 'codex',
    pluginId: 'zavorth.surface.codex',
    title: tSurface('sidebar.codex'),
    order: 90,
    render: (onNavigateBack) => <CodexView onNavigateBack={onNavigateBack} />,
  },
  {
    surfaceId: 'plugin-kernel',
    pluginId: 'zavorth.surface.plugin-kernel',
    title: 'Plugin Kernel',
    order: 100,
    render: (onNavigateBack, className) => (
      <PluginKernelManagerPanel onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'marketplace',
    pluginId: 'zavorth.surface.marketplace',
    title: 'Marketplace',
    order: 110,
    render: (onNavigateBack, className) => (
      <MarketplaceSurfacePlugin onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'capabilities',
    pluginId: 'zavorth.surface.capabilities',
    title: tSurface('blocoC.sidebar.navCapabilities'),
    order: 120,
    render: (onNavigateBack, className) => (
      <MarketplaceSurfacePlugin onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'bots',
    pluginId: 'zavorth.surface.bots',
    title: 'Bot Creator',
    order: 130,
    render: (onNavigateBack, className) => (
      <BotsSurfacePlugin onNavigateBack={onNavigateBack} className={className} />
    ),
  },
  {
    surfaceId: 'ide',
    pluginId: 'zavorth.surface.ide',
    title: 'IDE Workspace',
    order: 140,
    render: () => (
      <IdeWorkspaceView onExitIdeMode={() => setWorkspaceSurfaceMode('chat')} />
    ),
  },
  {
    surfaceId: 'workspace',
    pluginId: 'zavorth.surface.workspace',
    title: tSurface('composer.defaultWorkspace'),
    order: 150,
    render: () => <UnifiedWorkspace />,
  },
  {
    surfaceId: 'settings',
    pluginId: 'zavorth.surface.settings',
    title: tSurface('settings.title'),
    order: 160,
    render: (onNavigateBack) => <SettingsModal isOpen onClose={onNavigateBack} />,
  },
];

let builtinRegistered = false;

/**
 * Registers core Desktop surfaces as first-class plugins on `desktopPluginKernel`.
 * Each surface owns its own reversible fiber and can be toggled/reloaded independently.
 */
export function registerBuiltinDesktopSurfacePlugins(): void {
  if (builtinRegistered) return;
  builtinRegistered = true;

  for (const spec of BUILTIN_SURFACE_SPECS) {
    desktopPluginKernel.register({
      id: spec.pluginId,
      name: spec.title,
      version: '1.0.0',
      description: `Built-in Desktop surface plugin (${spec.surfaceId})`,
      enabledByDefault: !isPluginDisabledInProfile(spec.pluginId),
      apply: (ctx) => {
        ctx.effect(
          registerDesktopSurface({
            id: spec.surfaceId,
            pluginId: spec.pluginId,
            title: spec.title,
            order: spec.order,
            render: ({ onNavigateBack, className }) => spec.render(onNavigateBack, className),
          }),
        );
      },
    });
  }

  registerBuiltinDesktopChromePlugins();
}

export function resetBuiltinDesktopSurfacePluginsForTests(): void {
  for (const spec of BUILTIN_SURFACE_SPECS) {
    desktopPluginKernel.unregister(spec.pluginId);
  }
  resetBuiltinDesktopChromePluginsForTests();
  builtinRegistered = false;
}
