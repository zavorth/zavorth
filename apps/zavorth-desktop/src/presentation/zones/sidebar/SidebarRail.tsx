import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconActivity, IconBroadcast, IconFolderOpen, IconPuzzle, IconUpload } from '@tabler/icons-react';
import {
  UnifiedSidebar,
  useTranslator,
  type SessionSummary,
  type ProjectSummary,
  type ProjectWorktree,
  type SessionStatusIndicator,
  type SessionEnvironment,
  type SessionSource,
  type SidebarActiveFilterChip,
} from '@zavorth/ui';
import { useAssistantAvatar } from '@/core/personalization/useAssistantAvatar';
import { SidebarQuotaWidget } from './SidebarQuotaWidget';
import { SidebarConnectionStatus } from './SidebarConnectionStatus';
import { PluginSlot } from '@/presentation/components/PluginSlot';
import { OperatorAccountPopover } from './OperatorAccountPopover';
import { PetDexModal } from './PetDexModal';
import { $userProfile, PROFILE_AVATAR_SHAPES } from '@/core/profile/UserProfileStore';
import { $sessionDrafts, hasSessionDraft } from '@/core/composer/sessionDraftStore';
import { $registeredDesktopSurfaces } from '@/core/plugins/DesktopSurfaceRegistry';
import {
  sessionsStore,
  botSessionsStore,
  activeSessionIdStore,
  projectsStore,
  activeWorkspaceStore,
  botsStore,
  selectedBotIdStore,
  setSelectedBotId,
  activeSidebarTabStore,
  setSidebarTab,
  setActiveSession,
  setSplitSession,
  createNewSession,
  createNewSessionInWorkspace,
  togglePinSession,
  renameSession,
  deleteSession,
  archiveSession,
  unarchiveSession,
  groupByStore,
  sortOrderStore,
  projectSortOrderStore,
  customSessionOrderStore,
  customProjectOrderStore,
  moveSessionInCustomOrder,
  moveProjectInCustomOrder,
  reorderSessionInCustomOrder,
  reorderProjectInCustomOrder,
  sidebarFiltersStore,
  setSidebarFilters,
  setEnvironmentFilter,
  displayFlagsStore,
  showArchivedOnlyStore,
  setShowArchivedOnly,
  archivedSessionIdsStore,
  promptOpenProjectFolder,
  spawnBotSession,
  addBotToSwarm,
  saveBot,
  openBotInspector,
  openBotCreator,
  botGroupsStore,
  selectedGroupIdStore,
  pinnedBotIdsStore,
  togglePinBot,
  spawnBotGroupSession,
  openProjectInTerminal,
  openProjectInExplorer,
  updateActiveWorkspace,
  streamingSessionIdsStore,
  importConversationSession,
} from '@/core/session/SessionBus';
import { workspaceDiffStore } from '@/core/workspace/WorkspaceFilesBus';
import { $worktreesByCwd } from '@/core/workspace/codingStatusStore';
import { $todoProgressBySession } from '@/core/session/todosStore';
import { $channelsStore } from '@/core/channels/ChannelsBus';
import { getWorkspaceGatewayPort } from '@/core/gateway/IWorkspaceGatewayPort';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  activeSurfaceStore,
  openSurface,
  canGoBackStore,
  canGoForwardStore,
  goBack,
  goForward,
} from '@/core/shell/SurfaceBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { createGatewayGroup, gatewayGroupsStore, openGroupChatSession, approvalsStore } from '@/core/gateway/GatewayStores';
import { serverRequestsStore } from '@/core/gateway/serverRequestsStore';
import {
  triageFilterStore,
  setTriageFilter,
  computeSessionTriageStatus,
  ackSessionViewed,
  getTriagePillCounts,
  unreadSessionIdsStore,
  markSessionAsUnread,
  markSessionAsRead,
  type SessionTriageFilter,
} from '@/core/session/sessionUnreadStore';
import { ProjectContextMenu } from './ProjectContextMenu';
import { DisplayOptionsPopover } from './DisplayOptionsPopover';
import { BotForgeModal } from '@/presentation/zones/bots/BotForgeModal';
import {
  $workspaceLayout,
  setLeftSidebarWidthAction,
  startHorizontalDrag,
  DEFAULT_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
} from '@/core/workspace/workspaceLayoutStorage';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
  readonly onOpenCommandPalette?: () => void;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function extractPathBasename(targetPath?: string): string | undefined {
  if (!targetPath) return undefined;
  const trimmed = targetPath.trim();
  if (!trimmed) return undefined;
  return trimmed.split(/[\\/]/).filter(Boolean).pop();
}

const SEARCH_PREVIEW_MAX_LENGTH = 160;

/** Last non-empty message text, used as the row's searchable preview. */
function previewText(messages: readonly { readonly content: string }[]): string | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const content = messages[index]?.content.trim();
    if (content) return content.slice(0, SEARCH_PREVIEW_MAX_LENGTH);
  }
  return undefined;
}

function isRemoteGatewayTransport(): boolean {
  if (typeof window !== 'undefined') {
    const explicitUrl = (window as unknown as { readonly __ZAVORTH_GATEWAY_URL__?: string })
      .__ZAVORTH_GATEWAY_URL__;
    if (explicitUrl) {
      try {
        const hostname = new URL(explicitUrl).hostname.toLowerCase();
        if (hostname && hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '::1') {
          return true;
        }
      } catch (error) { rendererLogger.debug('Ignore invalid gateway URL override', error); }
    }
    const protocolHost = window.location?.hostname?.toLowerCase();
    if (
      !desktopBridge.isElectron &&
      getWorkspaceGatewayPort().isLive() &&
      protocolHost &&
      protocolHost !== '127.0.0.1' &&
      protocolHost !== 'localhost' &&
      protocolHost !== '::1'
    ) {
      return true;
    }
  }
  return false;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  onToggleCollapse,
  onOpenCommandPalette,
}) => {
  const t = useTranslator();
  const assistantAvatar = useAssistantAvatar();
  const layout = useStore($workspaceLayout);
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const sessionDrafts = useStore($sessionDrafts);
  const registeredSurfaces = useStore($registeredDesktopSurfaces);
  const projects = useStore(projectsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const bots = useStore(botsStore);
  const activeTab = useStore(activeSidebarTabStore);
  const activeSurface = useStore(activeSurfaceStore);
  const userProfile = useStore($userProfile);
  const activeProfileShape =
    PROFILE_AVATAR_SHAPES.find((s) => s.id === userProfile.avatarShape) ?? PROFILE_AVATAR_SHAPES[0]!;
  const canGoBack = useStore(canGoBackStore);
  const canGoForward = useStore(canGoForwardStore);
  const selectedBotId = useStore(selectedBotIdStore);
  const botGroups = useStore(botGroupsStore);
  const gatewayGroups = useStore(gatewayGroupsStore);
  const selectedGroupId = useStore(selectedGroupIdStore);
  const pinnedBotIds = useStore(pinnedBotIdsStore);

  // Reactive subscriptions for triage, grouping, sorting, filtering, and decorations
  const triageFilter = useStore(triageFilterStore);
  const unreadIds = useStore(unreadSessionIdsStore);
  const [operatorMenuOpen, setOperatorMenuOpen] = useState(false);
  const [petDexOpen, setPetDexOpen] = useState(false);
  const streamingIds = useStore(streamingSessionIdsStore);
  const serverRequests = useStore(serverRequestsStore);
  const approvals = useStore(approvalsStore);
  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const projectSortOrder = useStore(projectSortOrderStore);
  const customSessionOrder = useStore(customSessionOrderStore);
  const customProjectOrder = useStore(customProjectOrderStore);
  const sidebarFilters = useStore(sidebarFiltersStore);
  const displayFlags = useStore(displayFlagsStore);
  const archivedOnly = useStore(showArchivedOnlyStore);
  const archivedIds = useStore(archivedSessionIdsStore);
  const workspaceDiff = useStore(workspaceDiffStore);
  const worktreesByCwd = useStore($worktreesByCwd);
  const todoProgressBySession = useStore($todoProgressBySession);
  const channels = useStore($channelsStore);

  const [activeContextMenuProjectId, setActiveContextMenuProjectId] = useState<string | null>(null);
  const [contextMenuTop, setContextMenuTop] = useState(200);
  const [isForgeModalOpen, setIsForgeModalOpen] = useState(false);
  const [displayOptionsTrigger, setDisplayOptionsTrigger] = useState<HTMLButtonElement | null>(null);
  const [isDraggingWidth, setIsDraggingWidth] = useState(false);
  const [isFileDropOver, setIsFileDropOver] = useState(false);
  const [dropNotice, setDropNotice] = useState<{ readonly kind: 'ok' | 'err'; readonly text: string } | null>(null);
  const dropDepthRef = useRef(0);
  const asideRef = useRef<HTMLElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!dropNotice) return;
    const timer = window.setTimeout(() => setDropNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [dropNotice]);

  const hasDraggedConversationFiles = (dt: DataTransfer | null): boolean => {
    if (!dt) return false;
    return Array.from(dt.types).includes('Files');
  };

  const handleSidebarDragEnter = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasDraggedConversationFiles(e.dataTransfer)) return;
    e.preventDefault();
    dropDepthRef.current += 1;
    setIsFileDropOver(true);
  };

  const handleSidebarDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasDraggedConversationFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleSidebarDragLeave = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasDraggedConversationFiles(e.dataTransfer)) return;
    e.preventDefault();
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (dropDepthRef.current === 0) {
      setIsFileDropOver(false);
    }
  };

  const handleSidebarDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!hasDraggedConversationFiles(e.dataTransfer)) return;
    e.preventDefault();
    dropDepthRef.current = 0;
    setIsFileDropOver(false);

    const files = Array.from(e.dataTransfer.files ?? []);
    const candidate = files.find((file) => /\.(json|md|markdown)$/i.test(file.name));
    if (!candidate) {
      setDropNotice({ kind: 'err', text: t('sidebar.importErrorToast') });
      return;
    }

    void candidate
      .text()
      .then((content) => {
        const importedId = importConversationSession(candidate.name, content);
        if (importedId) {
          setSidebarTab('sessions');
          openSurface('workspace', importedId);
          setDropNotice({ kind: 'ok', text: t('sidebar.importSuccessToast') });
        } else {
          setDropNotice({ kind: 'err', text: t('sidebar.importErrorToast') });
        }
      })
      .catch(() => {
        setDropNotice({ kind: 'err', text: t('sidebar.importErrorToast') });
      });
  };

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const handleSidebarResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    // The drag shield covers the handle while a drag is active, so the second
    // click of a double-click never reaches onDoubleClick. Detect it on mousedown
    // and reset instead of starting another drag.
    if (e.detail === 2) {
      handleSidebarResizeReset();
      return;
    }
    dragCleanupRef.current?.();
    setIsDraggingWidth(true);
    const startW = asideRef.current?.getBoundingClientRect().width ?? layout.leftSidebarWidth;
    const maxAllowed =
      typeof window !== 'undefined'
        ? Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - 340))
        : MAX_SIDEBAR_WIDTH;
    dragCleanupRef.current = startHorizontalDrag(
      e.clientX,
      (deltaX) => {
        setLeftSidebarWidthAction(
          Math.min(Math.max(startW + deltaX, MIN_SIDEBAR_WIDTH), maxAllowed),
        );
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingWidth(false);
      },
    );
  };

  const handleSidebarResizeReset = (): void => {
    setLeftSidebarWidthAction(DEFAULT_SIDEBAR_WIDTH);
  };

  const handleSidebarResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = e.shiftKey ? 32 : 16;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setLeftSidebarWidthAction(Math.max(layout.leftSidebarWidth - step, MIN_SIDEBAR_WIDTH));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setLeftSidebarWidthAction(Math.min(layout.leftSidebarWidth + step, MAX_SIDEBAR_WIDTH));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setLeftSidebarWidthAction(MIN_SIDEBAR_WIDTH);
    } else if (e.key === 'End') {
      e.preventDefault();
      setLeftSidebarWidthAction(MAX_SIDEBAR_WIDTH);
    }
  };

  const mappedSessions: readonly SessionSummary[] = useMemo(() => {
    const installedChannelIds = new Set(
      Object.values(channels)
        .filter((ch) => ch.installed)
        .map((ch) => ch.id),
    );
    const remoteTransport = isRemoteGatewayTransport();

    return sessions.map((s) => {
      const matchingProject = projects.find(
        (p) => p.id === s.workspaceId || (Boolean(s.cwd) && p.path === s.cwd),
      );
      const totalTokens = (s.messages ?? []).reduce((acc, m) => {
        if (!m.tokenomics) return acc;
        return (
          acc +
          m.tokenomics.promptTokens +
          m.tokenomics.reasoningTokens +
          m.tokenomics.completionTokens +
          (m.tokenomics.cacheReadTokens || 0)
        );
      }, 0);

      const costCents = (s.messages ?? []).reduce(
        (acc, m) => acc + (m.tokenomics?.costCents ?? 0),
        0,
      );

      let lastPromptAt = s.lastPromptAt;
      if (lastPromptAt === undefined) {
        for (const msg of s.messages ?? []) {
          if (msg.role === 'user' && (lastPromptAt === undefined || msg.timestamp > lastPromptAt)) {
            lastPromptAt = msg.timestamp;
          }
        }
      }

      const triage = computeSessionTriageStatus(s.id);
      const statusIndicator: SessionStatusIndicator =
        triage === 'needs-attention' || triage === 'failed'
          ? 'amber'
          : triage === 'working'
          ? 'blue'
          : triage === 'unread'
          ? 'green'
          : 'none';

      const projectWorktrees = matchingProject?.path ? worktreesByCwd[matchingProject.path] : undefined;
      const matchedCwdWorktree =
        s.cwd && projectWorktrees
          ? projectWorktrees.find((w) => !w.isMain && w.path === s.cwd)
          : s.cwd && matchingProject?.worktrees
            ? matchingProject.worktrees.find((w) => !w.isPrimary && w.path === s.cwd)
            : undefined;
      const activeSubagentBranch = s.subagents?.find(
        (sub) => sub.branchName && (sub.status === 'running' || sub.status === 'waiting_approval'),
      )?.branchName;
      const worktreeBranch =
        s.worktreeBranch ?? (matchedCwdWorktree?.branch || undefined) ?? activeSubagentBranch;

      const repoName =
        s.repoName ??
        matchingProject?.repoName ??
        extractPathBasename(matchingProject?.path ?? s.cwd) ??
        matchingProject?.name;

      const environment: SessionEnvironment =
        s.environment ??
        (remoteTransport ? 'remote' : worktreeBranch ? 'worktree' : 'local');

      const hasPluginOrMcpToolCall = s.messages.some((m) =>
        m.toolCalls?.some((tc) => {
          const rawName = tc.toolName ?? (tc as { readonly name?: string }).name ?? '';
          const name = rawName.toLowerCase();
          return (
            name.startsWith('mcp.') ||
            name.startsWith('mcp:') ||
            name.startsWith('plugin.') ||
            Array.from(installedChannelIds).some((cid) => name.includes(cid))
          );
        }),
      );

      const source: SessionSource =
        s.source ??
        (s.botId || s.id.startsWith('cron-') || s.id.startsWith('automation-') || s.workspaceId === 'bots'
          ? 'automation'
          : s.id.startsWith('plugin-') ||
              s.id.startsWith('channel-') ||
              s.id.startsWith('mcp-') ||
              s.workspaceId === 'plugins' ||
              hasPluginOrMcpToolCall
            ? 'plugin'
            : 'chat');

      const isArchived = Boolean(s.isArchived || archivedIds.includes(s.id));
      const isActiveWorkspaceSession =
        Boolean(activeWorkspace?.id) &&
        (s.workspaceId === activeWorkspace?.id ||
          (Boolean(s.cwd) && s.cwd === activeWorkspace?.path));
      const showSessionDiff =
        s.id === activeSessionId && isActiveWorkspaceSession && workspaceDiff !== null;

      return {
        id: s.id,
        title: s.title,
        preview: previewText(s.messages),
        projectId: s.workspaceId,
        projectName: s.workspaceName ?? matchingProject?.name,
        isPinned: s.isPinned,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        lastPromptAt,
        statusIndicator,
        triageStatus: triage === 'failed' ? 'needs-attention' : triage,
        isArchived,
        parentSessionId: s.parentSessionId,
        branchKind: s.branchKind,
        hasDraft: s.id !== activeSessionId && hasSessionDraft(sessionDrafts, s.id),
        repoName,
        environment,
        source,
        worktreeBranch,
        ...(s.cwd ? { cwd: s.cwd } : {}),
        ...(todoProgressBySession[s.id] ? { todoProgress: todoProgressBySession[s.id] } : {}),
        diffAdditions: showSessionDiff ? workspaceDiff.totalAdditions : undefined,
        diffDeletions: showSessionDiff ? workspaceDiff.totalDeletions : undefined,
        dirtyCount: showSessionDiff
          ? workspaceDiff.files.length
          : s.id === activeSessionId
            ? matchingProject?.dirtyCount
            : undefined,
        totalTokens: totalTokens > 0 ? totalTokens : undefined,
        costCents: costCents > 0 ? costCents : undefined,
        messageCount: s.messages.length,
      };
    });
  }, [
    sessions,
    projects,
    unreadIds,
    streamingIds,
    serverRequests,
    approvals,
    archivedIds,
    worktreesByCwd,
    channels,
    activeSessionId,
    sessionDrafts,
    activeWorkspace,
    workspaceDiff,
  ]);

  const [selectedChannelOrigin, setSelectedChannelOrigin] = useState<string>('all');

  const availableChannelOrigins = useMemo(() => {
    const origins = new Map<string, string>();
    origins.set('local', t('blocoC.sidebar.gatewayLocal'));
    for (const ch of Object.values(channels)) {
      const id = String(ch.id || '').trim().toLowerCase();
      if (id && !origins.has(id)) {
        origins.set(id, ch.name || ch.id);
      }
    }
    return Array.from(origins.entries()).map(([id, label]) => ({ id, label }));
  }, [channels, t]);

  const filteredSessions = useMemo(() => {
    const cutoff7d = Date.now() - SEVEN_DAYS_MS;
    return mappedSessions.filter((s) => {
      if (archivedOnly ? !s.isArchived : s.isArchived) return false;
      if (triageFilter !== 'all' && s.triageStatus !== triageFilter) return false;
      if (sidebarFilters.last7Days && (s.updatedAt || s.createdAt) < cutoff7d) return false;
      if (sidebarFilters.automationsOnly && s.source !== 'automation') return false;
      if (sidebarFilters.pluginsOnly && s.source !== 'plugin') return false;
      if (sidebarFilters.environment === 'local' && s.environment === 'remote') return false;
      if (sidebarFilters.environment === 'remote' && s.environment !== 'remote') return false;
      if (selectedChannelOrigin !== 'all') {
        const isLocalOrigin = selectedChannelOrigin === 'local';
        if (isLocalOrigin && s.environment === 'remote') return false;
        if (!isLocalOrigin && s.source !== selectedChannelOrigin && !s.id.toLowerCase().includes(selectedChannelOrigin)) {
          return false;
        }
      }
      return true;
    });
  }, [mappedSessions, archivedOnly, triageFilter, sidebarFilters, selectedChannelOrigin]);

  const pillCounts = useMemo(() => {
    const scopedIds = mappedSessions
      .filter((s) => (archivedOnly ? Boolean(s.isArchived) : !s.isArchived))
      .map((s) => s.id);
    return getTriagePillCounts(scopedIds);
  }, [mappedSessions, archivedOnly, unreadIds, streamingIds, serverRequests, approvals]);

  const activeFilterChips = useMemo<readonly SidebarActiveFilterChip[]>(() => {
    const chips: SidebarActiveFilterChip[] = [];
    if (sidebarFilters.last7Days) {
      chips.push({
        id: 'last-7-days',
        label: t('display.filterLast7Days'),
        onClear: () => setSidebarFilters({ last7Days: false }),
      });
    }
    if (sidebarFilters.automationsOnly) {
      chips.push({
        id: 'automations',
        label: t('display.filterAutomations'),
        onClear: () => setSidebarFilters({ automationsOnly: false }),
      });
    }
    if (sidebarFilters.pluginsOnly) {
      chips.push({
        id: 'plugins',
        label: t('display.filterPlugins'),
        onClear: () => setSidebarFilters({ pluginsOnly: false }),
      });
    }
    if (sidebarFilters.environment !== 'all') {
      chips.push({
        id: `env-${sidebarFilters.environment}`,
        label:
          sidebarFilters.environment === 'remote'
            ? t('display.filterRemote')
            : t('display.filterThisComputer'),
        onClear: () => setEnvironmentFilter('all'),
      });
    }
    if (archivedOnly) {
      chips.push({
        id: 'archived-only',
        label: t('display.archivedOnly'),
        onClear: () => setShowArchivedOnly(false),
      });
    }
    return chips;
  }, [sidebarFilters, archivedOnly, t]);

  const hasActiveFilters =
    triageFilter !== 'all' ||
    archivedOnly ||
    sidebarFilters.last7Days ||
    sidebarFilters.automationsOnly ||
    sidebarFilters.pluginsOnly ||
    sidebarFilters.environment !== 'all';

  const mappedProjects: readonly ProjectSummary[] = useMemo(() => {
    return projects.map((p) => {
      const isActiveWs =
        p.id === activeWorkspace?.id || (Boolean(p.path) && p.path === activeWorkspace?.path);
      const cwdWorktrees = p.path ? worktreesByCwd[p.path] : undefined;
      const mappedWorktrees: readonly ProjectWorktree[] | undefined =
        p.worktrees && p.worktrees.length > 0
          ? p.worktrees
          : cwdWorktrees && cwdWorktrees.length > 0
            ? cwdWorktrees.map((w) => ({
                id: w.path,
                path: w.path,
                branch: w.branch ?? '',
                isPrimary: w.isMain,
              }))
            : undefined;
      const primaryBranch = mappedWorktrees?.find((w) => w.isPrimary)?.branch || undefined;
      const branch =
        p.branch ?? (isActiveWs ? workspaceDiff?.branch : undefined) ?? primaryBranch;
      const dirtyCount =
        p.dirtyCount ?? (isActiveWs && workspaceDiff ? workspaceDiff.files.length : undefined);
      const diffAdditions =
        p.diffAdditions ?? (isActiveWs ? workspaceDiff?.totalAdditions : undefined);
      const diffDeletions =
        p.diffDeletions ?? (isActiveWs ? workspaceDiff?.totalDeletions : undefined);

      return {
        id: p.id,
        name: p.name,
        path: p.path,
        createdAt: p.createdAt,
        repoName: p.repoName ?? extractPathBasename(p.path) ?? p.name,
        branch,
        dirtyCount,
        diffAdditions,
        diffDeletions,
        worktrees: mappedWorktrees,
        sessionsCount: mappedSessions.filter(
          (s) => s.projectId === p.id && (archivedOnly ? s.isArchived : !s.isArchived),
        ).length,
      };
    });
  }, [projects, mappedSessions, archivedOnly, activeWorkspace, worktreesByCwd, workspaceDiff]);

  const handleSelectSession = (id: string, isSplit?: boolean) => {
    ackSessionViewed(id);
    if (isSplit) {
      openSurface('workspace');
      setSplitSession(id);
    } else {
      openSurface('workspace', id);
      setActiveSession(id);
      const session = sessions.find((s) => s.id === id);
      if (session?.workspaceId) {
        const proj = projects.find((p) => p.id === session.workspaceId);
        if (proj) {
          void updateActiveWorkspace(proj);
        }
      }
    }
  };

  const handleSelectProject = (id: string) => {
    const proj = projects.find((p) => p.id === id);
    if (proj) {
      void updateActiveWorkspace(proj);
    }
  };

  const handleNewSessionInProject = (projectId: string) => {
    openSurface('workspace');
    const proj = projects.find((p) => p.id === projectId);
    createNewSessionInWorkspace(projectId, proj?.name ?? projectId);
  };

  const handleOpenContextMenu = (projectId: string, e: React.MouseEvent) => {
    setActiveContextMenuProjectId(projectId);
    setContextMenuTop(Math.min(e.clientY, window.innerHeight - 200));
  };

  const activeContextMenuProject = useMemo(() => {
    if (!activeContextMenuProjectId) return null;
    return projects.find((p) => p.id === activeContextMenuProjectId) ?? null;
  }, [projects, activeContextMenuProjectId]);

  const triagePills: readonly {
    readonly id: SessionTriageFilter;
    readonly label: string;
    readonly count: number;
    readonly testId: string;
  }[] = [
    {
      id: 'all',
      label: t('sidebar.triage.all'),
      count: pillCounts.all,
      testId: 'triage-pill-all',
    },
    {
      id: 'needs-attention',
      label: t('sidebar.triage.needsAttention'),
      count: pillCounts.needsAttention,
      testId: 'triage-pill-needs-attention',
    },
    {
      id: 'working',
      label: t('sidebar.triage.working'),
      count: pillCounts.working,
      testId: 'triage-pill-working',
    },
    {
      id: 'unread',
      label: t('sidebar.triage.unread'),
      count: pillCounts.unread,
      testId: 'triage-pill-unread',
    },
  ];

  const pluginNavItems = useMemo(
    () =>
      registeredSurfaces
        .filter((surface) => surface.id.startsWith('plugin:'))
        .map((surface) => ({
          id: surface.id,
          title: surface.title,
          isActive: activeSurface === surface.id,
          onSelect: () => openSurface(surface.id),
        })),
    [registeredSurfaces, activeSurface],
  );

  return (
    <>
      {isDraggingWidth && (
        <div
          data-testid="left-sidebar-drag-shield"
          className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto"
        />
      )}

      <div className="relative flex h-full min-w-0 shrink-0">
        <aside
          ref={asideRef}
          style={{
            width: `${layout.leftSidebarWidth}px`,
            minWidth: `${MIN_SIDEBAR_WIDTH}px`,
            maxWidth: `${MAX_SIDEBAR_WIDTH}px`,
          }}
          className="h-full min-w-0 bg-zv-sunken flex flex-col select-none text-[13px] shrink-0 overflow-hidden"
          data-testid="sidebar-rail-host"
        >
          <div
            data-testid="sidebar-conversation-dropzone"
            onDragEnter={handleSidebarDragEnter}
            onDragOver={handleSidebarDragOver}
            onDragLeave={handleSidebarDragLeave}
            onDrop={handleSidebarDrop}
            className="relative flex-1 min-h-0 min-w-0 flex flex-col [&>aside]:w-full [&>aside]:flex-1 [&>aside]:min-h-0 [&>aside]:border-r-0 [&>aside]:bg-transparent"
          >
            {isFileDropOver ? (
              <div
                data-testid="sidebar-import-drop-overlay"
                className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-zv-accent-solid/70 bg-zv-surface/95 px-4 text-center backdrop-blur-xs"
              >
                <IconUpload size={18} stroke={1.8} className="text-zv-accent-solid" />
                <span className="text-[11.5px] font-medium text-zv-primary">
                  {t('sidebar.importDropHint')}
                </span>
              </div>
            ) : null}
            {dropNotice ? (
              <div
                role="status"
                data-testid="sidebar-import-drop-notice"
                className={`mx-2 mb-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                  dropNotice.kind === 'ok'
                    ? 'border-zv-line bg-zv-surface text-zv-primary'
                    : 'border-zv-line-danger/40 bg-zv-danger-soft text-zv-danger'
                }`}
              >
                {dropNotice.text}
              </div>
            ) : null}
            <UnifiedSidebar
              activeTab={activeTab}
              onTabChange={(tab) => {
                setSidebarTab(tab);
                if (tab === 'sessions') {
                  openSurface('workspace');
                  const currentActiveId = activeSessionIdStore.get();
                  const isBot = botSessionsStore.get().some((b: { id: string }) => b.id === currentActiveId);
                  if (isBot) {
                    const normalSessions = sessionsStore.get();
                    if (normalSessions.length > 0) {
                      activeSessionIdStore.set(normalSessions[0].id);
                    } else {
                      activeSessionIdStore.set('');
                    }
                  }
                } else if (tab === 'bots') {
                  setSelectedBotId(null);
                  openSurface('bots');
                }
              }}
              onToggleCollapse={onToggleCollapse}
              canGoBack={canGoBack}
              canGoForward={canGoForward}
              onGoBack={goBack}
              onGoForward={goForward}
              layoutVariant="legacy-tree"
              sessions={filteredSessions}
              activeSessionId={activeSessionId}
              triagePills={triagePills}
              activeTriageFilter={triageFilter}
              onSelectTriageFilter={setTriageFilter}
              onSelectSession={handleSelectSession}
              onTogglePin={togglePinSession}
              onToggleUnreadSession={(id, nextUnread) =>
                nextUnread ? markSessionAsUnread(id) : markSessionAsRead(id)
              }
              onRenameSession={renameSession}
              onDeleteSession={deleteSession}
              onArchiveSession={archiveSession}
              onUnarchiveSession={unarchiveSession}
              sessionGroupingMode={groupBy}
              sessionSortOrder={sortOrder}
              projectSortOrder={projectSortOrder}
              customSessionOrder={customSessionOrder}
              customProjectOrder={customProjectOrder}
              onMoveSession={moveSessionInCustomOrder}
              onMoveProject={moveProjectInCustomOrder}
              onReorderSession={reorderSessionInCustomOrder}
              onReorderProject={reorderProjectInCustomOrder}
              archivedOnly={archivedOnly}
              displayFlags={displayFlags}
              activeFilterChips={activeFilterChips}
              hasActiveFilters={hasActiveFilters}
              onNewSession={() => {
                openSurface('workspace');
                void createNewSession().catch((err: unknown) => {
                  rendererLogger.error('[SidebarRail] Failed to create new session:', err);
                });
              }}
              bots={(bots ?? []).map((bot) => {
                const botSessionId = `bot-session-${bot.id}`;
                const botTriage = computeSessionTriageStatus(botSessionId);
                return {
                  ...bot,
                  hasUnread: botTriage === 'unread' || botTriage === 'needs-attention' || botTriage === 'failed',
                };
              })}
              groups={botGroups}
              selectedBotId={selectedBotId ?? undefined}
              selectedGroupId={selectedGroupId ?? undefined}
              pinnedBotIds={pinnedBotIds}
              workingBotIds={(bots ?? [])
                .filter((bot) => computeSessionTriageStatus(`bot-session-${bot.id}`) === 'working')
                .map((bot) => bot.id)}
              waitingBotIds={(bots ?? [])
                .filter((bot) => {
                  const status = computeSessionTriageStatus(`bot-session-${bot.id}`);
                  return status === 'needs-attention' || status === 'failed';
                })
                .map((bot) => bot.id)}
              onSelectBot={(id) => {
                setSelectedBotId(id);
                selectedGroupIdStore.set(null);
                openSurface('workspace');
                void spawnBotSession(id);
              }}
              onSelectGroup={(groupId) => {
                selectedGroupIdStore.set(groupId);
                selectedBotIdStore.set(null);
                openSurface('workspace');
                const room = gatewayGroups.find((group) => group.id === groupId);
                if (room) {
                  openGroupChatSession(room.id, room.memberIds);
                  return;
                }
                void spawnBotGroupSession(groupId);
              }}
              onSpawnBotSession={(id) => {
                const room = gatewayGroups.find((group) => group.id === id);
                if (room) {
                  selectedGroupIdStore.set(room.id);
                  selectedBotIdStore.set(null);
                  openSurface('workspace');
                  openGroupChatSession(room.id, room.memberIds);
                } else if (id.startsWith('bot-group-')) {
                  const grpId = id.replace(/^bot-group-/, '');
                  selectedGroupIdStore.set(grpId);
                  selectedBotIdStore.set(null);
                  openSurface('workspace');
                  void spawnBotGroupSession(grpId);
                } else {
                  setSelectedBotId(id);
                  selectedGroupIdStore.set(null);
                  openSurface('workspace');
                  void spawnBotSession(id);
                }
              }}
              onTogglePinBot={togglePinBot}
              onAddToSwarm={addBotToSwarm}
              onOpenBotsStudio={() => {
                setSidebarTab('bots');
                openBotCreator();
              }}
              onCreateBot={() => {
                setSidebarTab('bots');
                openBotCreator();
              }}
              onCreateGroup={() => {
                const memberIds = activeSessionId ? [activeSessionId] : [];
                void createGatewayGroup(t('bots.sidebar.createGroup'), memberIds)
                  .then((group) => {
                    setSidebarTab('bots');
                    selectedBotIdStore.set(null);
                    selectedGroupIdStore.set(group.id);
                    openSurface('workspace');
                  })
                  .catch((error: unknown) => {
                    rendererLogger.error('[SidebarRail] Failed to create gateway group:', error);
                  });
              }}
              onEditBot={(bot) => {
                setSidebarTab('bots');
                openBotInspector(bot.id);
              }}
              isBotsActive={activeTab === 'bots'}
              projects={mappedProjects}
              activeProjectId={activeWorkspace?.id}
              onSelectProject={handleSelectProject}
              onOpenFolderDialog={() => void promptOpenProjectFolder(t('sidebar.openProjectFolder'))}
              onOpenTerminal={openProjectInTerminal}
              onOpenExplorer={openProjectInExplorer}
              onNewSessionInProject={handleNewSessionInProject}
              onOpenProjectContextMenu={handleOpenContextMenu}
              onOpenMarketplace={() => openSurface('marketplace')}
              isMarketplaceActive={activeSurface === 'marketplace'}
              onOpenScheduled={() => openSurface('scheduled')}
              isScheduledActive={activeSurface === 'scheduled'}
              onOpenCodex={() => openSurface('codex')}
              isCodexActive={activeSurface === 'codex'}
              onOpenRooms={() => openSurface('conversations')}
              isRoomsActive={activeSurface === 'rooms' || activeSurface === 'conversations'}
              pluginNavItems={pluginNavItems}
              onOpenSettings={() => openSettings()}
              onOpenDisplayOptions={(trigger) =>
                setDisplayOptionsTrigger((current) => (current === trigger ? null : trigger))
              }
              displayOptionsOpen={displayOptionsTrigger !== null}
              assistantAvatar={assistantAvatar.value}
              assistantName={assistantAvatar.name}
            />
          </div>
          <PluginSlot name="sidebar-footer" />
          <SidebarConnectionStatus />
          <SidebarQuotaWidget onOpenUsage={() => openSurface('usage')} />
          <div className="relative border-t border-zv-line/60 px-2 py-1.5">
            <OperatorAccountPopover
              isOpen={operatorMenuOpen}
              onClose={() => setOperatorMenuOpen(false)}
              onOpenPetDex={() => setPetDexOpen(true)}
              displayName={userProfile.displayName}
              handle={userProfile.handle}
            />
            <button
              type="button"
              data-testid="sidebar-profile-trigger"
              aria-expanded={operatorMenuOpen}
              aria-haspopup="menu"
              onClick={() => setOperatorMenuOpen((prev) => !prev)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer ${
                operatorMenuOpen || activeSurface === 'profile'
                  ? 'bg-zv-hover text-zv-primary'
                  : 'text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden text-[11px] font-semibold text-white ${activeProfileShape.className}`}
                style={userProfile.avatarDataUrl ? undefined : { backgroundColor: userProfile.avatarColor }}
              >
                {userProfile.avatarDataUrl && userProfile.avatarMediaKind === 'video' ? (
                  <video
                    src={userProfile.avatarDataUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : userProfile.avatarDataUrl ? (
                  <img
                    src={userProfile.avatarDataUrl}
                    alt={userProfile.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (userProfile.displayName.trim()[0] ?? 'Z').toUpperCase()
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-[12px] font-medium text-zv-primary">
                  {userProfile.displayName}
                </span>
                <span className="truncate text-[10.5px] text-zv-muted">
                  {userProfile.handle}
                </span>
              </span>
            </button>
          </div>
        </aside>

        <div className="relative z-30 h-full w-0 shrink-0">
          <div
            role="separator"
            aria-orientation="vertical"
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={MAX_SIDEBAR_WIDTH}
            aria-valuenow={Math.round(layout.leftSidebarWidth)}
            tabIndex={0}
            data-testid="left-sidebar-resize-handle"
            onMouseDown={handleSidebarResizeStart}
            onKeyDown={handleSidebarResizeKeyDown}
            className="group absolute inset-y-0 -right-[3px] w-[6px] cursor-col-resize flex items-stretch justify-center z-30 select-none outline-none focus-visible:ring-1 focus-visible:ring-zv-primary/60"
          >
            <div className="w-px h-full bg-zv-line/80 group-hover:w-[2px] group-hover:bg-zv-primary/50 group-active:w-[2px] group-active:bg-zv-primary/80 transition-all" />
          </div>
        </div>
      </div>

      {displayOptionsTrigger && (
        <DisplayOptionsPopover
          trigger={displayOptionsTrigger}
          onClose={() => setDisplayOptionsTrigger(null)}
        />
      )}

      <BotForgeModal
        isOpen={isForgeModalOpen}
        onClose={() => setIsForgeModalOpen(false)}
        onSave={(newBot) => {
          saveBot(newBot);
          setIsForgeModalOpen(false);
        }}
      />

      <PetDexModal
        isOpen={petDexOpen}
        onClose={() => setPetDexOpen(false)}
      />

      {activeContextMenuProject && (
        <ProjectContextMenu
          project={activeContextMenuProject}
          top={contextMenuTop}
          onClose={() => setActiveContextMenuProjectId(null)}
        />
      )}
    </>
  );
};
