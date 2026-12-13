import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconSearch,
  IconPlus,
  IconLayoutSidebar,
  IconSettings,
  IconMessageCircle,
  IconRobot,
  IconFile,
  IconFolder,
  IconPalette,
  IconServer,
  IconInfoCircle,
  IconSparkles,
  IconCalendar,
  IconX,
  IconTerminal,
  IconWorld,
  IconGitBranch,
  IconLayoutColumns,
  IconMoon,
  IconSun,
  IconDeviceDesktop,
  IconZoomIn,
  IconZoomOut,
  IconZoomReset,
  IconActivity,
  IconChartBar,
  IconBox,
  IconUsersGroup,
  IconUpload,
} from '@tabler/icons-react';
import { useTranslator, type MessageKey, type BotSummary } from '@zavorth/ui';

import {
  sessionsStore,
  botsStore,
  projectsStore,
  activeSessionIdStore,
  splitSessionIdStore,
  setSplitSession,
  setActiveSession,
  createNewSession,
  setSelectedBotId,
  spawnBotSession,
  updateActiveWorkspace,
  openBotCreator,
  promptImportConversationFile,
} from '@/core/session/SessionBus';
import type { WorkspaceSession } from '@/core/session/types';
import { fileTreeStore, openFileInEditor } from '@/core/workspace/WorkspaceFilesBus';
import type { FileTreeNode, ProjectRecord } from '../../../electron/bridge/IpcContracts.js';
import { openSettings, type DesktopSettingsTabId } from '@/core/settings/SettingsBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  toggleRightPane,
  openRightPaneTab,
  adjustUiScaleAction,
  resetUiScaleAction,
  toggleZenFocusMode,
} from '@/core/workspace/workspaceLayoutStorage';
import { setDisplayPreference } from '@/core/theme/CustomThemeBus';

export interface CommandPaletteModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onToggleSidebar?: () => void;
}

export type PaletteCategory = 'actions' | 'settings' | 'sessions' | 'bots' | 'files' | 'projects';

export interface PaletteItem {
  readonly id: string;
  readonly category: PaletteCategory;
  readonly categoryLabel: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly icon: React.ReactNode;
  readonly onSelect: () => void;
  readonly keywords?: readonly string[];
  readonly shortcut?: string;
}

export interface PaletteItemFactoryOptions {
  readonly translate?: (key: MessageKey, params?: Record<string, string | number>) => string;
  readonly onToggleSidebar?: () => void;
  readonly sessions?: readonly WorkspaceSession[];
  readonly bots?: readonly BotSummary[];
  readonly projects?: readonly ProjectRecord[];
  readonly flatFiles?: readonly FileTreeNode[];
}

export function flattenFiles(nodes: readonly FileTreeNode[]): readonly FileTreeNode[] {
  const result: FileTreeNode[] = [];
  const traverse = (list: readonly FileTreeNode[]) => {
    for (const node of list) {
      if (!node.isDirectory) {
        result.push(node);
      }
      if (node.children && node.children.length > 0) {
        traverse(node.children);
      }
    }
  };
  traverse(nodes);
  return result;
}

export function buildPaletteItems(options: PaletteItemFactoryOptions): readonly PaletteItem[] {
  const t = options.translate ?? ((key: MessageKey, _params?: Record<string, string | number>) => key);
  const items: PaletteItem[] = [];

  // 1. Actions
  const actionCategoryLabel = t('commandPalette.commands') || 'Actions';
  items.push({
    id: 'action-new-session',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('sidebar.newChat') || 'New session',
    subtitle: t('commandPalette.action.newSessionDesc'),
    icon: <IconPlus size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+N',
    onSelect: () => {
      openSurface('workspace');
      createNewSession();
    },
    keywords: ['new session', 'new', 'chat', 'conversation', 'session', 'start'],
  });

  if (options.onToggleSidebar) {
    items.push({
      id: 'action-toggle-sidebar',
      category: 'actions',
      categoryLabel: actionCategoryLabel,
      title: t('sidebar.toggle') || 'Toggle sidebar',
      subtitle: t('commandPalette.action.toggleSidebarDesc'),
      icon: <IconLayoutSidebar size={15} stroke={1.4} aria-hidden="true" />,
      onSelect: () => {
        options.onToggleSidebar?.();
      },
      keywords: ['sidebar', 'hide', 'show', 'panel', 'rail', 'collapse'],
    });
  }

  items.push({
    id: 'action-open-settings',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.settings') || 'Open Settings',
    subtitle: t('commandPalette.action.openSettingsDesc'),
    icon: <IconSettings size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+,',
    onSelect: () => {
      openSettings();
    },
    keywords: ['settings', 'preferences', 'config', 'options'],
  });

  items.push({
    id: 'action-open-marketplace',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openMarketplace'),
    subtitle: t('commandPalette.action.openMarketplaceDesc'),
    icon: <IconSparkles size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('marketplace');
    },
    keywords: ['marketplace', 'skills', 'plugins', 'store', 'tools'],
  });

  items.push({
    id: 'action-open-bots',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openBots'),
    subtitle: t('commandPalette.action.openBotsDesc'),
    icon: <IconRobot size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('bots');
      openBotCreator();
    },
    keywords: ['bots', 'agent', 'studio', 'forge', 'creator'],
  });

  items.push({
    id: 'action-open-rooms',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('roomsSurface.title') || 'Swarm Rooms',
    subtitle: t('roomsSurface.subtitle') || 'Multi-agent rooms and transcripts',
    icon: <IconUsersGroup size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('rooms');
    },
    keywords: ['rooms', 'salas', 'swarm', 'multi-agent', 'group'],
  });

  items.push({
    id: 'action-open-usage',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('blocoC.usage.title'),
    subtitle: t('blocoC.usage.subtitle'),
    icon: <IconChartBar size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSettings('usage');
    },
    keywords: ['usage', 'uso', 'costs', 'custos', 'tokens', 'analytics', 'settings'],
  });

  items.push({
    id: 'action-open-artifacts',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('blocoC.artifacts.title'),
    subtitle: t('blocoC.artifacts.subtitle'),
    icon: <IconBox size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSettings('artifacts');
    },
    keywords: ['artifacts', 'artefatos', 'library', 'files', 'exports', 'settings'],
  });

  items.push({
    id: 'action-open-scheduled',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openScheduled'),
    subtitle: t('commandPalette.action.openScheduledDesc'),
    icon: <IconCalendar size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('scheduled');
    },
    keywords: ['scheduled', 'cron', 'automation', 'tasks', 'timers'],
  });

  // Tool Panel & Workspace Actions
  items.push({
    id: 'action-toggle-right-panel',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: (t('commandPalette.action.toggleRightPanel') || 'Toggle Tool Panel').replace(/\s*\(Ctrl\+Shift\+B\)/i, ''),
    subtitle: t('commandPalette.action.toggleRightPanelDesc'),
    icon: <IconLayoutColumns size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+Shift+B',
    onSelect: () => {
      openSurface('workspace');
      toggleRightPane();
    },
    keywords: ['panel', 'right panel', 'sidebar', 'preview', 'hide', 'show', 'toggle'],
  });

  items.push({
    id: 'action-open-terminal',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openTerminal'),
    subtitle: t('commandPalette.action.openTerminalDesc'),
    icon: <IconTerminal size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      openRightPaneTab('terminal');
    },
    keywords: ['terminal', 'console', 'cli', 'bash', 'shell', 'sh', 'pty', 'cmd'],
  });

  items.push({
    id: 'action-open-files',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openFiles'),
    subtitle: t('commandPalette.action.openFilesDesc'),
    icon: <IconFolder size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      openRightPaneTab('files');
    },
    keywords: ['files', 'explorer', 'file tree', 'workspace files', 'browse', 'code'],
  });

  items.push({
    id: 'action-open-browser',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openBrowser'),
    subtitle: t('commandPalette.action.openBrowserDesc'),
    icon: <IconWorld size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      openRightPaneTab('browser');
    },
    keywords: ['browser', 'web', 'preview', 'localhost', 'dev server', 'url', 'http'],
  });

  items.push({
    id: 'action-open-changes',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openChanges'),
    subtitle: t('commandPalette.action.openChangesDesc'),
    icon: <IconGitBranch size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      openRightPaneTab('changes');
    },
    keywords: ['changes', 'git', 'diff', 'modified', 'working tree', 'branch', 'vcs'],
  });

  items.push({
    id: 'action-open-watches',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.openWatches'),
    subtitle: t('commandPalette.action.openWatchesDesc'),
    icon: <IconActivity size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      openRightPaneTab('watches');
    },
    keywords: ['watches', 'auto-run', 'autorun', 'watcher', 'on save', 'zero token', 'port', 'test'],
  });

  items.push({
    id: 'action-toggle-split',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.toggleSplit'),
    subtitle: t('commandPalette.action.toggleSplitDesc'),
    icon: <IconLayoutColumns size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('workspace');
      const currentSplit = splitSessionIdStore.get();
      if (currentSplit) {
        setSplitSession(null);
      } else {
        const activeId = activeSessionIdStore.get();
        const other = (options.sessions ?? []).find((s) => s.id !== activeId);
        if (other) {
          setSplitSession(other.id);
        }
      }
    },
    keywords: ['split', 'dual', 'side by side', 'compare', 'screen', 'columns'],
  });

  items.push({
    id: 'action-toggle-zen-focus',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('island.mode.compact'),
    subtitle: 'Zen / Focus Mode',
    icon: <IconSparkles size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+Shift+Z',
    onSelect: () => {
      openSurface('workspace');
      toggleZenFocusMode();
    },
    keywords: ['zen', 'focus', 'modo foco', 'distraction free', 'minimal', 'reading'],
  });

  items.push({
    id: 'action-open-codex',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: 'Codex',
    subtitle: t('sidebar.codex'),
    icon: <IconFile size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSurface('codex');
    },
    keywords: ['codex', 'study', 'estudo', 'knowledge', 'notes', 'library'],
  });

  const settingsCategoryLabel = t('commandPalette.settings') || 'Settings';

  items.push({
    id: 'action-open-memory-settings',
    category: 'settings',
    categoryLabel: settingsCategoryLabel,
    title: t('settings.panel.memory.title'),
    subtitle: t('settings.panel.memory.description'),
    icon: <IconSettings size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      openSettings('memory');
    },
    keywords: ['memory', 'recall', 'context'],
  });

  items.push({
    id: 'action-import-conversation',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('sidebar.importConversation'),
    subtitle: t('sidebar.importConversationDesc'),
    icon: <IconUpload size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      promptImportConversationFile(() => openSurface('workspace'));
    },
    keywords: ['import', 'importar', 'json', 'markdown', 'chat', 'session', 'transcript'],
  });

  // UI Zoom Scale Actions
  items.push({
    id: 'action-zoom-in',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.zoomIn'),
    subtitle: t('commandPalette.action.zoomInDesc'),
    icon: <IconZoomIn size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+=',
    onSelect: () => {
      adjustUiScaleAction(0.1);
    },
    keywords: ['zoom', 'scale', 'larger', 'bigger', 'zoom in', 'magnify', 'ui scale'],
  });

  items.push({
    id: 'action-zoom-out',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.zoomOut'),
    subtitle: t('commandPalette.action.zoomOutDesc'),
    icon: <IconZoomOut size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+-',
    onSelect: () => {
      adjustUiScaleAction(-0.1);
    },
    keywords: ['zoom', 'scale', 'smaller', 'zoom out', 'shrink', 'ui scale'],
  });

  items.push({
    id: 'action-zoom-reset',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.resetZoom'),
    subtitle: t('commandPalette.action.resetZoomDesc'),
    icon: <IconZoomReset size={15} stroke={1.4} aria-hidden="true" />,
    shortcut: 'Ctrl+0',
    onSelect: () => {
      resetUiScaleAction();
    },
    keywords: ['zoom', 'scale', 'reset', 'default', 'reset zoom', '100%', 'ui scale'],
  });

  // Theme Switching Actions
  items.push({
    id: 'action-theme-dark',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.themeDark'),
    subtitle: t('commandPalette.action.themeDarkDesc'),
    icon: <IconMoon size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      setDisplayPreference('mode', 'dark');
    },
    keywords: ['dark', 'theme', 'night', 'mode', 'black'],
  });

  items.push({
    id: 'action-theme-light',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.themeLight'),
    subtitle: t('commandPalette.action.themeLightDesc'),
    icon: <IconSun size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      setDisplayPreference('mode', 'light');
    },
    keywords: ['light', 'theme', 'day', 'mode', 'white'],
  });

  items.push({
    id: 'action-theme-system',
    category: 'actions',
    categoryLabel: actionCategoryLabel,
    title: t('commandPalette.action.themeSystem'),
    subtitle: t('commandPalette.action.themeSystemDesc'),
    icon: <IconDeviceDesktop size={15} stroke={1.4} aria-hidden="true" />,
    onSelect: () => {
      setDisplayPreference('mode', 'system');
    },
    keywords: ['system', 'theme', 'os', 'auto', 'mode'],
  });

  // 2. Settings Tabs
  const settingsTabs: readonly { readonly id: DesktopSettingsTabId; readonly title: string; readonly icon: React.ReactNode }[] = [
    { id: 'general', title: t('commandPalette.settingsTab.general'), icon: <IconSettings size={15} stroke={1.4} aria-hidden="true" /> },
    { id: 'appearance', title: t('commandPalette.settingsTab.appearance'), icon: <IconPalette size={15} stroke={1.4} aria-hidden="true" /> },
    { id: 'providers', title: t('commandPalette.settingsTab.providers'), icon: <IconServer size={15} stroke={1.4} aria-hidden="true" /> },
    { id: 'about', title: t('commandPalette.settingsTab.about'), icon: <IconInfoCircle size={15} stroke={1.4} aria-hidden="true" /> },
  ];

  for (const tab of settingsTabs) {
    items.push({
      id: `settings-${tab.id}`,
      category: 'settings',
      categoryLabel: settingsCategoryLabel,
      title: tab.title,
      subtitle: tab.title,
      icon: tab.icon,
      onSelect: () => {
        openSettings(tab.id);
      },
      keywords: ['settings', tab.id, tab.title.toLowerCase()],
    });
  }

  // 3. Sessions (including searchable message excerpts)
  const sessionsCategoryLabel = t('commandPalette.sessions') || 'Sessions';
  for (const session of options.sessions ?? []) {
    const messageExcerpts = (session.messages ?? [])
      .slice(-24)
      .map((m) => (typeof m.content === 'string' ? m.content.trim().slice(0, 240) : ''))
      .filter(Boolean);
    const latestExcerpt = messageExcerpts[messageExcerpts.length - 1] ?? '';
    const baseSubtitle = session.workspaceName ? `Project: ${session.workspaceName}` : 'Session';

    items.push({
      id: `session-${session.id}`,
      category: 'sessions',
      categoryLabel: sessionsCategoryLabel,
      title: session.title || 'Untitled Session',
      subtitle: latestExcerpt ? `${baseSubtitle} · ${latestExcerpt.slice(0, 72)}` : baseSubtitle,
      icon: <IconMessageCircle size={15} stroke={1.4} aria-hidden="true" />,
      onSelect: () => {
        openSurface('workspace');
        setActiveSession(session.id);
      },
      keywords: [session.title, session.workspaceName ?? '', 'session', 'chat', ...messageExcerpts],
    });
  }

  // 4. Bots
  for (const bot of options.bots ?? []) {
    items.push({
      id: `bot-${bot.id}`,
      category: 'bots',
      categoryLabel: 'Bots',
      title: bot.name,
      subtitle: bot.role || bot.mandate || 'Specialized AI Bot',
      icon: <IconRobot size={15} stroke={1.4} aria-hidden="true" />,
      onSelect: () => {
        setSelectedBotId(bot.id);
        openSurface('workspace');
        void spawnBotSession(bot.id);
      },
      keywords: [bot.name, bot.role ?? '', bot.mandate ?? '', bot.modelPreference ?? '', 'bot', 'agent'],
    });
  }

  // 5. Projects
  for (const proj of options.projects ?? []) {
    items.push({
      id: `project-${proj.id}`,
      category: 'projects',
      categoryLabel: 'Projects',
      title: proj.name,
      subtitle: proj.path,
      icon: <IconFolder size={15} stroke={1.4} aria-hidden="true" />,
      onSelect: () => {
        openSurface('workspace');
        void updateActiveWorkspace(proj);
      },
      keywords: [proj.name, proj.path, 'project', 'workspace'],
    });
  }

  // 6. Workspace Files
  const filesCategoryLabel = t('commandPalette.files') || 'Workspace files';
  for (const file of options.flatFiles ?? []) {
    items.push({
      id: `file-${file.path}`,
      category: 'files',
      categoryLabel: filesCategoryLabel,
      title: file.name,
      subtitle: file.relativePath,
      icon: <IconFile size={15} stroke={1.4} aria-hidden="true" />,
      onSelect: () => {
        openSurface('workspace');
        void openFileInEditor(file);
      },
      keywords: [file.name, file.relativePath, file.path, 'file', 'code'],
    });
  }

  return items;
}

export function filterPaletteItems(items: readonly PaletteItem[], query: string): readonly PaletteItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return items;
  }

  return items.filter((item) => {
    if (item.title.toLowerCase().includes(trimmed)) return true;
    if (item.subtitle?.toLowerCase().includes(trimmed)) return true;
    if (item.categoryLabel.toLowerCase().includes(trimmed)) return true;
    if (item.keywords?.some((k) => k.toLowerCase().includes(trimmed))) return true;
    return false;
  });
}

function buildMessageExcerpt(content: string, query: string): string {
  const compact = content.replace(/\s+/g, ' ').trim();
  if (!query) return compact.slice(0, 96);
  const idx = compact.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return compact.slice(0, 96);
  const start = Math.max(0, idx - 24);
  const end = Math.min(compact.length, idx + query.length + 64);
  return `${start > 0 ? '…' : ''}${compact.slice(start, end)}${end < compact.length ? '…' : ''}`;
}

export function buildMessageSearchItems(
  sessions: readonly WorkspaceSession[],
  query: string,
  translate: (key: MessageKey, params?: Record<string, string | number>) => string,
): readonly PaletteItem[] {
  const trimmed = query.trim().toLowerCase();
  const categoryLabel = translate('commandPalette.modeMessages');
  const hits: PaletteItem[] = [];

  for (const session of sessions) {
    const msgs = session.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const msg = msgs[i];
      if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
      if (trimmed && !msg.content.toLowerCase().includes(trimmed)) continue;
      const roleLabel =
        msg.role === 'assistant'
          ? translate('chat.role.assistant')
          : msg.role === 'system'
            ? translate('chat.role.system')
            : translate('chat.role.user');
      hits.push({
        id: `msg-hit-${session.id}-${msg.id}`,
        category: 'sessions',
        categoryLabel,
        title: session.title || translate('chat.thread.fallbackTitle'),
        subtitle: `${roleLabel}: ${buildMessageExcerpt(msg.content, trimmed)}`,
        icon: <IconMessageCircle size={15} stroke={1.4} aria-hidden="true" />,
        onSelect: () => {
          openSurface('workspace');
          setActiveSession(session.id);
          if (typeof window !== 'undefined') {
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('zavorth:focus-message', {
                  detail: { sessionId: session.id, messageId: msg.id },
                }),
              );
            }, 60);
          }
        },
      });
      if (hits.length >= 60) return hits;
    }
  }
  return hits;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onToggleSidebar,
}) => {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'all' | 'messages'>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sessions = useStore(sessionsStore);
  const bots = useStore(botsStore);
  const projects = useStore(projectsStore);
  const fileTree = useStore(fileTreeStore);

  const flatFiles = useMemo(() => flattenFiles(fileTree), [fileTree]);

  // Reset query and selected index whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSearchMode('all');
      setSelectedIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    }
  }, [isOpen]);

  const allItems: readonly PaletteItem[] = useMemo(() => {
    return buildPaletteItems({
      translate: (key, params) => t(key, params),
      onToggleSidebar,
      sessions,
      bots,
      projects,
      flatFiles,
    });
  }, [t, onToggleSidebar, sessions, bots, projects, flatFiles]);

  const messageSearchItems: readonly PaletteItem[] = useMemo(() => {
    if (searchMode !== 'messages') return [];
    return buildMessageSearchItems(sessions, query, (key, params) => t(key, params));
  }, [searchMode, sessions, query, t]);

  const filteredItems: readonly PaletteItem[] = useMemo(() => {
    if (searchMode === 'messages') {
      return messageSearchItems;
    }
    return filterPaletteItems(allItems, query);
  }, [searchMode, messageSearchItems, allItems, query]);

  // Adjust selected index if it falls outside boundaries
  useEffect(() => {
    if (selectedIndex >= filteredItems.length) {
      setSelectedIndex(Math.max(0, filteredItems.length - 1));
    }
  }, [filteredItems.length, selectedIndex]);

  const handleSelectCurrent = useCallback(() => {
    const selected = filteredItems[selectedIndex];
    if (selected) {
      selected.onSelect();
      onClose();
    }
  }, [filteredItems, selectedIndex, onClose]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (filteredItems.length > 0 ? (prev - 1 + filteredItems.length) % filteredItems.length : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSelectCurrent();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    },
    [filteredItems.length, handleSelectCurrent, onClose],
  );

  if (!isOpen) return null;

  const emptyText = t('commandPalette.empty') || 'No matching results';
  const placeholderText =
    t('commandPalette.placeholder') || 'Search sessions, files, commands, or settings...';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 select-none"
      onClick={onClose}
      data-testid="command-palette-modal"
    >
      <div
        className="w-full max-w-xl bg-zv-raised border border-zv-line rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh] text-zv-primary motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:slide-in-from-top-2 motion-safe:duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center h-11 px-4 border-b border-zv-line/70 gap-2.5 bg-zv-canvas">
          <IconSearch size={16} stroke={1.5} className="text-zv-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={
              searchMode === 'messages'
                ? t('commandPalette.messagesPlaceholder')
                : placeholderText
            }
            className="flex-1 bg-transparent border-none outline-none text-[13px] text-zv-primary placeholder:text-zv-muted focus:ring-0 focus:outline-none"
            data-testid="command-palette-input"
          />
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken p-0.5 border border-zv-line/60 text-[11px] shrink-0">
            <button
              type="button"
              data-testid="command-palette-mode-all"
              onClick={() => {
                setSearchMode('all');
                setSelectedIndex(0);
              }}
              className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                searchMode === 'all'
                  ? 'bg-zv-raised text-zv-primary shadow-2xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t('commandPalette.modeAll')}
            </button>
            <button
              type="button"
              data-testid="command-palette-mode-messages"
              onClick={() => {
                setSearchMode('messages');
                setSelectedIndex(0);
              }}
              className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                searchMode === 'messages'
                  ? 'bg-zv-raised text-zv-primary shadow-2xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t('commandPalette.modeMessages')}
            </button>
          </div>
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors cursor-pointer"
              title={t('action.clearSearch')}
              aria-label={t('action.clearSearch')}
            >
              <IconX size={14} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zv-muted bg-zv-sunken border border-zv-line/50 rounded">
              Esc
            </kbd>
          )}
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto p-1.5 scrollbar-thin max-h-[50vh] divide-none"
          data-testid="command-palette-list"
        >
          {filteredItems.length === 0 ? (
            <div
              className="py-12 text-center text-zv-muted text-[13px] flex flex-col items-center justify-center gap-1.5"
              data-testid="command-palette-empty"
            >
              <IconSearch size={22} className="opacity-40" aria-hidden="true" />
              <span>{emptyText}</span>
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const isSelected = index === selectedIndex;
              const showHeader = index === 0 || item.category !== filteredItems[index - 1].category;
              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-medium text-zv-muted select-none">
                      {item.categoryLabel}
                    </div>
                  )}
                  <div
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={`h-9 px-3 rounded-lg flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-zv-hover text-zv-primary'
                        : 'text-zv-secondary hover:bg-zv-hover/60'
                    }`}
                    data-testid="command-palette-item"
                    data-selected={isSelected}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`shrink-0 flex items-center justify-center transition-colors ${
                          isSelected ? 'text-zv-primary' : 'text-zv-muted'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[12.5px] truncate font-medium ${
                            isSelected ? 'text-zv-primary' : ''
                          }`}
                        >
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className="text-[11px] text-zv-muted/70 truncate hidden sm:inline">
                            {item.subtitle}
                          </span>
                        )}
                      </div>
                    </div>

                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zv-muted bg-zv-sunken/60 border border-zv-line/50 rounded shrink-0 ml-2">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer Navigation Hints */}
        <div className="px-3.5 py-2 border-t border-zv-line/60 bg-zv-canvas/60 text-[11px] text-zv-muted flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.2 bg-zv-sunken rounded border border-zv-line/40 font-mono text-[9.5px]">↑↓</kbd>
              <span>{t('commandPalette.hintNavigate')}</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.2 bg-zv-sunken rounded border border-zv-line/40 font-mono text-[9.5px]">↵</kbd>
              <span>{t('commandPalette.hintSelect')}</span>
            </span>
          </div>
          <span className="text-zv-muted/70">{t('commandPalette.itemsCount', { count: filteredItems.length })}</span>
        </div>
      </div>
    </div>
  );
};
