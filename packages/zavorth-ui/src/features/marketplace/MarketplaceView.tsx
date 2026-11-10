import React, { useState, useMemo, useEffect } from 'react';
import { BrandIcon } from './BrandIcons';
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
      showToast('Erro ao atualizar catálogo de extensões.');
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
        showToast(
          nextState
            ? `Instalado com sucesso: ${item.name}`
            : `Desinstalado com sucesso: ${item.name}`
        );
      } else {
        showToast(`Falha na operação para: ${item.name}`);
      }
    } catch (err) {
      console.error('[MarketplaceView] Error toggling install:', err);
      showToast(`Erro na operação: ${err instanceof Error ? err.message : String(err)}`);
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
          showToast(`Extensão '${name}' adicionada com sucesso!`);
          setShowAddModal(false);
          setAddName('');
          setAddDesc('');
          setAddCommand('');
          await loadCatalog();
          return;
        }
      }
      showToast('Falha ao adicionar item customizado.');
    } catch (err) {
      console.error('[MarketplaceView] Failed adding custom item:', err);
      showToast('Erro ao salvar item.');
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

  const renderCard = (item: MarketplaceItem) => {
    const isBusy = busyItems.has(item.id);
    return (
      <div
        key={item.id}
        className="flex flex-col justify-between p-4 rounded-xl bg-[#1a191f] border border-[#26242e] hover:border-[#383545] transition-all group"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandIcon name={item.brandIcon || item.id} size={36} />
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[13.5px] text-[#f0edf5] group-hover:text-[#ffffff] transition-colors">
                    {item.name}
                  </span>
                  {item.version && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#25232d] text-[#8e8b9e] font-mono border border-[#322f3e]">
                      v{item.version}
                    </span>
                  )}
                </div>
                {item.author && (
                  <span className="text-[11px] text-[#716e80]">por {item.author}</span>
                )}
              </div>
            </div>

            <span
              className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full border ${
                item.installed
                  ? 'bg-[#1b2b22] text-[#4ade80] border-[#224430]'
                  : 'bg-[#22202a] text-[#8e8b9e] border-[#2d2a38]'
              }`}
            >
              {item.installed ? 'Instalado' : 'Disponível'}
            </span>
          </div>

          <p className="text-[12px] text-[#9f9cae] leading-relaxed line-clamp-2">
            {item.description}
          </p>
        </div>

        <div className="mt-4 pt-3 border-t border-[#24222c] flex items-center justify-between">
          <div className="flex items-center gap-1.5 overflow-hidden">
            {item.capabilities?.slice(0, 2).map((cap) => (
              <span
                key={cap}
                className="text-[10px] px-1.5 py-0.5 rounded bg-[#201f27] text-[#7c798c] font-mono truncate border border-[#2b2936]"
              >
                {cap}
              </span>
            ))}
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => handleToggleInstall(item, e)}
            className={`px-3 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              item.installed
                ? 'bg-[#292224] text-[#f87171] hover:bg-[#38262a] border border-[#48282e]'
                : 'bg-[#282635] text-[#f0edf5] hover:bg-[#343245] border border-[#3e3b52]'
            } disabled:opacity-50`}
          >
            {isBusy ? (
              <span className="animate-spin inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" />
            ) : item.installed ? (
              'Desinstalar'
            ) : (
              'Instalar'
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className={`flex h-full w-full bg-[#141316] text-[#f0edf5] overflow-hidden select-none ${className || ''}`}>
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="h-14 px-6 border-b border-[#201f27] flex items-center justify-between bg-[#16151a]">
          <div className="flex items-center gap-4">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-md hover:bg-[#201f27] text-[#8e8b9e] hover:text-[#f0edf5] transition-colors cursor-pointer"
                title="Voltar ao Workspace"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
              </button>
            )}

            <div className="flex items-center gap-2">
              <span className="font-semibold text-[15px] tracking-tight">Marketplace & Personalizar</span>
              <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-[#22202a] text-[#9d9aa8] border border-[#2d2b38] font-mono">
                Sovereign Core
              </span>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar plugins, skills, MCP..."
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#1c1b22] border border-[#2a2835] text-[12px] text-[#f0edf5] placeholder-[#656372] focus:outline-none focus:border-[#4d4960] transition-colors"
            />
            <svg
              className="absolute left-2.5 top-2.5 text-[#656372]"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-[#7c798c] hover:text-[#f0edf5] text-[12px] cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </header>

        {/* Tab & Filter Bar */}
        <div className="px-6 py-3 border-b border-[#201f27] bg-[#141316] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('plugins')}
              className={`h-7 px-3 rounded-md text-[12.5px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'plugins'
                  ? 'bg-[#292735] text-[#ffffff] border border-[#3a374c]'
                  : 'text-[#8e8b9e] hover:bg-[#1c1b22] hover:text-[#f0edf5]'
              }`}
            >
              <span>Plugins & Bridges</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#1b1a23] text-[#a5a2b5]">
                {plugins.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('skills')}
              className={`h-7 px-3 rounded-md text-[12.5px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'skills'
                  ? 'bg-[#292735] text-[#ffffff] border border-[#3a374c]'
                  : 'text-[#8e8b9e] hover:bg-[#1c1b22] hover:text-[#f0edf5]'
              }`}
            >
              <span>Habilidades (Skills)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#1b1a23] text-[#a5a2b5]">
                {skills.length}
              </span>
            </button>
          </div>

          {activeTab === 'skills' && (
            <div className="flex items-center gap-1 bg-[#1a1920] p-0.5 rounded-lg border border-[#272532]">
              {(['all', 'personal', 'system'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setSkillFilter(filter)}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer capitalize ${
                    skillFilter === filter
                      ? 'bg-[#2d2a3c] text-[#ffffff]'
                      : 'text-[#7d7a8c] hover:text-[#f0edf5]'
                  }`}
                >
                  {filter === 'all' ? 'Todas' : filter === 'personal' ? 'Pessoais' : 'Sistema'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Items Grid */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6 scrollbar-thin">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <span className="text-[13px] text-[#7d7a8c] flex items-center gap-2">
                <span className="animate-spin inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full" />
                Sincronizando com o Gateway Zavorth...
              </span>
            </div>
          )}

          {!isLoading && visibleItems.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <span className="text-[14px] text-[#8e8b9e]">Nenhuma extensão encontrada.</span>
              <span className="text-[12px] text-[#656372] mt-1">
                Tente ajustar os filtros ou o termo de busca.
              </span>
            </div>
          )}

          {!isLoading && activeTab === 'plugins' && (
            <>
              {channelPlugins.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-[12px] font-semibold text-[#8e8b9e] uppercase tracking-wider">
                    Canais & Mensageria ({channelPlugins.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {channelPlugins.map(renderCard)}
                  </div>
                </section>
              )}

              {integrationPlugins.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-[12px] font-semibold text-[#8e8b9e] uppercase tracking-wider">
                    Bridges & Ferramentas ({integrationPlugins.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {integrationPlugins.map(renderCard)}
                  </div>
                </section>
              )}

              {infrastructurePlugins.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-[12px] font-semibold text-[#8e8b9e] uppercase tracking-wider">
                    Servidores MCP & Infraestrutura ({infrastructurePlugins.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {infrastructurePlugins.map(renderCard)}
                  </div>
                </section>
              )}

              {searchPlugins.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-[12px] font-semibold text-[#8e8b9e] uppercase tracking-wider">
                    Busca & Automação Web ({searchPlugins.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {searchPlugins.map(renderCard)}
                  </div>
                </section>
              )}

              {corePlugins.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-[12px] font-semibold text-[#8e8b9e] uppercase tracking-wider">
                    Memória & Guardiões do Sistema ({corePlugins.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {corePlugins.map(renderCard)}
                  </div>
                </section>
              )}
            </>
          )}

          {!isLoading && activeTab === 'skills' && visibleItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {visibleItems.map(renderCard)}
            </div>
          )}
        </div>
      </div>

      {/* Right Sidebar: "Personalizar" (Stats & Custom Additions) */}
      <aside className="w-80 border-l border-[#201f27] bg-[#16151a] flex flex-col p-5 gap-5 shrink-0">
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-[14px] text-[#f0edf5]">Personalizar Workspace</span>
          <span className="text-[12px] text-[#7d7a8c] leading-relaxed">
            Configure e estenda as ferramentas do seu agente governado.
          </span>
        </div>

        {/* Stats Summary Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-[#1a1920] border border-[#26242e] flex flex-col">
            <span className="text-[10.5px] uppercase font-semibold text-[#7c798c]">Plugins Ativos</span>
            <span className="text-[20px] font-bold text-[#4ade80] mt-0.5">{installedPluginsCount}</span>
          </div>
          <div className="p-3 rounded-lg bg-[#1a1920] border border-[#26242e] flex flex-col">
            <span className="text-[10.5px] uppercase font-semibold text-[#7c798c]">Skills Ativas</span>
            <span className="text-[20px] font-bold text-[#60a5fa] mt-0.5">{installedSkillsCount}</span>
          </div>
        </div>

        {/* Action Button: Add Custom Item */}
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full h-9 rounded-lg bg-[#2b273b] hover:bg-[#37324c] border border-[#3f3956] text-[#ffffff] font-medium text-[12.5px] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Adicionar Personalizado</span>
        </button>

        {/* System Invariant Notice */}
        <div className="mt-auto p-3.5 rounded-lg bg-[#1b1923] border border-[#292638] flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#4ade80]" />
            <span className="text-[11.5px] font-medium text-[#f0edf5]">Governança Zavorth</span>
          </div>
          <span className="text-[11px] text-[#8e8b9e] leading-relaxed">
            Todas as extensões MCP e plugins executam em sandbox estrito sob controle transacional e verificação de contratos.
          </span>
        </div>
      </aside>

      {/* Add Custom Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#191820] border border-[#2e2b3c] shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-[#292638] flex items-center justify-between">
              <span className="font-semibold text-[14.5px] text-[#f0edf5]">Adicionar Extensão Customizada</span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-[#7d7a8c] hover:text-[#f0edf5] text-[14px] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddCustomSubmit} className="p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2 bg-[#141318] p-1 rounded-lg border border-[#262432]">
                {(['mcp', 'plugin', 'skill'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAddType(type)}
                    className={`flex-1 h-7 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer uppercase ${
                      addType === type
                        ? 'bg-[#2e2a3f] text-[#ffffff]'
                        : 'text-[#7d7a8c] hover:text-[#f0edf5]'
                    }`}
                  >
                    {type === 'mcp' ? 'Servidor MCP' : type === 'plugin' ? 'Plugin' : 'Skill'}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-[#a5a2b5]">Nome da Extensão</label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="ex: Custom Postgres MCP"
                  className="h-8 px-3 rounded-lg bg-[#15141a] border border-[#2c293a] text-[12.5px] text-[#f0edf5] focus:outline-none focus:border-[#524c6c]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-[#a5a2b5]">Descrição</label>
                <input
                  type="text"
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder="Finalidade da extensão"
                  className="h-8 px-3 rounded-lg bg-[#15141a] border border-[#2c293a] text-[12.5px] text-[#f0edf5] focus:outline-none focus:border-[#524c6c]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium text-[#a5a2b5]">
                  {addType === 'mcp' ? 'Comando de Execução (stdio/sse)' : 'Caminho ou Pacote'}
                </label>
                <input
                  type="text"
                  value={addCommand}
                  onChange={(e) => setAddCommand(e.target.value)}
                  placeholder={addType === 'mcp' ? 'npx -y @modelcontextprotocol/server-postgres' : './extensions/my-plugin'}
                  className="h-8 px-3 rounded-lg bg-[#15141a] border border-[#2c293a] text-[12px] font-mono text-[#f0edf5] focus:outline-none focus:border-[#524c6c]"
                />
              </div>

              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 rounded-lg text-[12px] text-[#8e8b9e] hover:bg-[#22202a] transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#3b3552] hover:bg-[#484164] border border-[#534b73] text-[12px] font-medium text-[#ffffff] transition-colors cursor-pointer"
                >
                  Adicionar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[#23202d] text-[#f0edf5] border border-[#3d384e] shadow-xl text-[12.5px] font-medium flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <span className="w-2 h-2 rounded-full bg-[#4ade80]" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
