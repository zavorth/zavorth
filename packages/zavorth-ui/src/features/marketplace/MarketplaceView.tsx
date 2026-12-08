import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Icon } from '../../icons';
import { BrandIcon } from './BrandIcons';
import { useLocale, useTranslator } from '../../i18n';
import { ProceduralAvatar } from '../bots/ProceduralAvatar';
import type { BotSummary } from '../sidebar/types';
import {
  READY_AGENT_TEMPLATES,
  instantiateReadyAgentTemplate,
  type ReadyAgentCategory,
  type ReadyAgentTemplate,
} from './ReadyAgentsCatalog';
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
  readonly renderProviders?: (searchQuery?: string) => React.ReactNode;
  readonly renderConnectorsExtra?: (searchQuery?: string) => React.ReactNode;
  readonly activeProvidersCount?: number;
  readonly onInstallAgentTemplate?: (bot: BotSummary) => void;
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  operations,
  initialPlugins = [],
  initialSkills = [],
  initialTab,
  initialMode,
  renderProviders,
  renderConnectorsExtra,
  onInstallAgentTemplate,
  onNavigateBack,
  className,
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const [agentCategory, setAgentCategory] = useState<ReadyAgentCategory>('all');
  const [installedTemplateIds, setInstalledTemplateIds] = useState<ReadonlySet<string>>(new Set());
  const [justInstalledId, setJustInstalledId] = useState<string | null>(null);
  const justInstalledTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const [testingSkillId, setTestingSkillId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dynamic Catalog State
  const [plugins, setPlugins] = useState<readonly MarketplaceItem[]>(initialPlugins);
  const [skills, setSkills] = useState<readonly MarketplaceItem[]>(initialSkills);
  const [isLoading, setIsLoading] = useState(false);

  // Add Custom Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addType, setAddType] = useState<'mcp' | 'plugin' | 'skill'>('mcp');
  const [addTransport, setAddTransport] = useState<'stdio' | 'streamable-http' | 'sse'>('stdio');
  const [addName, setAddName] = useState('');
  const [addDesc, setAddDesc] = useState('');
  const [addCommand, setAddCommand] = useState('');
  const [addUrl, setAddUrl] = useState('');

  // Connector Credential State when inspecting a Channel Connector
  const [connectorToken, setConnectorToken] = useState('');
  const [connectorWebhook, setConnectorWebhook] = useState('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Layout mode (grid vs list) + inline SKILL.md editor & lock state
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid');
  const [skillLocks, setSkillLocks] = useState<Readonly<Record<string, boolean>>>({});
  const [editingSkill, setEditingSkill] = useState(false);
  const [skillDraft, setSkillDraft] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);

  useEffect(() => {
    if (!operations?.listSkillLocks) return;
    let cancelled = false;
    void operations.listSkillLocks().then((locks) => {
      if (!cancelled) setSkillLocks(locks);
    });
    return () => {
      cancelled = true;
    };
  }, [operations]);

  useEffect(() => {
    setEditingSkill(false);
    setSkillDraft(selectedItem?.instructions ?? '');
  }, [selectedItem?.id, selectedItem?.instructions]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      if (searchInputRef.current) {
        event.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!selectedItem || selectedItem.section !== 'channels' || !operations?.getConnectorConfig) {
      setConnectorToken('');
      setConnectorWebhook('');
      return;
    }
    let cancelled = false;
    void operations.getConnectorConfig(selectedItem).then((cfg) => {
      if (cancelled) return;
      setConnectorToken(cfg.botToken || cfg.apiKey || '');
      setConnectorWebhook(cfg.webhookUrl || '');
    });
    return () => {
      cancelled = true;
    };
  }, [selectedItem?.id, operations]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === 'Escape') {
        if (showAddModal) {
          setShowAddModal(false);
        } else if (selectedItem) {
          setSelectedItem(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal, selectedItem]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (justInstalledTimerRef.current) {
        clearTimeout(justInstalledTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  const loadCatalog = async () => {
    if (!operations) return;
    setIsLoading(true);
    try {
      const emptyPerms: Readonly<Record<string, Readonly<Record<string, ToolPermissionState>>>> = {};
      const [loadedPlugins, loadedSkills, savedPermissions] = await Promise.all([
        operations.listPlugins(),
        operations.listSkills(),
        operations.listToolPermissions ? operations.listToolPermissions() : Promise.resolve(emptyPerms),
      ]);
      const applyPermissions = (items: readonly MarketplaceItem[]) =>
        items.map((item) => {
          const itemPerms = savedPermissions[item.id];
          if (!itemPerms || !item.tools || item.tools.length === 0) return item;
          return {
            ...item,
            tools: item.tools.map((tool) => ({
              ...tool,
              permission: itemPerms[tool.id] ?? tool.permission,
            })),
          };
        });
      setPlugins(applyPermissions(loadedPlugins));
      setSkills(applyPermissions(loadedSkills));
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
        showToast(t('marketplace.error.toggleInstall', { name: item.name }));
      }
    } catch (err) {
      console.error('[MarketplaceView] Error toggling install:', err);
      showToast(t('marketplace.error.toggleInstall', { name: item.name }));
    } finally {
      setBusyItems((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleTestSkill = async (skill: MarketplaceItem) => {
    if (!operations?.testSkill || testingSkillId === skill.id) return;
    setTestingSkillId(skill.id);
    try {
      const result = await operations.testSkill(skill);
      const customMsg = result.message?.trim();
      if (result.ok) {
        showToast(customMsg || t('marketplace.skill.testPassed', { name: skill.name }));
      } else {
        showToast(customMsg || t('marketplace.skill.testFailed', { name: skill.name }));
      }
    } catch (err) {
      console.error('[MarketplaceView] Skill test failed:', err);
      showToast(t('marketplace.skill.testFailed', { name: skill.name }));
    } finally {
      setTestingSkillId((prev) => (prev === skill.id ? null : prev));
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
        (tools ?? []).map((tool) =>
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
      showToast(t('marketplace.error.updatePermission'));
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
      command: addType === 'mcp' && addTransport !== 'stdio' ? addUrl.trim() : addCommand.trim(),
      ...(addType === 'mcp' ? { transport: addTransport } : {}),
      ...(addType === 'mcp' && addTransport !== 'stdio' && addUrl.trim()
        ? { url: addUrl.trim() }
        : {}),
    };

    try {
      if (operations?.addCustomItem) {
        const ok = await operations.addCustomItem(payload);
        if (ok) {
          showToast(t('marketplace.toast.customAdded', { name }));
          setShowAddModal(false);
          setAddName('');
          setAddDesc('');
          setAddCommand('');
          setAddUrl('');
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
    if (activeTab === 'plugins') {
      return plugins.filter((p) => p.section !== 'channels' && p.category !== 'connectors');
    }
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

  /* ---------------- CARD COMPONENT (2-Column Grid) ---------------- */
  const renderCard = (item: MarketplaceItem, index: number) => {
    const isBusy = busyItems.has(item.id);
    const authorName =
      item.author && item.author !== 'Zavorth Core Team' ? item.author : 'Zavorth';
    const authorDisplay = t('providers.byAuthor', { author: authorName });

    return (
      <div
        key={item.id}
        data-testid="customize-card"
        onClick={() => setSelectedItem(item)}
        style={{ '--zv-stagger-index': Math.min(index, 12) } as React.CSSProperties}
        className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/35 hover:border-zv-line/70 hover:shadow-sm transition-all duration-200 cursor-pointer zv-card-elevated zv-animate-card-stagger hover:-translate-y-0.5 active:scale-[0.99] gap-4"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-2">
            <BrandIcon name={item.brandIcon || item.id} size={42} />
          </div>
          <div className="min-w-0 flex flex-col flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm text-zv-primary truncate">
                {item.name}
              </span>
              {item.installed && (
                <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0 zv-animate-pulse-soft" />
              )}
            </div>
            <p className="text-xs text-zv-secondary line-clamp-2 mt-0.5 leading-relaxed">
              {item.description}
            </p>
            <div className="flex items-center gap-2 mt-1.5 text-[11px] text-zv-muted">
              <span>{authorDisplay}</span>
              {item.version && <span>• v{item.version}</span>}
            </div>
          </div>
        </div>

        <div className="shrink-0 flex items-center">
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => handleToggleInstall(item, e)}
            aria-label={item.installed ? t('marketplace.uninstall') : t('marketplace.install')}
            className={`group/btn px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer flex items-center gap-1.5 ${
              item.installed
                ? 'bg-zv-success-soft text-zv-success hover:bg-zv-danger-soft hover:text-zv-danger'
                : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/40 hover:border-transparent shadow-xs'
            } disabled:opacity-50`}
          >
            {isBusy ? (
              <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
            ) : item.installed ? (
              <>
                <Icon name="chrome.check" size={13} className="group-hover/btn:hidden" />
                <Icon name="chrome.x" size={13} className="hidden group-hover/btn:inline-block" />
                <span className="group-hover/btn:hidden">{t('marketplace.connected')}</span>
                <span className="hidden group-hover/btn:inline">{t('marketplace.disconnect')}</span>
              </>
            ) : (
              <>
                <Icon name="chrome.plus" size={13} />
                <span>{t('marketplace.connect')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  /* ---------------- CONTEXT-AWARE DETAIL VIEW ---------------- */
  if (selectedItem) {
    const isBusy = busyItems.has(selectedItem.id);
    const isTesting = testingSkillId === selectedItem.id;
    const isSkill = selectedItem.category === 'skills';
    const isConnector = selectedItem.section === 'channels';
    const tools = selectedItem.tools ?? [];
    const authorName =
      selectedItem.author && selectedItem.author !== 'Zavorth Core Team'
        ? selectedItem.author
        : 'Zavorth';
    const authorDisplay = t('providers.byAuthor', { author: authorName });
    const runtimeCommand = selectedItem.command || selectedItem.endpointUrl;
    const canTestSkill = typeof operations?.testSkill === 'function';

    const handleSaveConnector = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!operations?.saveConnectorConfig) return;
      setIsSavingConfig(true);
      try {
        const ok = await operations.saveConnectorConfig(selectedItem, {
          botToken: connectorToken.trim(),
          webhookUrl: connectorWebhook.trim(),
        });
        showToast(ok ? t('providers.modal.saved') : t('marketplace.error.saveItem'));
      } finally {
        setIsSavingConfig(false);
      }
    };

    const setAllPermissions = (perm: ToolPermissionState) => {
      for (const tool of tools) {
        if (tool.permission !== perm) {
          void handleToolPermissionChange(selectedItem, tool.id, perm);
        }
      }
    };

    return (
      <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-y-auto font-sans zv-animate-fade ${className || ''}`}>
        <div className="w-full max-w-2xl mx-auto px-6 py-7 flex flex-col gap-6">
          {/* Lightweight Floating Breadcrumb */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              data-testid="marketplace-detail-back"
              className="group inline-flex items-center gap-1.5 px-2.5 py-1 -ml-2.5 rounded-full text-xs font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-surface/75 transition-all cursor-pointer"
            >
              <Icon
                name="chrome.arrow-left"
                size={13}
                className="transition-transform duration-150 group-hover:-translate-x-0.5"
              />
              <span>{t('action.back')}</span>
            </button>

            <span className="text-[11px] font-medium text-zv-muted">
              {isSkill
                ? t('marketplace.skillsTab')
                : isConnector
                ? t('marketplace.tab.connectors')
                : t('marketplace.pluginsTab')}
            </span>
          </div>

          {/* Open, Borderless Studio Header for Connectors and Plugins Only */}
          {!isSkill && (
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-zv-line/20">
              <div className="flex items-start gap-3.5 min-w-0">
                <BrandIcon name={selectedItem.brandIcon || selectedItem.id} size={42} />

                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-semibold tracking-tight text-zv-primary truncate">
                      {selectedItem.name}
                    </h2>
                    {selectedItem.installed && (
                      <span className="text-[10.5px] font-medium text-zv-success">
                        {t('marketplace.connected')}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zv-secondary leading-relaxed">
                    {selectedItem.description}
                  </p>

                  <div className="flex items-center gap-2 flex-wrap pt-0.5 text-[11px] text-zv-muted">
                    <span>{authorDisplay}</span>
                    {selectedItem.version && <span>• v{selectedItem.version}</span>}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={(e) => handleToggleInstall(selectedItem, e)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                  selectedItem.installed
                    ? 'bg-zv-surface text-zv-secondary hover:bg-zv-danger-soft hover:text-zv-danger'
                    : 'bg-zv-primary text-zv-canvas hover:opacity-90 shadow-xs'
                } disabled:opacity-50`}
              >
                {isBusy ? (
                  <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
                ) : selectedItem.installed ? (
                  <span>{t('marketplace.disconnect')}</span>
                ) : (
                  <>
                    <Icon name="chrome.plus" size={12} />
                    <span>{t('marketplace.connect')}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {isSkill ? (
            /* ---- SKILLS DETAIL: Unified Clean View (Single Header) ---- */
            <div className="flex flex-col gap-6" data-testid="skill-detail-view">
              {/* Single Unified Header: Icon, Title, Status & Toggle */}
              <div className="flex items-center justify-between pb-5 border-b border-zv-line/20">
                <div className="flex items-center gap-3.5 min-w-0">
                  <BrandIcon name={selectedItem.brandIcon || selectedItem.id} size={42} />
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-semibold tracking-tight text-zv-primary truncate">
                        {selectedItem.name}
                      </h2>
                      <span
                        className={`text-[10.5px] font-medium ${
                          selectedItem.installed
                            ? 'text-zv-success'
                            : 'text-zv-muted'
                        }`}
                      >
                        {selectedItem.installed
                          ? t('marketplace.connected')
                          : t('marketplace.available')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-zv-muted">
                      <span>{authorDisplay}</span>
                      {selectedItem.version && <span>• v{selectedItem.version}</span>}
                    </div>
                  </div>
                </div>

                {/* Unified Toggle Switch */}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => handleToggleInstall(selectedItem, e)}
                  aria-label={selectedItem.installed ? t('marketplace.disconnect') : t('marketplace.connect')}
                  className={`w-12 h-6 rounded-full transition-colors flex items-center px-1 cursor-pointer disabled:opacity-50 ${
                    selectedItem.installed ? 'bg-zv-success-solid' : 'bg-zv-line/50'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-zv-canvas transition-transform ${
                      selectedItem.installed ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Description Block */}
              <p className="text-xs text-zv-secondary leading-relaxed">
                {selectedItem.description}
              </p>

              {/* Content Block: Playbook + Inline SKILL.md Editor & Lock */}
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="m-0 text-xs font-semibold text-zv-primary">
                    {t('marketplace.skill.playbook')}
                  </h4>
                  <div className="flex items-center gap-3 text-[11.5px]">
                    {operations?.toggleSkillLock && (
                      <button
                        type="button"
                        data-testid="skill-lock-toggle-btn"
                        onClick={() => {
                          const nextLocked = !skillLocks[selectedItem.id];
                          setSkillLocks((prev) => ({ ...prev, [selectedItem.id]: nextLocked }));
                          if (nextLocked) setEditingSkill(false);
                          void operations.toggleSkillLock?.(selectedItem.id, nextLocked);
                        }}
                        className={`font-medium transition-colors cursor-pointer ${
                          skillLocks[selectedItem.id]
                            ? 'text-zv-warning'
                            : 'text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {skillLocks[selectedItem.id] ? 'Locked (Unlock)' : 'Lock editing'}
                      </button>
                    )}
                    {operations?.saveSkillContent && !skillLocks[selectedItem.id] && (
                      <button
                        type="button"
                        data-testid="skill-edit-toggle-btn"
                        onClick={() => {
                          setEditingSkill((prev) => !prev);
                          setSkillDraft(selectedItem.instructions ?? '');
                        }}
                        className="font-medium text-zv-accent hover:underline cursor-pointer"
                      >
                        {editingSkill ? t('action.cancel') : 'Edit SKILL.md'}
                      </button>
                    )}
                  </div>
                </div>

                {editingSkill ? (
                  <div className="space-y-2.5">
                    <textarea
                      rows={10}
                      value={skillDraft}
                      onChange={(e) => setSkillDraft(e.target.value)}
                      data-testid="skill-editor-textarea"
                      className="w-full rounded-xl border border-zv-line/60 bg-zv-surface p-3.5 text-xs font-mono text-zv-primary leading-relaxed outline-none focus:border-zv-accent resize-y"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSkill(false)}
                        className="px-3 py-1.5 rounded-lg text-xs text-zv-muted hover:text-zv-primary cursor-pointer"
                      >
                        {t('action.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={savingSkill || !skillDraft.trim()}
                        data-testid="skill-editor-save-btn"
                        onClick={() => {
                          setSavingSkill(true);
                          void operations?.saveSkillContent
                            ?.(selectedItem.id, skillDraft)
                            .then((res) => {
                              if (res.ok) {
                                setSkills((prev) =>
                                  prev.map((s) =>
                                    s.id === selectedItem.id ? { ...s, instructions: skillDraft } : s,
                                  ),
                                );
                                setSelectedItem((prev) =>
                                  prev ? { ...prev, instructions: skillDraft } : null,
                                );
                                setEditingSkill(false);
                                showToast('SKILL.md saved successfully.');
                              } else {
                                showToast(res.error || 'Error saving SKILL.md.');
                              }
                            })
                            .finally(() => setSavingSkill(false));
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-zv-primary text-zv-canvas text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {savingSkill ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-zv-surface p-4 text-xs text-zv-secondary leading-relaxed whitespace-pre-wrap font-sans max-h-[40vh] overflow-y-auto">
                    {selectedItem.instructions || t('marketplace.skill.noInstructions')}
                  </div>
                )}
              </div>

              {/* Bottom Actions: Clean & Organized */}
              <div className="flex justify-between items-center mt-4 pt-4 border-t border-zv-line/30">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => handleToggleInstall(selectedItem, e)}
                  className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    selectedItem.installed
                      ? 'text-zv-danger hover:bg-zv-danger-soft'
                      : 'bg-zv-surface text-zv-primary hover:bg-zv-hover border border-zv-line/40'
                  }`}
                >
                  {selectedItem.installed ? t('marketplace.uninstall') : t('marketplace.install')}
                </button>
                {canTestSkill && (
                  <button
                    type="button"
                    disabled={isBusy || isTesting}
                    onClick={() => void handleTestSkill(selectedItem)}
                    data-testid="skill-test-now-btn"
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-zv-primary text-zv-canvas hover:opacity-90 transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {isTesting && (
                      <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
                    )}
                    <span>{isTesting ? t('marketplace.skill.testing') : t('action.testNow')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* ---- CONNECTORS & PLUGINS/MCP DETAIL ---- */
            <div className="flex flex-col gap-6" data-testid="connector-plugin-detail-view">
              {/* Connector Credentials (for messaging channels) */}
              {isConnector && operations?.saveConnectorConfig && (
                <form
                  onSubmit={(e) => void handleSaveConnector(e)}
                  className="flex flex-col gap-3 rounded-2xl bg-zv-surface/40 p-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zv-primary">
                      {t('marketplace.connector.credentials')}
                    </h3>
                    <button
                      type="submit"
                      disabled={isSavingConfig}
                      className="px-3 py-1 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-[11px] font-medium transition-opacity cursor-pointer disabled:opacity-50"
                    >
                      {t('action.save')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      value={connectorToken}
                      onChange={(e) => setConnectorToken(e.target.value)}
                      placeholder={t('marketplace.connector.tokenPlaceholder')}
                      aria-label={t('marketplace.connector.token')}
                      className="bg-zv-canvas/75 focus:bg-zv-canvas rounded-xl px-3 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
                    />
                    <input
                      type="text"
                      value={connectorWebhook}
                      onChange={(e) => setConnectorWebhook(e.target.value)}
                      placeholder={t('marketplace.connector.webhook')}
                      aria-label={t('marketplace.connector.webhook')}
                      className="bg-zv-canvas/75 focus:bg-zv-canvas rounded-xl px-3 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
                    />
                  </div>
                </form>
              )}

              {/* MCP Runtime Command / Capabilities Strip (for Plugins & MCP Bridges) */}
              {!isConnector && (runtimeCommand || (selectedItem.capabilities?.length ?? 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {runtimeCommand && (
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          void navigator.clipboard.writeText(runtimeCommand);
                          showToast(t('action.copied'));
                        }
                      }}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zv-surface/75 hover:bg-zv-surface text-[11px] font-mono text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer truncate max-w-full"
                      title={t('action.copy')}
                    >
                      <span className="truncate">{runtimeCommand}</span>
                      <Icon name="chrome.copy" size={11} className="shrink-0 text-zv-muted" />
                    </button>
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(selectedItem.capabilities || []).slice(0, 4).map((cap) => (
                      <span
                        key={cap}
                        className="text-[10.5px] font-medium px-2.5 py-0.5 rounded-full bg-zv-surface/75 text-zv-secondary"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Compact, Feather-Light Tool Governance List */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-zv-primary">
                      {t('marketplace.toolPermissions')}
                    </h3>
                    <p className="text-[11px] text-zv-muted mt-0.5 leading-relaxed max-w-lg">
                      {t('marketplace.toolPermissionsDesc')}
                    </p>
                  </div>

                  {tools.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAllPermissions('allow')}
                        className="px-2 py-1 rounded-full text-[10.5px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-surface transition-colors cursor-pointer"
                      >
                        {t('marketplace.permAllow')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllPermissions('approval')}
                        className="px-2 py-1 rounded-full text-[10.5px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-surface transition-colors cursor-pointer"
                      >
                        {t('marketplace.permApproval')}
                      </button>
                    </div>
                  )}
                </div>

                {tools.length === 0 ? (
                  <div
                    data-testid="connector-tools-empty"
                    className="rounded-2xl bg-zv-surface/40 border border-zv-line/30 px-4 py-6 text-center flex flex-col items-center gap-1.5"
                  >
                    <span className="text-xs font-medium text-zv-primary">
                      {t('marketplace.tools.emptyTitle')}
                    </span>
                    <span className="text-[11px] text-zv-muted max-w-md leading-relaxed">
                      {t('marketplace.tools.emptyBody')}
                    </span>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-zv-surface/40 divide-y divide-zv-line/15 overflow-hidden">
                    {tools.map((tool) => (
                      <div
                        key={tool.id}
                        className="flex items-center justify-between px-4 py-2.5 hover:bg-zv-hover/40 transition-colors gap-4"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-medium text-zv-primary truncate">
                            {tool.name}
                          </span>
                          {tool.description && (
                            <span className="text-[11px] text-zv-muted truncate">
                              {tool.description}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 bg-zv-canvas/70 p-0.5 rounded-full shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'allow')}
                            title={t('marketplace.permAllow')}
                            className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium transition-all cursor-pointer ${
                              tool.permission === 'allow'
                                ? 'bg-zv-success-soft text-zv-success font-semibold'
                                : 'text-zv-muted hover:text-zv-primary'
                            }`}
                          >
                            {t('marketplace.permAllow')}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'approval')}
                            title={t('marketplace.permApproval')}
                            className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium transition-all cursor-pointer ${
                              tool.permission === 'approval'
                                ? 'bg-zv-surface text-zv-primary font-semibold shadow-xs'
                                : 'text-zv-muted hover:text-zv-primary'
                            }`}
                          >
                            {t('marketplace.permApproval')}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToolPermissionChange(selectedItem, tool.id, 'deny')}
                            title={t('marketplace.permDeny')}
                            className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium transition-all cursor-pointer ${
                              tool.permission === 'deny'
                                ? 'bg-zv-danger-soft text-zv-danger font-semibold'
                                : 'text-zv-muted hover:text-zv-primary'
                            }`}
                          >
                            {t('marketplace.permDeny')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Ephemeral Toast */}
        {toastMessage && (
          <div className="fixed bottom-4 right-4 z-50 px-4 py-2 rounded-full bg-zv-primary text-zv-canvas text-xs shadow-xl flex items-center gap-2 zv-animate-menu">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  /* ---------------- MAIN CUSTOMIZE SURFACE ---------------- */
  return (
    <div className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans ${className || ''}`}>
      {/* 1. Clean Top Header */}
      <header className="px-8 pt-8 pb-4 flex flex-col gap-4 bg-zv-canvas shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-lg hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                title={t('marketplace.backToWorkspace')}
              >
                <Icon name="chrome.arrow-left" size={16} />
              </button>
            )}

            <h1 className="text-2xl font-bold tracking-tight text-zv-primary">
              {t('marketplace.title')}
            </h1>
          </div>

          {/* Search Bar on Right */}
          <div className="relative w-72">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'providers'
                  ? t('providers.searchPlaceholder')
                  : t('marketplace.searchPlaceholder')
              }
              className="w-full h-8 pl-8 pr-7 rounded-xl bg-zv-surface text-xs text-zv-primary placeholder-zv-muted focus:outline-none focus:ring-1 focus:ring-zv-line transition-all border border-zv-line/30"
            />
            <Icon name="chrome.search" size={13} className="absolute left-2.5 top-2.5 text-zv-muted" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-2 text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.clearSearch')}
              >
                <Icon name="chrome.x" size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Category Navigation Tabs & Right Action Bar */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('connectors')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'connectors'
                ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-connectors"
          >
            {t('marketplace.tab.connectors')}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('plugins')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'plugins'
                ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-plugins"
          >
            {t('marketplace.pluginsTab')}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('skills')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'skills'
                ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-skills"
          >
            {t('marketplace.tab.skills')}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('agents')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'agents'
                ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            data-testid="tab-agents"
          >
            {t('marketplace.tab.agents')}
          </button>

          {renderProviders && (
            <button
              type="button"
              onClick={() => setActiveTab('providers')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'providers'
                  ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
              }`}
              data-testid="tab-providers"
            >
              {t('settings.tab.providers')}
            </button>
          )}
          </div>

          {activeTab !== 'providers' && activeTab !== 'agents' && (
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-full bg-zv-surface border border-zv-line/40 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('discover')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                    viewMode === 'discover'
                      ? 'bg-zv-canvas text-zv-primary font-semibold shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('marketplace.mode.discover')}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('yours')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                    viewMode === 'yours'
                      ? 'bg-zv-canvas text-zv-primary font-semibold shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('marketplace.mode.yours')}
                </button>
              </div>

              <div className="hidden sm:flex items-center rounded-full bg-zv-surface border border-zv-line/40 p-0.5 text-[11px]">
                <button
                  type="button"
                  data-testid="marketplace-layout-grid"
                  onClick={() => setLayoutMode('grid')}
                  className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                    layoutMode === 'grid'
                      ? 'bg-zv-canvas text-zv-primary font-semibold shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  Grade
                </button>
                <button
                  type="button"
                  data-testid="marketplace-layout-list"
                  onClick={() => setLayoutMode('list')}
                  className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                    layoutMode === 'list'
                      ? 'bg-zv-canvas text-zv-primary font-semibold shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  Lista
                </button>
              </div>

              <button
                type="button"
                data-testid="marketplace-add-custom"
                onClick={() => {
                  setAddType(activeTab === 'skills' ? 'skill' : 'mcp');
                  setShowAddModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
              >
                <Icon name="chrome.plus" size={13} />
                <span>{t('marketplace.addCustom')}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 2. Scrollable Surface Body */}
      <main className="flex-1 overflow-y-auto px-8 py-6 scrollbar-thin">
        <div className="max-w-5xl mx-auto flex flex-col gap-6">
          {activeTab === 'providers' && renderProviders ? (
            <div className="w-full zv-animate-fade">
              {renderProviders(searchQuery)}
            </div>
          ) : activeTab === 'agents' ? (
            <div data-testid="marketplace-ready-agents" className="flex flex-col gap-5 zv-animate-fade">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="m-0 text-[15px] font-semibold text-zv-primary">
                      {t('marketplace.agents.title')}
                    </h2>
                    <span className="rounded-full bg-zv-sunken px-2 py-0.5 font-mono text-[10.5px] font-medium text-zv-muted">
                      {READY_AGENT_TEMPLATES.length}
                    </span>
                  </div>
                  <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
                    {t('marketplace.agents.subtitle')}
                  </p>
                </div>

                <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'all', labelKey: 'marketplace.agents.catAll' },
                      { id: 'productivity', labelKey: 'marketplace.agents.catProductivity' },
                      { id: 'engineering', labelKey: 'marketplace.agents.catEngineering' },
                      { id: 'research', labelKey: 'marketplace.agents.catResearch' },
                      { id: 'business', labelKey: 'marketplace.agents.catBusiness' },
                      { id: 'creative', labelKey: 'marketplace.agents.catCreative' },
                      { id: 'personal', labelKey: 'marketplace.agents.catPersonal' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setAgentCategory(cat.id)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-all duration-150 active:scale-95 cursor-pointer ${
                        agentCategory === cat.id
                          ? 'bg-zv-canvas text-zv-primary shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {t(cat.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {READY_AGENT_TEMPLATES.filter((tpl: ReadyAgentTemplate) => {
                  if (agentCategory !== 'all' && tpl.category !== agentCategory) return false;
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    tpl.namePt.toLowerCase().includes(q) ||
                    tpl.nameEn.toLowerCase().includes(q) ||
                    tpl.descriptionPt.toLowerCase().includes(q) ||
                    tpl.descriptionEn.toLowerCase().includes(q) ||
                    tpl.tags.some((tag) => tag.toLowerCase().includes(q))
                  );
                }).map((tpl: ReadyAgentTemplate, index: number) => {
                  const isInstalled = installedTemplateIds.has(tpl.id);
                  const isJustInstalled = justInstalledId === tpl.id;
                  const displayName = isPt ? tpl.namePt : tpl.nameEn;
                  return (
                    <div
                      key={tpl.id}
                      data-testid={`ready-agent-card-${tpl.id}`}
                      style={{ '--zv-stagger-index': Math.min(index, 12) } as React.CSSProperties}
                      className={`group flex items-start justify-between gap-3 rounded-2xl border p-4 transition-all duration-200 zv-animate-card-stagger hover:-translate-y-0.5 hover:shadow-sm ${
                        isJustInstalled
                          ? 'border-zv-success/60 bg-zv-success-soft/20 ring-2 ring-zv-success/25 scale-[1.01]'
                          : 'border-zv-line/75 bg-zv-surface/55 hover:border-zv-line hover:bg-zv-surface/95'
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          className={`shrink-0 pt-0.5 transition-transform duration-200 ${
                            isJustInstalled
                              ? 'scale-115 -rotate-3'
                              : 'group-hover:scale-110 group-hover:-rotate-2'
                          }`}
                        >
                          <ProceduralAvatar
                            name={displayName}
                            shape={tpl.shape}
                            color={tpl.color}
                            size={38}
                            motion={isJustInstalled ? 'stage' : 'idle'}
                          />
                        </div>
                        <div className="min-w-0 flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <strong className="truncate text-[13px] font-semibold text-zv-primary">
                              {displayName}
                            </strong>
                            <span className="rounded-md bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
                              {tpl.reasoningEffort}
                            </span>
                          </div>
                          <p className="m-0 text-[12px] leading-relaxed text-zv-muted line-clamp-2">
                            {isPt ? tpl.descriptionPt : tpl.descriptionEn}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {tpl.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full border border-zv-line/60 bg-zv-canvas/70 px-2 py-0.5 text-[10px] text-zv-secondary transition-colors group-hover:border-zv-line"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        data-testid={`install-ready-agent-${tpl.id}`}
                        disabled={isInstalled}
                        onClick={() => {
                          const bot = instantiateReadyAgentTemplate(tpl, isPt);
                          onInstallAgentTemplate?.(bot);
                          setInstalledTemplateIds((prev) => new Set([...prev, tpl.id]));
                          setJustInstalledId(tpl.id);
                          if (justInstalledTimerRef.current) {
                            clearTimeout(justInstalledTimerRef.current);
                          }
                          justInstalledTimerRef.current = setTimeout(() => {
                            setJustInstalledId((curr) => (curr === tpl.id ? null : curr));
                            justInstalledTimerRef.current = null;
                          }, 1600);
                          showToast(
                            t('marketplace.readyAgents.addedToBots', { name: displayName }),
                          );
                        }}
                        className={`shrink-0 inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11.5px] font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
                          isJustInstalled
                            ? 'bg-zv-success-solid text-white scale-105 shadow-xs cursor-default'
                            : isInstalled
                            ? 'bg-zv-success-soft text-zv-success cursor-default'
                            : 'border border-zv-line bg-zv-canvas text-zv-primary hover:bg-zv-primary hover:text-zv-canvas hover:border-transparent'
                        }`}
                      >
                        {isInstalled ? (
                          <>
                            <Icon name="chrome.check" size={12} />
                            <span>{t('marketplace.agents.installed')}</span>
                          </>
                        ) : (
                          <>
                            <Icon name="chrome.plus" size={12} />
                            <span>{t('marketplace.agents.install')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 zv-animate-fade">
              {/* Contextual Hero Showcase Card per active tab */}
              {(() => {
                const heroBrands: readonly [
                  string,
                  string,
                  string,
                  string,
                  string,
                  string,
                  string,
                  string,
                ] =
                  activeTab === 'plugins'
                    ? ['github', 'postgres', 'playwright', 'cloudflare', '1password', 'obsidian', 'stripe', 'posthog']
                    : activeTab === 'skills'
                    ? ['orchestrator', 'code-review', 'arquiteto', 'security', 'memory', 'search', 'openai', 'anthropic']
                    : ['figma', 'slack', 'notion', 'discord', 'canva', 'linear', 'gdrive', 'telegram'];
                const heroTitle =
                  activeTab === 'plugins'
                    ? t('marketplace.hero.pluginsTitle')
                    : activeTab === 'skills'
                    ? t('marketplace.hero.skillsTitle')
                    : t('marketplace.hero.designTitle');
                const heroDesc =
                  activeTab === 'plugins'
                    ? t('marketplace.hero.pluginsDesc')
                    : activeTab === 'skills'
                    ? t('marketplace.hero.skillsDesc')
                    : t('marketplace.hero.designDesc');
                return (
                  <div className="relative rounded-3xl overflow-hidden py-14 px-8 text-center border border-zv-line/30 bg-gradient-to-b from-zv-surface/90 via-zv-surface/60 to-zv-canvas shadow-sm min-h-[220px] flex items-center justify-center">
                    <div
                      className="absolute inset-0 pointer-events-none opacity-40"
                      style={{
                        background:
                          activeTab === 'plugins'
                            ? 'radial-gradient(ellipse 65% 50% at 50% 35%, rgba(99, 102, 241, 0.14), transparent 70%)'
                            : activeTab === 'skills'
                            ? 'radial-gradient(ellipse 65% 50% at 50% 35%, rgba(245, 158, 11, 0.12), transparent 70%)'
                            : 'radial-gradient(ellipse 65% 50% at 50% 35%, rgba(16, 185, 129, 0.12), transparent 70%)',
                      }}
                    />

                    {/* Left constellation */}
                    <div className="hidden md:flex absolute left-8 top-7 items-center justify-center -rotate-6 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-a">
                      <BrandIcon name={heroBrands[0]} size={38} />
                    </div>
                    <div className="hidden md:flex absolute left-28 top-20 items-center justify-center rotate-6 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-b">
                      <BrandIcon name={heroBrands[1]} size={34} />
                    </div>
                    <div className="hidden md:flex absolute left-12 bottom-8 items-center justify-center -rotate-3 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-b">
                      <BrandIcon name={heroBrands[2]} size={36} />
                    </div>
                    <div className="hidden lg:flex absolute left-36 bottom-6 items-center justify-center rotate-8 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-a">
                      <BrandIcon name={heroBrands[3]} size={32} />
                    </div>

                    {/* Right constellation */}
                    <div className="hidden md:flex absolute right-8 top-7 items-center justify-center rotate-6 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-b">
                      <BrandIcon name={heroBrands[4]} size={38} />
                    </div>
                    <div className="hidden md:flex absolute right-28 top-20 items-center justify-center -rotate-6 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-a">
                      <BrandIcon name={heroBrands[5]} size={34} />
                    </div>
                    <div className="hidden md:flex absolute right-12 bottom-8 items-center justify-center rotate-3 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-a">
                      <BrandIcon name={heroBrands[6]} size={36} />
                    </div>
                    <div className="hidden lg:flex absolute right-36 bottom-6 items-center justify-center -rotate-8 transition-transform hover:rotate-0 hover:scale-110 p-2 rounded-2xl bg-zv-raised/90 shadow-md border border-zv-line/20 backdrop-blur-sm zv-hero-float-b">
                      <BrandIcon name={heroBrands[7]} size={32} />
                    </div>

                    {/* Center Content */}
                    <div className="relative z-10 flex flex-col items-center max-w-md mx-auto">
                      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zv-primary">
                        {heroTitle}
                      </h2>
                      <p className="text-xs text-zv-secondary mt-2 max-w-sm leading-relaxed">
                        {heroDesc}
                      </p>

                      <div className="flex md:hidden items-center justify-center gap-2 mt-4">
                        {heroBrands.slice(0, 6).map((b) => (
                          <BrandIcon key={b} name={b} size={30} />
                        ))}
                      </div>

                      <div className="mt-6 flex items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const firstUninstalled = visibleItems.find((i) => !i.installed) ?? visibleItems[0];
                            if (firstUninstalled) setSelectedItem(firstUninstalled);
                          }}
                          className="px-7 py-2.5 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 font-medium text-xs shadow-md transition-all cursor-pointer"
                        >
                          {t('marketplace.hero.explore')}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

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
                          ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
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
                <div className="flex items-center justify-between mt-2 mb-1">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-lg font-bold tracking-tight text-zv-primary">
                      {activeTab === 'connectors'
                        ? t('marketplace.topConnectors')
                        : activeTab === 'skills'
                        ? t('marketplace.skillsTab')
                        : t('marketplace.pluginsTab')}
                    </h2>
                    <span className="text-sm text-zv-muted font-normal">
                      ({visibleItems.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSkillFilter('all');
                    }}
                    className="text-xs text-zv-secondary hover:text-zv-primary font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>{t('marketplace.showAll')}</span>
                    <Icon name="chrome.arrow-right" size={12} />
                  </button>
                </div>

                {isLoading ? (
                  <div className={layoutMode === 'list' ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
                    {[0, 1, 2, 3, 4, 5].map((idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-5 rounded-2xl border border-zv-line/25 zv-animate-skeleton gap-4"
                      >
                        <div className="flex items-center gap-3.5 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-zv-hover shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-32 rounded bg-zv-hover" />
                            <div className="h-3 w-48 rounded bg-zv-hover/70" />
                          </div>
                        </div>
                        <div className="h-7 w-20 rounded-full bg-zv-hover shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : visibleItems.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-12 border border-dashed border-zv-line rounded-2xl text-center">
                    <span className="text-xs font-medium text-zv-primary">{t('marketplace.emptyTitle')}</span>
                    <span className="text-[11px] text-zv-muted mt-1">{t('marketplace.emptyBody')}</span>
                  </div>
                ) : (
                  <div className={layoutMode === 'list' ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
                    {visibleItems.map((item, idx) => renderCard(item, idx))}
                  </div>
                )}
              </section>

              {activeTab === 'connectors' && renderConnectorsExtra && (
                <div className="pt-2" data-testid="marketplace-connectors-extra">
                  {renderConnectorsExtra(searchQuery)}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* 3. Add Custom Item Modal */}
      {showAddModal && (
        <div
          onClick={() => setShowAddModal(false)}
          className="fixed inset-0 z-50 bg-zv-scrim backdrop-blur-sm flex items-center justify-center p-4 zv-animate-modal-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zv-canvas border border-zv-line shadow-2xl flex flex-col overflow-hidden zv-animate-modal-surface"
          >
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
                <label className="text-[11px] font-medium text-zv-secondary">
                  {t('marketplace.column.type')}
                </label>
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

              {addType === 'mcp' && (
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">
                    Transporte MCP
                  </label>
                  <div className="grid grid-cols-3 p-0.5 rounded-lg bg-zv-surface border border-zv-line text-center text-[11px]">
                    {(
                      [
                        { id: 'stdio', label: 'stdio' },
                        { id: 'streamable-http', label: 'HTTP' },
                        { id: 'sse', label: 'SSE' },
                      ] as const
                    ).map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => setAddTransport(tr.id)}
                        className={`py-1 rounded-md transition-colors cursor-pointer ${
                          addTransport === tr.id
                            ? 'bg-zv-canvas text-zv-primary shadow-xs font-medium'
                            : 'text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">
                  {addType === 'mcp' && addTransport !== 'stdio'
                    ? 'URL do servidor MCP'
                    : t('marketplace.executionCommand')}
                </label>
                {addType === 'mcp' && addTransport !== 'stdio' ? (
                  <input
                    type="url"
                    value={addUrl}
                    onChange={(e) => setAddUrl(e.target.value)}
                    placeholder="https://mcp.exemplo.com/mcp"
                    className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary font-mono outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    value={addCommand}
                    onChange={(e) => setAddCommand(e.target.value)}
                    placeholder="npx -y @modelcontextprotocol/server-filesystem"
                    className="bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-xs text-zv-primary font-mono outline-none"
                  />
                )}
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
