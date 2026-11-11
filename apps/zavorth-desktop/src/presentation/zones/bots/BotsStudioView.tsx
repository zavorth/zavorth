import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconRobot,
  IconPlus,
  IconSearch,
  IconShieldCheck,
  IconCpu,
  IconArrowLeft,
  IconSparkles,
  IconFilter,
  IconUsers,
  IconFlame,
  IconPaw,
  IconMessageCircle,
  IconArrowRight,
} from '@tabler/icons-react';
import {
  type BotSummary,
  type BotComposition,
  BloubAvatar,
  ChannelClusterAvatar,
} from '@zavorth/ui';
import {
  botsStore,
  activeSessionIdStore,
  spawnBotSession,
  addBotToSwarm,
  saveBot,
  deleteBot,
} from '@/core/session/SessionBus';
import { activeSurfaceStore } from '@/core/marketplace/MarketplaceBus';
import { SovereignBotCard } from './SovereignBotCard';
import { BotForgeModal } from './BotForgeModal';
import { useTranslator } from '@zavorth/ui';

export interface BotsStudioViewProps {
  readonly onNavigateBack?: (() => void) | undefined;
  readonly className?: string | undefined;
}

type StudioViewTab = 'roster' | 'pods' | 'petdex';

export const BotsStudioView: React.FC<BotsStudioViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const bots = useStore(botsStore);
  const [currentTab, setCurrentTab] = useState<StudioViewTab>('roster');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedComposition, setSelectedComposition] = useState<string>('all');
  const [isForgeModalOpen, setIsForgeModalOpen] = useState(false);
  const [editingBot, setEditingBot] = useState<BotSummary | undefined>(undefined);

  const filteredBots = useMemo(() => {
    return bots.filter((b) => {
      const matchesSearch =
        !searchQuery.trim() ||
        b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (b.allowedTools && b.allowedTools.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase())));

      const matchesComposition =
        selectedComposition === 'all' || b.composition === selectedComposition;

      return matchesSearch && matchesComposition;
    });
  }, [bots, searchQuery, selectedComposition]);

  // Group bots by Swarm Pods
  const swarmPods = useMemo(() => {
    const podsMap = new Map<string, BotSummary[]>();
    for (const b of bots) {
      const group = b.group || 'Core Mesh Pod';
      const existing = podsMap.get(group) || [];
      existing.push(b);
      podsMap.set(group, existing);
    }
    return Array.from(podsMap.entries()).map(([name, members]) => ({
      name,
      members,
    }));
  }, [bots]);

  const handleOpenForge = (botToEdit?: BotSummary) => {
    setEditingBot(botToEdit);
    setIsForgeModalOpen(true);
  };

  const handleSaveBot = (bot: BotSummary) => {
    saveBot(bot);
    setIsForgeModalOpen(false);
    setEditingBot(undefined);
  };

  const handleSpawnChat = (botId: string) => {
    spawnBotSession(botId);
    activeSurfaceStore.set('workspace');
  };

  const handleOpenPodChannel = (podName: string) => {
    if (podName.toLowerCase().includes('launch')) {
      activeSessionIdStore.set('launch-channel');
    }
    activeSurfaceStore.set('workspace');
  };

  const handleAddToSwarm = (botId: string) => {
    addBotToSwarm(botId);
  };

  return (
    <div
      className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none ${className}`}
      data-testid="bots-studio-view"
    >
      {/* Studio Header Ribbon */}
      <header className="h-14 shrink-0 px-5 border-b border-zv-line bg-zv-raised/50 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('bots.studio.returnToWorkspace')}
            >
              <IconArrowLeft size={16} />
            </button>
          )}

          <div className="w-8 h-8 rounded-xl bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent shadow-xs">
            <IconRobot size={18} />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-zv-primary tracking-wide">
                Bots Studio
              </h1>
              <span className="text-[9.5px] uppercase font-mono px-2 py-0.5 rounded-full bg-zv-accent-soft/30 text-zv-accent border border-zv-line-accent/40 font-semibold">
                Multi-Agent Mesh
              </span>
            </div>
            <p className="text-[11px] text-zv-muted">
              Multi-Agent Pods &amp; Collaborative Channels • OpenBot Living Avatars • Autonomous Coordination
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* View Mode Switcher */}
          <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11.5px] font-medium">
            <button
              type="button"
              onClick={() => setCurrentTab('roster')}
              className={`h-7 px-3 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                currentTab === 'roster'
                  ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-secondary hover:text-zv-primary'
              }`}
            >
              <IconRobot size={13} />
              <span>Personas ({bots.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentTab('pods')}
              className={`h-7 px-3 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                currentTab === 'pods'
                  ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-secondary hover:text-zv-primary'
              }`}
            >
              <IconUsers size={13} />
              <span>Swarm Pods ({swarmPods.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentTab('petdex')}
              className={`h-7 px-3 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                currentTab === 'petdex'
                  ? 'bg-zv-overlay text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-secondary hover:text-zv-primary'
              }`}
            >
              <IconPaw size={13} />
              <span>{t('bots.studio.petdex')}</span>
            </button>
          </div>

          {/* Action Button: + Forge Bot */}
          <button
            type="button"
            onClick={() => handleOpenForge()}
            className="h-8 px-3.5 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11.5px] font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer ml-1"
          >
            <IconPlus size={14} stroke={2.5} />
            <span>{t('bots.studio.forgeBot')}</span>
          </button>
        </div>
      </header>

      {/* Filter & Search Bar (Active for Roster view) */}
      {currentTab === 'roster' && (
        <div className="px-5 py-3 border-b border-zv-line bg-zv-raised/20 flex items-center justify-between gap-4">
          {/* Composition Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {[
              { id: 'all', label: `All (${bots.length})` },
              { id: 'specialist', label: 'Specialists' },
              { id: 'verifier', label: 'Verifiers' },
              { id: 'swarm', label: 'Swarm Leaders' },
              { id: 'researcher', label: 'Researchers' },
            ].map((pill) => {
              const isActive = selectedComposition === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSelectedComposition(pill.id)}
                  className={`h-7 px-3 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-zv-overlay text-zv-primary border-zv-line-accent shadow-xs'
                      : 'text-zv-secondary hover:text-zv-primary bg-zv-sunken/60 border-zv-line'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-72 flex items-center">
            <IconSearch size={13} className="absolute left-2.5 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('bots.studio.search')}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors"
            />
          </div>
        </div>
      )}

      {/* Main View Area */}
      <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
        {/* TAB 1: PERSONAS ROSTER */}
        {currentTab === 'roster' && (
          <>
            {filteredBots.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
                <IconRobot size={36} className="text-zv-disabled mb-1" />
                <h3 className="text-sm font-semibold text-zv-primary">{t('bots.studio.empty')}</h3>
                <p className="text-[12px] text-zv-secondary max-w-sm">
                  {searchQuery
                    ? `No personas matched query "${searchQuery}". Clear your search to view all.`
                    : 'No sovereign bots registered yet in the local mesh.'}
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenForge()}
                  className="mt-2 h-8 px-3.5 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <IconPlus size={13} />
                  <span>{t('bots.studio.forgeFirst')}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBots.map((bot) => (
                  <SovereignBotCard
                    key={bot.id}
                    bot={bot}
                    onSpawnChat={handleSpawnChat}
                    onAddToSwarm={handleAddToSwarm}
                    onEdit={() => handleOpenForge(bot)}
                    onDelete={(id) => deleteBot(id)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 2: SWARM PODS & TEAMS */}
        {currentTab === 'pods' && (
          <div className="flex flex-col gap-5">
            <div className="p-4 rounded-2xl bg-zv-sunken/40 border border-zv-line flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zv-primary">{t('bots.studio.pods')}</h3>
                <p className="text-[12px] text-zv-secondary">
                  {t('bots.studio.podsBody')}</p>
              </div>
              <button
                type="button"
                onClick={() => handleOpenForge()}
                className="h-8 px-3 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-[11.5px] font-semibold text-zv-primary flex items-center gap-1.5 cursor-pointer"
              >
                <IconPlus size={13} />
                <span>{t('bots.studio.newPodMember')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {swarmPods.map((pod) => {
                const clusterMembers = pod.members.map((m) => ({
                  id: m.id,
                  name: m.name,
                  shape: m.shape,
                  color: m.color,
                  mood: 'curious' as const,
                }));

                const isLaunch = pod.name.toLowerCase().includes('launch');

                return (
                  <div
                    key={pod.name}
                    className="p-5 rounded-2xl border border-zv-line bg-zv-raised/80 hover:border-zv-line-accent transition-all flex flex-col gap-4 shadow-sm"
                  >
                    {/* Pod Header: Cluster Avatar + Title + Open Channel Button */}
                    <div className="flex items-center justify-between gap-3 border-b border-zv-line/60 pb-3">
                      <div className="flex items-center gap-3">
                        <ChannelClusterAvatar members={clusterMembers} size={42} />
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-[13.5px] font-semibold text-zv-primary tracking-wide">
                              {pod.name}
                            </h4>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zv-sunken border border-zv-line text-zv-secondary">
                              {pod.members.length} {pod.members.length === 1 ? 'agente' : 'agentes'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zv-muted">
                            {isLaunch
                              ? 'Launch team coordinating research, code and signals in real time'
                              : 'Autonomous pod with collaborative channels and distributed verification'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenPodChannel(pod.name)}
                        className="h-8 px-3 rounded-xl bg-zv-accent-soft hover:bg-zv-accent-hover text-zv-accent hover:text-zv-accent-contrast text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border border-zv-line-accent/50 shadow-xs"
                      >
                        <IconMessageCircle size={13} />
                        <span>Abrir Canal</span>
                        <IconArrowRight size={12} />
                      </button>
                    </div>

                    {/* Member Rows */}
                    <div className="flex flex-col gap-2">
                      {pod.members.map((member) => (
                        <div
                          key={member.id}
                          className="px-3 py-2 rounded-xl bg-zv-sunken/60 hover:bg-zv-sunken border border-zv-line flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <BloubAvatar
                              size={32}
                              name={member.name}
                              shape={member.shape}
                              color={member.color}
                              mood="curious"
                            />
                            <div className="w-28 shrink-0 flex flex-col">
                              <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                                {member.name}
                              </span>
                              <span className="text-[10.5px] font-mono text-zv-accent truncate">
                                @{member.id}
                              </span>
                            </div>

                            <p className="hidden md:block text-[11.5px] text-zv-secondary truncate flex-1 min-w-0 pr-2">
                              {member.mandate || member.role}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {member.id === 'atlas' ? (
                              <span className="text-[10px] font-semibold text-amber-500 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
                                {t('team.needsYou')}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                <span>Ativo</span>
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => handleSpawnChat(member.id)}
                              className="h-6 px-2.5 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[10.5px] font-medium transition-colors cursor-pointer"
                            >
                              {t('common.chat')}</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: PETDEX GALLERY */}
        {currentTab === 'petdex' && (
          <div className="flex flex-col gap-5">
            <div className="p-4 rounded-2xl bg-zv-sunken/40 border border-zv-line flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zv-primary">{t('bots.studio.companionGallery')}</h3>
                <p className="text-[12px] text-zv-secondary">
                  {t('bots.studio.companionBody')}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {([
                { name: 'Cyber Sentry', color: '#06b6d4', desc: 'Boundary scanner', shape: 'hexagon' as const, mood: 'focused' as const },
                { name: 'Chrono Fox',   color: '#f97316', desc: 'Timeline explorer', shape: 'diamond' as const, mood: 'curious' as const },
                { name: 'Nova Kitty',   color: '#ec4899', desc: 'UI/UX stylist',    shape: 'cloud'    as const, mood: 'happy'   as const },
                { name: 'Byte Drake',   color: '#10b981', desc: 'Code synthesizer', shape: 'squircle' as const, mood: 'focused' as const },
                { name: 'Quantum Owl',  color: '#8b5cf6', desc: 'Reasoning audit',  shape: 'crystal'  as const, mood: 'glasses' as const },
                { name: 'Turbo Snail',  color: '#eab308', desc: 'Background daemon', shape: 'blob'    as const, mood: 'sleepy'  as const },
              ] as const).map((pet) => (
                <div
                  key={pet.name}
                  className="p-3.5 rounded-2xl border border-zv-line bg-zv-raised flex flex-col items-center text-center gap-2 shadow-xs hover:border-zv-line-accent hover:shadow-md transition-all cursor-pointer group"
                >
                  <div className="relative mt-1">
                    <div className="absolute inset-0 rounded-full blur-md opacity-25 scale-75 group-hover:opacity-45 transition-opacity" style={{ backgroundColor: pet.color }} />
                    <BloubAvatar size={52} shape={pet.shape} color={pet.color} mood={pet.mood} name={pet.name} />
                  </div>
                  <h4 className="text-[12px] font-semibold text-zv-primary group-hover:text-zv-accent transition-colors">{pet.name}</h4>
                  <span className="text-[10px] text-zv-muted">{pet.desc}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bot Forge Modal */}
      <BotForgeModal
        initialBot={editingBot}
        isOpen={isForgeModalOpen}
        onClose={() => {
          setIsForgeModalOpen(false);
          setEditingBot(undefined);
        }}
        onSave={handleSaveBot}
      />
    </div>
  );
};
