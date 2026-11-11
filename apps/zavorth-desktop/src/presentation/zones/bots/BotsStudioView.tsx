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
  IconUpload,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition } from '@zavorth/ui';
import {
  botsStore,
  spawnBotSession,
  addBotToSwarm,
  saveBot,
  deleteBot,
} from '@/core/session/SessionBus';
import { activeSurfaceStore } from '@/core/marketplace/MarketplaceBus';
import { SovereignBotCard } from './SovereignBotCard';
import { BotForgeModal } from './BotForgeModal';

export interface BotsStudioViewProps {
  readonly onNavigateBack?: (() => void) | undefined;
  readonly className?: string | undefined;
}

export const BotsStudioView: React.FC<BotsStudioViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const bots = useStore(botsStore);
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
              title="Return to Workspace"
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
                Sovereign Bots Studio
              </h1>
              <span className="text-[9.5px] uppercase font-mono px-2 py-0.5 rounded-full bg-zv-accent-soft/30 text-zv-accent border border-zv-line-accent/40 font-semibold">
                Sovereign Mesh
              </span>
            </div>
            <p className="text-[11px] text-zv-muted">
              Universal Persona Forge • Domain-Driven Design (DDD) Governance • Multi-Agent Swarms
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Telemetry Status Badges */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-mono">
            <IconShieldCheck size={13} className="text-zv-success" />
            <span className="text-zv-muted">Governor:</span>
            <span className="text-zv-success font-medium">Armed</span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-mono">
            <IconCpu size={13} className="text-zv-accent" />
            <span className="text-zv-muted">Roster:</span>
            <span className="text-zv-accent font-medium">{bots.length} personas</span>
          </div>

          {/* Action Button: + Forge Bot */}
          <button
            type="button"
            onClick={() => handleOpenForge()}
            className="h-8 px-3.5 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11.5px] font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer ml-1"
          >
            <IconPlus size={14} stroke={2.5} />
            <span>Forge Bot</span>
          </button>
        </div>
      </header>

      {/* Filter & Search Bar */}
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
            placeholder="Search bots by role, tool, handle..."
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-violet transition-colors"
          />
        </div>
      </div>

      {/* Bots Grid */}
      <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
        {filteredBots.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
            <IconRobot size={36} className="text-zv-disabled mb-1" />
            <h3 className="text-sm font-semibold text-zv-primary">No Sovereign Bots Found</h3>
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
              <span>Forge Your First Bot</span>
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
      </div>

      {/* Bot Forge Modal (with Icon Generator) */}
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
