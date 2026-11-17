import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from '../../icons';
import { BrandIcon } from './BrandIcons';
import { useTranslator } from '../../i18n';
import type {
  MarketplaceItem,
  MarketplaceTab,
  MarketplaceViewMode,
  ToolPermissionState,
  ConnectorTool,
  SkillFilterGroup,
  MarketplaceOperations,
  CustomItemPayload,
} from './types';

export interface MarketplaceViewProps {
  readonly operations?: MarketplaceOperations;
  readonly initialPlugins?: readonly MarketplaceItem[];
  readonly initialSkills?: readonly MarketplaceItem[];
  readonly initialTab?: MarketplaceTab;
  readonly initialMode?: MarketplaceViewMode;
  readonly renderProviders?: () => React.ReactNode;
  readonly activeProvidersCount?: number;
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

const DEFAULT_SAMPLE_TOOLS: readonly ConnectorTool[] = [
  { id: 'query_records', name: 'Query Records', description: 'Query structured records from this source', permission: 'allow' },
  { id: 'read_resource', name: 'Read Resource', description: 'Inspect detailed entity data and metadata', permission: 'allow' },
  { id: 'create_entry', name: 'Create Entry', description: 'Create new records or draft objects', permission: 'approval' },
  { id: 'update_entry', name: 'Update Entry', description: 'Modify existing records and entities', permission: 'approval' },
  { id: 'delete_entry', name: 'Delete Entry', description: 'Permanently remove resources', permission: 'deny' },
  { id: 'dispatch_action', name: 'Dispatch Action', description: 'Execute external API webhook or side-effect', permission: 'approval' },
];

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  operations,
  initialPlugins = [],
  initialSkills = [],
  initialTab,
  initialMode,
  renderProviders,
  activeProvidersCount,
  onNavigateBack,
  className,
}) => {
  const t = useTranslator();
  const [activeTab, setActiveTab] = useState<MarketplaceTab>(() => {
    if (initialTab) return initialTab;
    return renderProviders ? 'providers' : 'plugins';
  });
  const [viewMode, setViewMode] = useState<MarketplaceViewMode>(initialMode ?? 'discover');
  const [skillFilter, setSkillFilter] = useState<SkillFilterGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<MarketplaceItem | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [busyItems, setBusyItems] = useState<ReadonlySet<string>>(new Set());

  // Dynamic Catalog State
  const [plugins, setPlugins] = useState<readonly MarketplaceItem[]>(initialPlugins);
  const [skills, setSkills] = useState<readonly MarketplaceItem[]>(initialSkills);
  const [isLoading, setIsLoading] = useState(false);

  // Add Custom Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addType, setAddType] = useState<'mcp' | 'plugin' | 'skill'>('mcp');
  const [addName, setAddName] = useState('');
  const [addDesc, setAddDesc] = useState('');
  const [addCommand, setAddCommand] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadCatalog = async () => {
    if (!operations) return;
    setIsLoading(true);
    try {
      const [loadedPlugins, loadedSkills] = await Promise.all([
        operations.listPlugins(),
        operations.listSkills(),
      ]);
      setPlugins(loadedPlugins);
      setSkills(loadedSkills);
    } catch (err) {
      console.error('[MarketplaceView] Failed to refresh catalog:', err);
      showToast(t('marketplace.error.refresh'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, [operations]);

  const handleToggleInstall = async (item: MarketplaceItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (busyItems.has(item.id)) return;

    const nextState = !item.installed;
    setBusyItems((prev) => new Set(prev).add(item.id));

    try {
      let success = true;
      if (operations) {
        if (item.category === 'skills') {
          success = await operations.toggleSkillInstall(item, nextState);
        } else {
          success = await operations.togglePluginInstall(item, nextState);
        }
      }

      if (success) {
        const updater = (i: MarketplaceItem) =>
          i.id === item.id ? { ...i, installed: nextState } : i;

        if (item.category === 'skills') {
          setSkills((prev) => prev.map(updater));
        } else {
          setPlugins((prev) => prev.map(updater));
        }

        if (selectedItem?.id === item.id) {
          setSelectedItem((prev) => (prev ? { ...prev, installed: nextState } : null));
        }

        showToast(
          nextState
            ? `${t('marketplace.installed')}: ${item.name}`
            : `${t('marketplace.available')}: ${item.name}`
        );
      } else {
        showToast(`Operation failed for: ${item.name}`);
      }
    } catch (err) {
      console.error('[MarketplaceView] Error toggling install:', err);
      showToast(`Operation failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyItems((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleToolPermissionChange = async (
    item: MarketplaceItem,
    toolId: string,
    permission: ToolPermissionState
  ) => {
    try {
      if (operations?.updateToolPermission) {
        await operations.updateToolPermission(item.id, toolId, permission);
      }

      const updateTools = (tools?: readonly ConnectorTool[]) =>
        (tools ?? DEFAULT_SAMPLE_TOOLS).map((tool) =>
          tool.id === toolId ? { ...tool, permission } : tool
        );

      const updater = (i: MarketplaceItem) =>
        i.id === item.id ? { ...i, tools: updateTools(i.tools) } : i;

      setPlugins((prev) => prev.map(updater));
      setSkills((prev) => prev.map(updater));

      if (selectedItem?.id === item.id) {
        setSelectedItem((prev) => (prev ? { ...prev, tools: updateTools(prev.tools) } : null));
      }
    } catch (err) {
      console.error('[MarketplaceView] Error changing tool permission:', err);
      showToast('Could not update tool permission');
    }
  };

  const handleAddCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = addName.trim();
    if (!name) return;

    const payload: CustomItemPayload = {
      type: addType,
      name,
      description: addDesc.trim(),
      command: addCommand.trim(),
    };

    try {
      if (operations?.addCustomItem) {
        const ok = await operations.addCustomItem(payload);
        if (ok) {
          showToast(`Extension '${name}' added.`);
          setShowAddModal(false);
          setAddName('');
          setAddDesc('');
          setAddCommand('');
          await loadCatalog();
          return;
        }
      }
      showToast(t('marketplace.error.addCustom'));
    } catch (err) {
      console.error('[MarketplaceView] Failed adding custom item:', err);
      showToast(t('marketplace.error.saveItem'));
    }
  };

  // Grouped Collections
  const allConnectors = useMemo(
    () => plugins.filter((p) => p.section === 'channels' || p.category === 'connectors'),
    [plugins]
  );

  const activeCollection = useMemo(() => {
    if (activeTab === 'connectors') return allConnectors;
    if (activeTab === 'skills') return skills;
    if (activeTab === 'plugins') return plugins;
    return plugins;
  }, [activeTab, allConnectors, skills, plugins]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCollection.filter((i) => {
      if (activeTab === 'skills' && skillFilter !== 'all' && i.filterGroup !== skillFilter) {
        return false;
      }
      if (viewMode === 'yours' && !i.installed) {
        return false;
      }
      if (q) {
        return (
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeCollection, activeTab, skillFilter, viewMode, searchQuery]);

  // Yours Mode Table Inventory Items
  const installedItems = useMemo(
    () => [...plugins, ...skills].filter((i) => i.installed),
    [plugins, skills]
  );

  /* ---------------- CARD COMPONENT (2-Column Grid) ---------------- */
  const renderCard = (item: MarketplaceItem) => {
    const isBusy = busyItems.has(item.id);
    return (
      <div
        key={item.id}
        data-testid="customize-card"
        onClick={() => setSelectedItem(item)}
        className="group flex items-start justify-between p-3.5 rounded-xl border border-zv-line bg-zv-surface/40 hover:bg-zv-surface hover:border-zv-line-accent/50 transition-all cursor-pointer shadow-xs gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="shrink-0 pt-0.5">
            <BrandIcon name={item.brandIcon || item.id} size={36} />
          </div>
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-[13px] text-zv-primary truncate group-hover:text-zv-primary">
                {item.name}
              </span>
              {item.installed && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              )}
            </div>
            <p className="text-[11.5px] text-zv-secondary line-clamp-1 mt-0.5">
              {item.description}
            </p>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-zv-muted">
              <span>{item.author ? `by ${item.author}` : 'by Zavorth Core'}</span>
              {item.version && (
                <span>• v{item.version}</span>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 flex items-center pt-0.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => handleToggleInstall(item, e)}
            aria-label={item.installed ? t('marketplace.uninstall') : t('marketplace.install')}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
              item.installed
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500 hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-500'
                : 'bg-zv-canvas/80 border-zv-line text-zv-muted hover:text-zv-primary hover:border-zv-line-accent'
            } disabled:opacity-50`}
          >
            {isBusy ? (
              <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
            ) : item.installed ? (
              <Icon name="chrome.check" size={13} />
            ) : (
              <Icon name="chrome.plus" size={13} />
            )}
            <span className="sr-only">
              {item.installed ? t('marketplace.uninstall') : t('marketplace.install')}
            </span>
          </button>
        </div>
      </div>
    );
  };

  /* ---------------- DETAIL VIEW (Image 3 Parity) ---------------- */
  if (selectedItem) {
    const isBusy = busyItems.has(selectedItem.id);
    const tools = selectedItem.tools ?? DEFAULT_SAMPLE_TOOLS;
    const endpointDisplay =
      selectedItem.endpointUrl ||
      `mcp://${selectedItem.id.replace(/^channel-/, '')}.zavorth.internal/mcp`;

    return (
      <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-y-auto font-sans p-8 max-w-4xl mx-auto ${className || ''}`}>
        {/* Back Link */}
        <div className="flex items-center mb-6">
          <button
            type="button"
            onClick={() => setSelectedItem(null)}
            className="inline-flex items-center gap-1.5 text-xs text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            <Icon name="chrome.arrow-left" size={14} />
            <span>{t('common.search')}</span>
          </button>
        </div>

        {/* Header Block */}
        <div className="flex items-start justify-between pb-6 border-b border-zv-line gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <BrandIcon name={selectedItem.brandIcon || selectedItem.id} size={44} />
            <div className="min-w-0 flex flex-col">
              <h2 className="text-xl font-semibold text-zv-primary truncate">
                {selectedItem.name}
              </h2>
              <div className="flex items-center gap-2 mt-1 text-xs text-zv-muted font-mono truncate">
                <span>{endpointDisplay}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={(e) => handleToggleInstall(selectedItem, e)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                selectedItem.installed
                  ? 'bg-zv-surface hover:bg-zv-hover border-zv-line text-zv-primary hover:text-zv-danger hover:border-zv-danger/30'
                  : 'bg-zv-primary text-zv-canvas hover:opacity-90 border-transparent shadow-xs'
              } disabled:opacity-50`}
            >
              {isBusy ? (
                <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
              ) : selectedItem.installed ? (
                t('marketplace.disconnect')
              ) : (
                t('marketplace.connect')
              )}
            </button>
            <button
              type="button"
              className="p-1.5 rounded-lg border border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.moreOptions')}
            >
              <Icon name="chrome.dots" size={15} />
            </button>
          </div>
        </div>

        {/* Tool Permissions Section */}
        <div className="flex flex-col gap-5 mt-6">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-zv-primary">
              {t('marketplace.toolPermissions')}
            </h3>
            <p className="text-xs text-zv-secondary leading-relaxed max-w-2xl">
              {t('marketplace.toolPermissionsDesc')}
            </p>
          </div>

          {/* Interactive Tools Ledger */}
          <div className="flex flex-col rounded-xl border border-zv-line bg-zv-surface/30 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zv-line bg-zv-surface/50">
              <div className="flex items-center gap-2 text-xs font-medium text-zv-primary">
                <span>Interactive tools ({tools.length})</span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-zv-muted px-2.5 py-1 rounded-md bg-zv-canvas border border-zv-line">
                <span>{t('marketplace.permApproval')}</span>
                <Icon name="chrome.shield" size={12} />
              </div>
            </div>

            <div className="divide-y divide-zv-line">
              {tools.map((tool) => (
                <div
                  key={tool.id}
                  className="flex items-center justify-between px-4 py-3 hover:bg-zv-hover/40 transition-colors gap-4"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-medium text-zv-primary truncate">
                      {tool.name}
                    </span>
                    {tool.description && (
                      <span className="text-[11px] text-zv-muted truncate mt-0.5">
                        {tool.description}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 bg-zv-surface p-0.5 rounded-lg border border-zv-line shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'allow')}
                      title="Allow always"
                      className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                        tool.permission === 'allow'
                          ? 'bg-emerald-500/10 text-emerald-500 font-semibold shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <Icon name="chrome.check" size={11} />
                      <span className="hidden sm:inline">{t('marketplace.permAllow')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'approval')}
                      title="Needs approval before execution"
                      className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                        tool.permission === 'approval'
                          ? 'bg-amber-500/10 text-amber-500 font-semibold shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <Icon name="chrome.shield" size={11} />
                      <span className="hidden sm:inline">{t('marketplace.permApproval')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'deny')}
                      title="Deny execution"
                      className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                        tool.permission === 'deny'
                          ? 'bg-rose-500/10 text-rose-500 font-semibold shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <Icon name="chrome.x" size={11} />
                      <span className="hidden sm:inline">{t('marketplace.permDeny')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ephemeral Toast */}
        {toastMessage && (
          <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-zv-primary text-zv-canvas text-xs shadow-xl flex items-center gap-2">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  /* ---------------- MAIN CUSTOMIZE SURFACE ---------------- */
  return (
    <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans ${className || ''}`}>
      {/* 1. Top Navigation Bar (Claude Desktop Parity) */}
      <header className="px-6 pt-5 pb-4 border-b border-zv-line flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-zv-canvas shrink-0">
        <div className="flex items-center gap-4">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 rounded-md hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              title={t('marketplace.backToWorkspace')}
            >
              <Icon name="chrome.arrow-left" size={16} />
            </button>
          )}

          <h1 className="text-xl font-semibold tracking-tight text-zv-primary">
            {t('marketplace.title')}
          </h1>

          {/* Primary Category Pill Tabs */}
          <div className="flex items-center gap-1 bg-zv-surface/80 p-0.5 rounded-full border border-zv-line ml-2">
            <button
              type="button"
              onClick={() => setActiveTab('skills')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'skills'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
              data-testid="tab-skills"
            >
              {t('marketplace.tab.skills')}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('connectors')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'connectors'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
              data-testid="tab-connectors"
            >
              {t('marketplace.tab.connectors')}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('plugins')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'plugins'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
              data-testid="tab-plugins"
            >
              {t('marketplace.pluginsTab')}
            </button>

            {renderProviders && (
              <button
                type="button"
                onClick={() => setActiveTab('providers')}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'providers'
                    ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                data-testid="tab-providers"
              >
                <span>{t('settings.tab.providers')}</span>
                {activeProvidersCount !== undefined && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-surface text-zv-muted">
                    {activeProvidersCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Right Section: Mode Toggle, Search & Add Button */}
        <div className="flex items-center gap-3">
          {/* Mode Switcher: [Yours] [Discover] */}
          <div className="flex items-center gap-0.5 bg-zv-surface/80 p-0.5 rounded-full border border-zv-line">
            <button
              type="button"
              onClick={() => setViewMode('yours')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'yours'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t('marketplace.mode.yours')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('discover')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'discover'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t('marketplace.mode.discover')}
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-56">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full h-7 pl-7 pr-6 rounded-lg bg-zv-surface border border-zv-line text-xs text-zv-primary placeholder-zv-muted focus:outline-none focus:border-zv-line-accent transition-colors"
            />
            <Icon name="chrome.search" size={12} className="absolute left-2.5 top-2 text-zv-muted" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1.5 text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.clearSearch')}
              >
                <Icon name="chrome.x" size={11} />
              </button>
            )}
          </div>

          {/* Add Extension Button */}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="h-7 px-3 rounded-full border border-zv-line bg-zv-surface hover:bg-zv-hover text-xs font-medium text-zv-primary flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Icon name="chrome.plus" size={12} />
            <span>{t('action.add')}</span>
          </button>
        </div>
      </header>

      {/* 2. Scrollable Surface Body */}
      <main className="flex-1 overflow-y-auto px-6 py-6 scrollbar-thin">
        {activeTab === 'providers' && renderProviders ? (
          <div className="w-full max-w-4xl mx-auto">
            {renderProviders()}
          </div>
        ) : viewMode === 'yours' ? (
          /* ---------------- YOURS MODE (Image 4 Parity) ---------------- */
          <div className="max-w-4xl mx-auto flex flex-col gap-4">
            <div className="rounded-xl border border-zv-line bg-zv-surface/20 overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zv-line bg-zv-surface/60 text-zv-muted uppercase text-[10.5px] font-medium tracking-wider">
                    <th className="py-2.5 px-4 font-medium">{t('marketplace.column.connector')}</th>
                    <th className="py-2.5 px-4 font-medium">{t('marketplace.column.type')}</th>
                    <th className="py-2.5 px-4 font-medium text-right">{t('marketplace.column.status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zv-line">
                  {installedItems.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-zv-muted">
                        No installed extensions or connectors yet. Switch to Discover to add some.
                      </td>
                    </tr>
                  ) : (
                    installedItems.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className="hover:bg-zv-hover/40 transition-colors cursor-pointer group"
                      >
                        <td className="py-3 px-4 flex items-center gap-3">
                          <BrandIcon name={item.brandIcon || item.id} size={26} />
                          <span className="font-medium text-zv-primary group-hover:text-zv-primary">
                            {item.name}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zv-secondary">
                          <span className="px-2 py-0.5 rounded bg-zv-surface text-[11px] border border-zv-line">
                            {item.typeLabel || 'Desktop'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => handleToggleInstall(item, e)}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-zv-line bg-zv-canvas hover:bg-zv-hover text-zv-muted hover:text-zv-danger hover:border-zv-danger/30 transition-colors cursor-pointer"
                          >
                            {t('marketplace.disconnect')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ---------------- DISCOVER MODE (Images 1 & 2 Parity) ---------------- */
          <div className="max-w-4xl mx-auto flex flex-col gap-7">
            {/* Featured Hero Showcase Card */}
            <div className="relative rounded-2xl border border-zv-line bg-gradient-to-br from-emerald-950/20 via-zinc-900/40 to-slate-900/30 p-8 text-center overflow-hidden shadow-xs">
              <div className="flex flex-col items-center max-w-lg mx-auto">
                <span className="text-[10px] tracking-widest font-semibold uppercase text-emerald-400/90 mb-1">
                  {t('marketplace.curatedBy')}
                </span>
                <h2 className="text-xl font-bold text-zv-primary tracking-tight">
                  {t('marketplace.hero.designTitle')}
                </h2>
                <p className="text-xs text-zv-secondary mt-1 leading-relaxed">
                  {t('marketplace.hero.designDesc')}
                </p>

                {/* App Logos Dock */}
                <div className="flex items-center justify-center gap-3 mt-5 p-2 rounded-2xl bg-black/20 border border-zv-line/40 backdrop-blur-sm">
                  <BrandIcon name="canva" size={32} />
                  <BrandIcon name="figma" size={32} />
                  <BrandIcon name="slack" size={32} />
                  <BrandIcon name="notion" size={32} />
                  <BrandIcon name="linear" size={32} />
                  <BrandIcon name="gdrive" size={32} />
                </div>

                {/* Action CTA */}
                <button
                  type="button"
                  onClick={() => {
                    const firstUninstalled = visibleItems.find((i) => !i.installed);
                    if (firstUninstalled) setSelectedItem(firstUninstalled);
                  }}
                  className="mt-5 px-5 py-1.5 rounded-full bg-zv-surface hover:bg-zv-hover border border-zv-line text-xs font-semibold text-zv-primary transition-colors cursor-pointer shadow-xs"
                >
                  {t('marketplace.hero.explore')}
                </button>
              </div>
            </div>

            {/* Sub-filter for Skills */}
            {activeTab === 'skills' && (
              <div className="flex items-center gap-1 bg-zv-surface p-0.5 rounded-lg border border-zv-line self-start">
                {(['all', 'personal', 'system'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setSkillFilter(filter)}
                    className={`h-6 px-3 rounded-md text-[11px] font-medium transition-colors cursor-pointer capitalize ${
                      skillFilter === filter
                        ? 'bg-zv-canvas text-zv-primary shadow-xs'
                        : 'text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {filter === 'all'
                      ? t('marketplace.filterAll')
                      : filter === 'personal'
                      ? t('marketplace.filterPersonal')
                      : t('marketplace.filterSystem')}
                  </button>
                ))}
              </div>
            )}

            {/* Section Header & 2-Column Responsive Card Grid */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-zv-primary">
                    {activeTab === 'connectors'
                      ? t('marketplace.topConnectors')
                      : activeTab === 'skills'
                      ? t('marketplace.skillsTab')
                      : t('marketplace.forYou')}
                  </h3>
                  <span className="text-[11px] px-2 py-0.2 rounded-full bg-zv-surface text-zv-muted border border-zv-line">
                    {visibleItems.length}
                  </span>
                </div>
                <span className="text-xs text-zv-muted hover:text-zv-primary cursor-pointer transition-colors">
                  {t('marketplace.showAll')} →
                </span>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center p-12 text-zv-muted text-xs gap-2">
                  <span className="animate-spin inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full" />
                  <span>{t('common.loading')}</span>
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 border border-dashed border-zv-line rounded-xl text-center">
                  <span className="text-xs font-medium text-zv-primary">{t('marketplace.emptyTitle')}</span>
                  <span className="text-[11px] text-zv-muted mt-1">{t('marketplace.emptyBody')}</span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3.5">
                  {visibleItems.map(renderCard)}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* 3. Add Custom Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-zv-canvas border border-zv-line shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 border-b border-zv-line flex items-center justify-between">
              <div>
                <span className="font-semibold text-sm text-zv-primary">
                  {t('marketplace.addCustomTitle')}
                </span>
                <p className="text-[11px] text-zv-muted mt-0.5">
                  {t('marketplace.customizeBody')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-zv-muted hover:text-zv-primary p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <Icon name="chrome.x" size={13} />
              </button>
            </div>

            <form onSubmit={handleAddCustomSubmit} className="p-5 flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">Extension Type</label>
                <div className="grid grid-cols-3 p-0.5 rounded-lg bg-zv-surface border border-zv-line text-center text-xs">
                  {(['mcp', 'plugin', 'skill'] as const).map((tType) => (
                    <button
                      key={tType}
                      type="button"
                      onClick={() => setAddType(tType)}
                      className={`py-1 rounded-md capitalize transition-colors cursor-pointer ${
                        addType === tType
                          ? 'bg-zv-canvas text-zv-primary shadow-xs font-medium'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {tType.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('marketplace.extensionName')} *
                </label>
                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder={t('marketplace.extensionNamePlaceholder')}
                  required
                  className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('marketplace.description')}
                </label>
                <input
                  type="text"
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder={t('marketplace.descriptionPlaceholder')}
                  className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('marketplace.executionCommand')}
                </label>
                <input
                  type="text"
                  value={addCommand}
                  onChange={(e) => setAddCommand(e.target.value)}
                  placeholder="npx -y @modelcontextprotocol/server-filesystem"
                  className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary font-mono outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zv-line mt-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  {t('action.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-md bg-zv-primary text-zv-canvas hover:opacity-90 font-medium transition-opacity cursor-pointer shadow-xs"
                >
                  {t('marketplace.addCustom')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Ephemeral Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2 rounded-lg bg-zv-primary text-zv-canvas text-xs shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-150">
          {toastMessage}
        </div>
      )}
    </div>
  );
};
