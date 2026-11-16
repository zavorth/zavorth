import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from '../../icons';
import { BrandIcon } from './BrandIcons';
import { useTranslator } from '../../i18n';
import type {
  MarketplaceItem,
  MarketplaceTab,
  SkillFilterGroup,
  MarketplaceOperations,
  CustomItemPayload,
} from './types';

export interface MarketplaceViewProps {
  readonly operations?: MarketplaceOperations;
  readonly initialPlugins?: readonly MarketplaceItem[];
  readonly initialSkills?: readonly MarketplaceItem[];
  readonly initialTab?: MarketplaceTab;
  readonly renderProviders?: () => React.ReactNode;
  readonly activeProvidersCount?: number;
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  operations,
  initialPlugins = [],
  initialSkills = [],
  initialTab,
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
  const [skillFilter, setSkillFilter] = useState<SkillFilterGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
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

  const handleToggleInstall = async (item: MarketplaceItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (busyItems.has(item.id)) return;

    const nextState = !item.installed;
    setBusyItems((prev) => new Set(prev).add(item.id));

    try {
      let success = true;
      if (operations) {
        if (item.category === 'plugins') {
          success = await operations.togglePluginInstall(item, nextState);
        } else {
          success = await operations.toggleSkillInstall(item, nextState);
        }
      }

      if (success) {
        if (item.category === 'plugins') {
          setPlugins((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, installed: nextState } : i))
          );
        } else {
          setSkills((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, installed: nextState } : i))
          );
        }
        showToast(nextState ? `${t('marketplace.installed')}: ${item.name}` : `${t('marketplace.available')}: ${item.name}`);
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

  // Filtered views
  const currentItems = activeTab === 'plugins' ? plugins : skills;
  const installedPluginsCount = useMemo(() => plugins.filter((i) => i.installed).length, [plugins]);
  const installedSkillsCount = useMemo(() => skills.filter((i) => i.installed).length, [skills]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return currentItems.filter((i) => {
      if (activeTab === 'skills' && skillFilter !== 'all' && i.filterGroup !== skillFilter) {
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
  }, [currentItems, activeTab, skillFilter, searchQuery]);

  const channelPlugins = useMemo(
    () => visibleItems.filter((i) => i.section === 'channels'),
    [visibleItems]
  );
  const integrationPlugins = useMemo(
    () => visibleItems.filter((i) => i.section === 'integrations'),
    [visibleItems]
  );
  const infrastructurePlugins = useMemo(
    () => visibleItems.filter((i) => i.section === 'infrastructure'),
    [visibleItems]
  );
  const searchPlugins = useMemo(
    () => visibleItems.filter((i) => i.section === 'search'),
    [visibleItems]
  );
  const corePlugins = useMemo(
    () => visibleItems.filter((i) => i.section === 'core'),
    [visibleItems]
  );

  /** Renders a quiet list row within a divided container */
  const renderRow = (item: MarketplaceItem) => {
    const isBusy = busyItems.has(item.id);
    return (
      <div
        key={item.id}
        className="flex items-center justify-between px-4 py-3.5 hover:bg-zv-hover/40 transition-colors gap-4"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="shrink-0">
            <BrandIcon name={item.brandIcon || item.id} size={32} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[13px] text-zv-primary truncate">
                {item.name}
              </span>
              {item.version && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised text-zv-muted font-mono border border-zv-line">
                  {t('common.version')}{item.version}
                </span>
              )}
              {item.author && (
                <span className="text-[11px] text-zv-muted truncate hidden sm:inline">
                  • {item.author}
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-zv-secondary line-clamp-1 mt-0.5">
              {item.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {item.installed ? (
            <span className="flex items-center gap-1.5 text-[11px] text-zv-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{t('marketplace.installed')}</span>
            </span>
          ) : (
            <span className="text-[11px] text-zv-muted hidden sm:inline">{t('marketplace.available')}</span>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => handleToggleInstall(item, e)}
            className={`px-3 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              item.installed
                ? 'bg-zv-canvas text-zv-muted hover:text-zv-danger border border-zv-line hover:border-zv-danger/30'
                : 'bg-zv-primary text-zv-canvas hover:opacity-90 shadow-xs'
            } disabled:opacity-50`}
          >
            {isBusy ? (
              <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
            ) : item.installed ? (
              t('marketplace.uninstall')
            ) : (
              t('marketplace.install')
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className={`flex h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans ${className || ''}`}>
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="h-14 px-6 border-b border-zv-line flex items-center justify-between bg-zv-canvas">
          <div className="flex items-center gap-3">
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

            <div>
              <span className="font-semibold text-[14.5px] tracking-tight">{t('marketplace.title')}</span>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('marketplace.searchPlaceholder')}
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-zv-canvas border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted focus:outline-none focus:border-zv-line-accent transition-colors"
            />
            <Icon
              name="chrome.search"
              size={13}
              className="absolute left-2.5 top-2.5 text-zv-muted"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.clearSearch')}
              >
                <Icon name="chrome.x" size={12} />
              </button>
            )}
          </div>
        </header>

        {/* Tab & Filter Bar */}
        <div className="px-6 py-2.5 border-b border-zv-line bg-zv-canvas flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {renderProviders && (
              <button
                type="button"
                onClick={() => setActiveTab('providers')}
                className={`h-7 px-3 rounded-md text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'providers'
                    ? 'bg-zv-surface text-zv-primary border border-zv-line shadow-xs'
                    : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                }`}
                data-testid="tab-providers"
              >
                <span>{t('settings.tab.providers')}</span>
                {activeProvidersCount !== undefined && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-canvas text-zv-muted">
                    {activeProvidersCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('plugins')}
              className={`h-7 px-3 rounded-md text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'plugins'
                  ? 'bg-zv-surface text-zv-primary border border-zv-line shadow-xs'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
              data-testid="tab-plugins"
            >
              <span>{t('marketplace.pluginsTab')}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-canvas text-zv-muted">
                {plugins.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('skills')}
              className={`h-7 px-3 rounded-md text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'skills'
                  ? 'bg-zv-surface text-zv-primary border border-zv-line shadow-xs'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
              data-testid="tab-skills"
            >
              <span>{t('marketplace.skillsTab')}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-canvas text-zv-muted">
                {skills.length}
              </span>
            </button>
          </div>

          {activeTab === 'skills' && (
            <div className="flex items-center gap-1 bg-zv-surface p-0.5 rounded-lg border border-zv-line">
              {(['all', 'personal', 'system'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setSkillFilter(filter)}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer capitalize ${
                    skillFilter === filter
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {filter === 'all' ? t('marketplace.filterAll') : filter === 'personal' ? t('marketplace.filterPersonal') : t('marketplace.filterSystem')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Items List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5 scrollbar-thin">
          {activeTab === 'providers' && renderProviders && (
            <div className="w-full">
              {renderProviders()}
            </div>
          )}

          {isLoading && activeTab !== 'providers' && (
            <div className="flex items-center justify-center p-12 text-zv-muted text-[13px] gap-2">
              <span className="animate-spin inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full" />
              <span>{t('common.loading')}</span>
            </div>
          )}

          {!isLoading && activeTab !== 'providers' && visibleItems.length === 0 && (
            <div className="flex flex-col items-center justify-center p-12 border border-dashed border-zv-line rounded-xl text-center">
              <span className="text-[13px] font-medium text-zv-primary">{t('marketplace.emptyTitle')}</span>
              <span className="text-[11.5px] text-zv-muted mt-1">{t('marketplace.emptyBody')}</span>
            </div>
          )}

          {!isLoading && activeTab === 'plugins' && visibleItems.length > 0 && (
            <>
              {channelPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium text-zv-muted uppercase tracking-wider">
                    {t('marketplace.section.channels')} ({channelPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
                    {channelPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {integrationPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium text-zv-muted uppercase tracking-wider">
                    {t('marketplace.section.bridges')} ({integrationPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
                    {integrationPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {infrastructurePlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium text-zv-muted uppercase tracking-wider">
                    {t('marketplace.section.infrastructure')} ({infrastructurePlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
                    {infrastructurePlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {searchPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium text-zv-muted uppercase tracking-wider">
                    {t('marketplace.section.search')} ({searchPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
                    {searchPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {corePlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-medium text-zv-muted uppercase tracking-wider">
                    {t('marketplace.section.memory')} ({corePlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
                    {corePlugins.map(renderRow)}
                  </div>
                </section>
              )}
            </>
          )}

          {!isLoading && activeTab === 'skills' && visibleItems.length > 0 && (
            <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden">
              {visibleItems.map(renderRow)}
            </div>
          )}
        </div>
      </div>

      {/* Right Sidebar: quiet overview */}
      <aside className="w-72 border-l border-zv-line bg-zv-canvas flex flex-col p-5 gap-5 shrink-0">
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-[13.5px] text-zv-primary">{t('marketplace.customizeTitle')}</span>
          <span className="text-[11.5px] text-zv-muted leading-relaxed">
            {t('marketplace.customizeBody')}
          </span>
        </div>

        {/* Quiet Summary Card */}
        <div className="p-3.5 rounded-xl bg-zv-surface border border-zv-line flex flex-col gap-2 text-xs">
          {activeProvidersCount !== undefined && (
            <div className="flex items-center justify-between">
              <span className="text-zv-muted">{t('settings.tab.providers')}</span>
              <span className="font-semibold text-zv-primary">{activeProvidersCount}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-zv-muted">{t('marketplace.activePlugins')}</span>
            <span className="font-semibold text-zv-primary">{installedPluginsCount}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zv-muted">{t('marketplace.activeSkills')}</span>
            <span className="font-semibold text-zv-primary">{installedSkillsCount}</span>
          </div>
        </div>

        {/* Action Button: Add Custom Extension */}
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full h-8 rounded-lg border border-zv-line hover:bg-zv-hover text-zv-primary font-medium text-[12px] transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <Icon name="chrome.plus" size={13} />
          <span>{t('marketplace.addCustom')}</span>
        </button>

        {/* Governance Notice */}
        <div className="mt-auto p-3 rounded-lg bg-zv-surface/50 border border-zv-line flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-medium text-zv-primary">{t('marketplace.governanceTitle')}</span>
          </div>
          <span className="text-[10.5px] text-zv-muted leading-relaxed">
            {t('marketplace.governanceBody')}
          </span>
        </div>
      </aside>

      {/* Add Custom Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-zv-canvas border border-zv-line shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 border-b border-zv-line flex items-center justify-between">
              <div>
                <span className="font-semibold text-[13.5px] text-zv-primary">{t('marketplace.addCustomTitle')}</span>
                <p className="text-[11px] text-zv-muted mt-0.5">{t('marketplace.customizeBody')}</p>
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
                <label className="text-[11px] font-medium text-zv-secondary">{t('marketplace.extensionName')}</label>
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
                <label className="text-[11px] font-medium text-zv-secondary">{t('marketplace.extensionName')} *</label>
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
                <label className="text-[11px] font-medium text-zv-secondary">{t('marketplace.description')}</label>
                <input
                  type="text"
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder={t('marketplace.descriptionPlaceholder')}
                  className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">{t('marketplace.executionCommand')}</label>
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

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-zv-primary text-zv-canvas text-xs shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-150">
          {toastMessage}
        </div>
      )}
    </div>
  );
};
