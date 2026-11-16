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
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  operations,
  initialPlugins = [],
  initialSkills = [],
  onNavigateBack,
  className,
}) => {
  const t = useTranslator();
  const [activeTab, setActiveTab] = useState<MarketplaceTab>('plugins');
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
        showToast(nextState ? `Installed: ${item.name}` : `Uninstalled: ${item.name}`);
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
  const t = useTranslator();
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

  const renderRow = (item: MarketplaceItem) => {
    const isBusy = busyItems.has(item.id);
    return (
      <div
        key={item.id}
        className="flex items-center justify-between p-3.5 hover:bg-zv-hover transition-colors gap-3"
      >
        {/* Left: Brand Icon & Item Meta */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-zv-raised border border-zv-line shrink-0 overflow-hidden">
            <BrandIcon name={item.brandIcon || item.id} size={20} />
          </div>

          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-zv-primary truncate">
                {item.name}
              </span>
              {item.version && (
                <span className="text-[10px] text-zv-muted font-mono">
                  v{item.version}
                </span>
              )}
            </div>
            <p className="text-xs text-zv-muted truncate mt-0.5">
              {item.description}
            </p>
          </div>
        </div>

        {/* Right: Status & Action Button */}
        <div className="flex items-center gap-3 shrink-0">
          {item.installed ? (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs text-zv-muted">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{t('marketplace.installed')}</span>
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={(e) => handleToggleInstall(item, e)}
                className="px-2.5 py-1 rounded-md text-xs text-zv-muted hover:text-rose-500 hover:bg-rose-500/10 border border-zv-line transition-colors cursor-pointer disabled:opacity-50"
              >
                {isBusy ? (
                  <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
                ) : (
                  'Desinstalar'
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={(e) => handleToggleInstall(item, e)}
              className="px-3 py-1 rounded-md text-xs font-medium bg-zv-raised hover:bg-zv-hover text-zv-primary border border-zv-line transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isBusy ? (
                <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
              ) : (
                'Instalar'
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`flex h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none ${className || ''}`}>
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="h-14 px-6 border-b border-zv-line flex items-center justify-between bg-zv-canvas">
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

            <div className="flex items-center gap-2">
              <span className="font-semibold text-[15px] tracking-tight">{t('marketplace.title')}</span>
              <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-zv-raised text-zv-secondary border border-zv-line font-mono">
                {t('marketplace.badge')}</span>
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
        <div className="px-6 py-3 border-b border-zv-line bg-zv-canvas flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('plugins')}
              className={`h-7 px-3 rounded-md text-[12.5px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'plugins'
                  ? 'bg-zv-overlay text-zv-primary border border-zv-line-strong'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <span>{t('marketplace.pluginsTab')}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-canvas text-zv-secondary">
                {plugins.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('skills')}
              className={`h-7 px-3 rounded-md text-[12.5px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'skills'
                  ? 'bg-zv-overlay text-zv-primary border border-zv-line-strong'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <span>{t('marketplace.skillsTab')}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zv-canvas text-zv-secondary">
                {skills.length}
              </span>
            </button>
          </div>

          {activeTab === 'skills' && (
            <div className="flex items-center gap-1 bg-zv-canvas p-0.5 rounded-lg border border-zv-line">
              {(['all', 'personal', 'system'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setSkillFilter(filter)}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer capitalize ${
                    skillFilter === filter
                      ? 'bg-zv-canvas text-zv-primary shadow-xs border border-zv-line'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {filter === 'all' ? t('common.all') : filter === 'personal' ? t('marketplace.filterPersonal') : t('marketplace.filterSystem')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Items Grid */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6 scrollbar-thin">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <span className="text-[13px] text-zv-muted flex items-center gap-2">
                <span className="animate-spin inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full" />
                {t('marketplace.syncing')}</span>
            </div>
          )}

          {!isLoading && visibleItems.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <span className="text-[14px] text-zv-secondary">{t('marketplace.emptyTitle')}</span>
              <span className="text-[12px] text-zv-muted mt-1">
                {t('marketplace.emptyBody')}</span>
            </div>
          )}

          {!isLoading && activeTab === 'plugins' && (
            <>
              {channelPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-zv-muted uppercase tracking-wider px-1">
                    {t('marketplace.section.channels')} ({channelPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
                    {channelPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {integrationPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-zv-muted uppercase tracking-wider px-1">
                    {t('marketplace.section.bridges')} ({integrationPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
                    {integrationPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {infrastructurePlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-zv-muted uppercase tracking-wider px-1">
                    {t('marketplace.section.infrastructure')} ({infrastructurePlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
                    {infrastructurePlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {searchPlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-zv-muted uppercase tracking-wider px-1">
                    {t('marketplace.section.search')} ({searchPlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
                    {searchPlugins.map(renderRow)}
                  </div>
                </section>
              )}

              {corePlugins.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-zv-muted uppercase tracking-wider px-1">
                    {t('marketplace.section.memory')} ({corePlugins.length})
                  </h3>
                  <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
                    {corePlugins.map(renderRow)}
                  </div>
                </section>
              )}
            </>
          )}

          {!isLoading && activeTab === 'skills' && visibleItems.length > 0 && (
            <div className="rounded-xl border border-zv-line bg-zv-canvas divide-y divide-zv-line overflow-hidden shadow-xs">
              {visibleItems.map(renderRow)}
            </div>
          )}
        </div>
      </div>

      {/* Right Sidebar: customization (stats and custom additions) */}
      <aside className="w-80 border-l border-zv-line bg-zv-canvas flex flex-col p-5 gap-5 shrink-0">
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-sm text-zv-primary">{t('marketplace.customizeTitle')}</span>
          <span className="text-xs text-zv-muted leading-relaxed">
            {t('marketplace.customizeBody')}
          </span>
        </div>

        {/* Quiet Stats Summary */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-zv-raised border border-zv-line text-xs">
          <span className="text-zv-muted">Ativos no Workspace</span>
          <span className="font-medium text-zv-primary">
            {installedPluginsCount} plugins • {installedSkillsCount} skills
          </span>
        </div>

        {/* Action Button: Add Custom Item */}
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas hover:bg-zv-raised text-zv-primary font-medium text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
        >
          <Icon name="chrome.plus" size={13} />
          <span>{t('marketplace.addCustom')}</span>
        </button>

        {/* System Invariant Notice */}
        <div className="mt-auto p-3.5 rounded-xl border border-zv-line bg-zv-raised flex flex-col gap-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-zv-primary">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>{t('marketplace.governanceTitle')}</span>
          </div>
          <span className="text-[11px] text-zv-muted leading-relaxed">
            {t('marketplace.governanceBody')}
          </span>
        </div>
      </aside>

      {/* Add Custom Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-zv-scrim backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-zv-canvas border border-zv-line shadow-zv-xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-zv-line flex items-center justify-between">
              <span className="font-semibold text-[14.5px] text-zv-primary">{t('marketplace.addCustomTitle')}</span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.close')}
              >
                <Icon name="chrome.x" size={14} />
              </button>
            </div>

            <form onSubmit={handleAddCustomSubmit} className="p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 bg-zv-canvas p-1 rounded-lg border border-zv-line">
                {(['mcp', 'plugin', 'skill'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAddType(type)}
                    className={`flex-1 h-7 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer uppercase ${
                      addType === type
                        ? 'bg-zv-violet-soft text-zv-primary'
                        : 'text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {type === 'mcp' ? t('marketplace.type.mcp') : type === 'plugin' ? t('marketplace.type.plugin') : t('marketplace.type.skill')}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-zv-secondary">{t('marketplace.extensionName')}</label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder={t('marketplace.extensionNamePlaceholder')}
                  className="h-8 px-3 rounded-lg bg-zv-canvas border border-zv-line text-[12.5px] text-zv-primary focus:outline-none focus:border-zv-line-accent"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-zv-secondary">{t('marketplace.description')}</label>
                <input
                  type="text"
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder={t('marketplace.descriptionPlaceholder')}
                  className="h-8 px-3 rounded-lg bg-zv-canvas border border-zv-line text-[12.5px] text-zv-primary focus:outline-none focus:border-zv-line-accent"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-zv-secondary">
                  {addType === 'mcp' ? t('marketplace.executionCommand') : t('marketplace.pathOrPackage')}
                </label>
                <input
                  type="text"
                  value={addCommand}
                  onChange={(e) => setAddCommand(e.target.value)}
                  placeholder={addType === 'mcp' ? 'npx -y @modelcontextprotocol/server-postgres' : './extensions/my-plugin'}
                  className="h-8 px-3 rounded-lg bg-zv-canvas border border-zv-line text-[12px] font-mono text-zv-primary focus:outline-none focus:border-zv-line-accent"
                />
              </div>

              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 rounded-lg text-[12px] text-zv-secondary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  {t('action.cancel')}</button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-zv-primary hover:opacity-90 text-zv-canvas text-[12px] font-medium transition-colors cursor-pointer"
                >
                  {t('action.add')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-zv-raised text-zv-primary border border-zv-line-strong shadow-zv-xl text-[12.5px] font-medium flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <span className="w-2 h-2 rounded-full bg-zv-success-solid" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
