import React, { useState, useEffect, useMemo } from 'react';
import {
  IconX,
  IconSparkles,
  IconRobot,
  IconCheck,
  IconShield,
  IconTools,
  IconCpu,
  IconFlame,
  IconPalette,
  IconPaw,
  IconDice,
  IconLock,
  IconLockOpen,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition, BotIsolationMode, BotLook } from '@zavorth/ui';
import {
  AgentOrb,
  BotFace,
  ORB_PALETTES,
  BOT_AVATAR_PALETTE,
  type AIOrbState,
  type OrbPaletteConfig,
  type BotFaceShape,
  type BotFaceExpression,
} from '@zavorth/ui';

export interface BotForgeModalProps {
  readonly initialBot?: BotSummary | undefined;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (bot: BotSummary) => void;
}

const AVAILABLE_TOOLS = [
  { id: 'read_file', label: 'File Read', desc: 'Inspect source code, configs and logs' },
  { id: 'edit_file', label: 'File Edit & Patch', desc: 'Surgical code modifications and diffs' },
  { id: 'run_command', label: 'Command Execution', desc: 'Run build, test, and system CLI scripts' },
  { id: 'inspect_security', label: 'Security Boundary', desc: 'Scan secrets, permissions, and audit logs' },
  { id: 'playwright_browser', label: 'Playwright Browser', desc: 'E2E browser automation and UI testing' },
  { id: 'database_query', label: 'Database & SQLite', desc: 'Run structured SQL queries and audits' },
  { id: 'git_operations', label: 'Git & Worktrees', desc: 'Branches, commits, diffs and rollback trees' },
] as const;

const PETDEX_COMPANIONS = [
  { id: 'pet-sentinel', name: 'Cyber Sentry', color: '#06b6d4' },
  { id: 'pet-fox', name: 'Chrono Fox', color: '#f97316' },
  { id: 'pet-kitty', name: 'Nova Kitty', color: '#ec4899' },
  { id: 'pet-drake', name: 'Byte Drake', color: '#10b981' },
  { id: 'pet-owl', name: 'Quantum Owl', color: '#8b5cf6' },
  { id: 'pet-snail', name: 'Turbo Snail', color: '#eab308' },
] as const;

export const BotForgeModal: React.FC<BotForgeModalProps> = ({
  initialBot,
  isOpen,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<'appearance' | 'persona' | 'runtime' | 'swarm'>('appearance');

  // Form Fields
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [mandate, setMandate] = useState('');
  const [composition, setComposition] = useState<BotComposition>('specialist');
  const [isolationMode, setIsolationMode] = useState<BotIsolationMode>('direct');
  const [modelPreference, setModelPreference] = useState('DeepSeek-V4.1-Flash');
  const [selectedTools, setSelectedTools] = useState<string[]>(['read_file', 'edit_file']);
  const [podGroup, setPodGroup] = useState<string>('Core Mesh Pod');

  // Avatar & Look Fields (OpenBot + Hermes standard)
  const [look, setLook] = useState<BotLook>('orb');
  const [selectedPaletteIndex, setSelectedPaletteIndex] = useState<number>(1); // Grok Blue default
  const [faceShape, setFaceShape] = useState<BotFaceShape>('squircle');
  const [faceColor, setFaceColor] = useState<string>('#3b82f6');
  const [faceExpression, setFaceExpression] = useState<BotFaceExpression>('neutral');
  const [isFaceLocked, setIsFaceLocked] = useState<boolean>(true);
  const [previewOrbState, setPreviewOrbState] = useState<AIOrbState>('idle');
  const [selectedPet, setSelectedPet] = useState<string>('pet-sentinel');

  // Initialize form when opening
  useEffect(() => {
    if (initialBot) {
      setId(initialBot.id);
      setName(initialBot.name);
      setRole(initialBot.role);
      setMandate(initialBot.mandate || initialBot.role);
      setComposition(initialBot.composition);
      setIsolationMode(initialBot.isolationMode);
      setModelPreference(initialBot.modelPreference || 'DeepSeek-V4.1-Flash');
      setSelectedTools(initialBot.allowedTools ? [...initialBot.allowedTools] : ['read_file', 'edit_file']);
      setLook(initialBot.look || 'orb');
      setFaceColor(initialBot.color || '#3b82f6');
      setFaceShape((initialBot.shape as BotFaceShape) || 'squircle');
      setPodGroup(initialBot.group || 'Core Mesh Pod');
    } else {
      setId('');
      setName('');
      setRole('');
      setMandate('');
      setComposition('specialist');
      setIsolationMode('direct');
      setModelPreference('DeepSeek-V4.1-Flash');
      setSelectedTools(['read_file', 'edit_file', 'run_command']);
      setLook('orb');
      setSelectedPaletteIndex(1);
      setFaceColor('#3b82f6');
      setFaceShape('squircle');
      setPodGroup('Core Mesh Pod');
    }
  }, [initialBot, isOpen]);

  // Auto-slug handle if id is empty or synced
  const handleNameChange = (val: string) => {
    setName(val);
    if (!initialBot) {
      const slug = val
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      setId(slug);
    }
  };

  const handleRandomizeFace = () => {
    const shapes: BotFaceShape[] = ['squircle', 'circle', 'pill', 'hexagon', 'triangle', 'cube', 'cloud'];
    const expressions: BotFaceExpression[] = ['neutral', 'smile', 'wink', 'glasses', 'focused'];
    const nextShape = shapes[Math.floor(Math.random() * shapes.length)] ?? 'squircle';
    const nextColor = BOT_AVATAR_PALETTE[Math.floor(Math.random() * BOT_AVATAR_PALETTE.length)]?.hex ?? '#3b82f6';
    const nextExpr = expressions[Math.floor(Math.random() * expressions.length)] ?? 'neutral';

    setFaceShape(nextShape);
    setFaceColor(nextColor);
    setFaceExpression(nextExpr);
  };

  const handleToolToggle = (toolId: string) => {
    setSelectedTools((prev) =>
      prev.includes(toolId) ? prev.filter((t) => t !== toolId) : [...prev, toolId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !name.trim()) return;

    const bot: BotSummary = {
      id: id.trim().toLowerCase(),
      name: name.trim(),
      role: role.trim() || 'Autonomous Agent Persona',
      mandate: mandate.trim() || role.trim(),
      avatar: (look === 'orb' ? 'robot' : faceShape) as any,
      composition,
      isolationMode,
      presence: 'idle',
      modelPreference,
      allowedTools: selectedTools,
      look,
      color: faceColor,
      orbPalette: look === 'orb' ? ORB_PALETTES[selectedPaletteIndex] : undefined,
      shape: faceShape,
      group: podGroup,
    };

    onSave(bot);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-zv-scrim backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200 select-none"
      data-testid="bot-forge-modal"
    >
      <div className="w-full max-w-2xl bg-zv-raised border border-zv-line rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[90vh] text-zv-primary">
        {/* Header */}
        <header className="px-5 py-3.5 border-b border-zv-line flex items-center justify-between bg-zv-canvas/60">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent">
              <IconRobot size={16} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zv-primary">
                {initialBot ? 'Edit Sovereign Persona' : 'Sovereign Bot Forge'}
              </h2>
              <p className="text-[11px] text-zv-muted">
                Synthesize autonomous agent personas with Grok AI Orbs & DDD contracts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title="Close"
          >
            <IconX size={16} />
          </button>
        </header>

        {/* Live Hero Preview Bar */}
        <div className="px-6 py-4 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            {/* Live Living Avatar Preview */}
            <div className="relative flex items-center justify-center">
              {look === 'orb' ? (
                <AgentOrb
                  size={76}
                  state={previewOrbState}
                  palette={ORB_PALETTES[selectedPaletteIndex]}
                  seed={id || name || 'zavorth'}
                  title="Live Grok Orb Preview"
                />
              ) : look === 'face' ? (
                <BotFace
                  size={76}
                  name={id || name || 'agent'}
                  shape={faceShape}
                  color={faceColor}
                  expression={faceExpression}
                  title="Live Procedural Face Preview"
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center text-zv-on-brand text-2xl font-bold shadow-zv-md"
                  style={{
                    backgroundColor:
                      PETDEX_COMPANIONS.find((p) => p.id === selectedPet)?.color ?? '#8b5cf6',
                  }}
                >
                  <IconPaw size={26} />
                </div>
              )}
            </div>

            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-zv-primary">
                  {name.trim() || 'Unnamed Agent'}
                </span>
                <span className="text-xs font-mono text-zv-accent">
                  @{id.trim() || 'handle'}
                </span>
              </div>
              <p className="text-[11.5px] text-zv-secondary line-clamp-1 max-w-sm">
                {role.trim() || 'Autonomous specialist persona under DDD governance'}
              </p>

              {/* State Tester Pills for the Grok Orb */}
              {look === 'orb' && (
                <div className="flex items-center gap-1 mt-2">
                  <span className="text-[10px] text-zv-disabled uppercase font-mono mr-1">Preview state:</span>
                  {(['idle', 'listening', 'thinking', 'working', 'done'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setPreviewOrbState(st)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors cursor-pointer ${
                        previewOrbState === st
                          ? 'bg-zv-accent-soft text-zv-accent font-semibold border border-zv-line-accent'
                          : 'bg-zv-raised text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary font-semibold">
              {composition}
            </span>
            <span className="text-[10px] font-mono text-zv-muted">
              iso: {isolationMode}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center px-5 border-b border-zv-line bg-zv-canvas/40 gap-1 text-[12px] font-medium">
          {[
            { id: 'appearance', label: 'Look & Avatar', icon: IconPalette },
            { id: 'persona', label: 'Persona Spec', icon: IconRobot },
            { id: 'runtime', label: 'Runtime & Governance', icon: IconCpu },
            { id: 'swarm', label: 'Swarm Pods', icon: IconUsers },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`h-9 px-3.5 flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
                  isActive
                    ? 'border-zv-accent text-zv-primary font-semibold'
                    : 'border-transparent text-zv-secondary hover:text-zv-primary'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-zv-accent' : 'text-zv-muted'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Form Content */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 scrollbar-thin">
          {/* TAB 1: APPEARANCE (Grok Orb / Procedural Face / Pet) */}
          {activeTab === 'appearance' && (
            <div className="flex flex-col gap-4">
              {/* Look Mode Selector (OpenBot botLook) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-semibold text-zv-primary uppercase tracking-wider">
                  Avatar Paradigm
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setLook('orb')}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      look === 'orb'
                        ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                        : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold text-zv-primary">Grok AI Orb</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-accent-soft text-zv-accent font-mono font-semibold">
                        Grok / OpenBot
                      </span>
                    </div>
                    <span className="text-[11px] text-zv-secondary">
                      Fluid animated mesh gradient sphere with depth rim & specular sheen
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLook('face')}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      look === 'face'
                        ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                        : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold text-zv-primary">Procedural Face</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised text-zv-muted font-mono">
                        Bloub
                      </span>
                    </div>
                    <span className="text-[11px] text-zv-secondary">
                      Vector silhouette avatar with expressive eyes and 17 curated swatches
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLook('pet')}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      look === 'pet'
                        ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                        : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold text-zv-primary">Petdex Companion</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised text-zv-muted font-mono">
                        Pet
                      </span>
                    </div>
                    <span className="text-[11px] text-zv-secondary">
                      Adopt a procedural companion pet sprite from the local Petdex gallery
                    </span>
                  </button>
                </div>
              </div>

              {/* Sub-section: Grok AI Orb Palettes */}
              {look === 'orb' && (
                <div className="flex flex-col gap-2 p-4 rounded-xl bg-zv-canvas/60 border border-zv-line">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-semibold text-zv-primary">
                      Orb Color Palette (8 Curated Dynamic Meshes)
                    </label>
                    <span className="text-[11px] text-zv-muted font-mono">
                      Selected: #{selectedPaletteIndex + 1}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2.5">
                    {ORB_PALETTES.map((pal, idx) => {
                      const isSelected = selectedPaletteIndex === idx;
                      const labels = [
                        'Mint Emerald',
                        'Grok Electric',
                        'Indigo Deep',
                        'Sky Azure',
                        'Sunset Amber',
                        'Coral Rose',
                        'Lilac Cyber',
                        'Aurora Teal',
                      ];
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedPaletteIndex(idx)}
                          className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                              : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent'
                          }`}
                        >
                          {/* Mini Orb Palette Swatch preview */}
                          <div
                            className="w-6 h-6 rounded-full shrink-0 shadow-xs"
                            style={{
                              background: `conic-gradient(from 0deg, ${pal.c1}, ${pal.c2}, ${pal.c3}, ${pal.c4}, ${pal.c1})`,
                            }}
                          />
                          <div className="min-w-0 text-left">
                            <span className="text-[11px] font-medium text-zv-primary block truncate">
                              {labels[idx]}
                            </span>
                            <span className="text-[9.5px] text-zv-muted font-mono">
                              #{idx + 1}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sub-section: Procedural Face (Hermes & OpenBot standard) */}
              {look === 'face' && (
                <div className="flex flex-col gap-4 p-4 rounded-xl bg-zv-canvas/60 border border-zv-line">
                  {/* Silhouette Shapes */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11.5px] font-semibold text-zv-primary">
                        Silhouette Shape
                      </label>
                      <button
                        type="button"
                        onClick={handleRandomizeFace}
                        className="text-[11px] text-zv-accent hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <IconDice size={12} />
                        <span>Randomize Face</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {(['squircle', 'circle', 'pill', 'hexagon', 'triangle', 'cube', 'cloud', 'drop'] as BotFaceShape[]).map(
                        (sh) => {
                          const isSel = faceShape === sh;
                          return (
                            <button
                              key={sh}
                              type="button"
                              onClick={() => setFaceShape(sh)}
                              className={`h-8 px-3 rounded-lg border text-[11.5px] capitalize font-medium transition-all cursor-pointer ${
                                isSel
                                  ? 'bg-zv-overlay border-zv-line-accent text-zv-primary shadow-xs'
                                  : 'bg-zv-sunken border-zv-line text-zv-secondary hover:text-zv-primary'
                              }`}
                            >
                              {sh}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* 17 Curated OpenBot Swatches */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11.5px] font-semibold text-zv-primary">
                      Curated Swatches (17 OpenBot Choices)
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {BOT_AVATAR_PALETTE.map((c) => {
                        const isSel = faceColor === c.hex;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setFaceColor(c.hex)}
                            title={`${c.label} (${c.hex})`}
                            className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer hover:scale-110 ${
                              isSel ? 'border-zv-primary scale-110 shadow-sm' : 'border-zv-line'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Eye Expression */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11.5px] font-semibold text-zv-primary">
                      Eye Expression
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {(['neutral', 'smile', 'wink', 'glasses', 'focused', 'sleepy'] as BotFaceExpression[]).map(
                        (expr) => {
                          const isSel = faceExpression === expr;
                          return (
                            <button
                              key={expr}
                              type="button"
                              onClick={() => setFaceExpression(expr)}
                              className={`h-7 px-2.5 rounded-lg border text-[11px] capitalize transition-colors cursor-pointer ${
                                isSel
                                  ? 'bg-zv-overlay border-zv-line-accent text-zv-primary font-medium'
                                  : 'bg-zv-sunken border-zv-line text-zv-secondary hover:text-zv-primary'
                              }`}
                            >
                              {expr}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-section: Companion Pet */}
              {look === 'pet' && (
                <div className="flex flex-col gap-3 p-4 rounded-xl bg-zv-canvas/60 border border-zv-line">
                  <label className="text-[12px] font-semibold text-zv-primary">
                    Petdex Companion Gallery
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {PETDEX_COMPANIONS.map((pet) => {
                      const isSel = selectedPet === pet.id;
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          onClick={() => setSelectedPet(pet.id)}
                          className={`p-3 rounded-xl border flex items-center gap-3 transition-all cursor-pointer ${
                            isSel
                              ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                              : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent'
                          }`}
                        >
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-zv-on-brand text-lg font-bold"
                            style={{ backgroundColor: pet.color }}
                          >
                            <IconPaw size={16} />
                          </div>
                          <span className="text-[12px] font-medium text-zv-primary">
                            {pet.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PERSONA SPEC */}
          {activeTab === 'persona' && (
            <div className="flex flex-col gap-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px] font-semibold text-zv-primary">
                    Persona Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g. Sentinel Guard"
                    required
                    className="h-8 px-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px] font-semibold text-zv-primary">
                    Handle (@handle) *
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-2.5 text-zv-muted text-[12px] font-mono">@</span>
                    <input
                      type="text"
                      value={id}
                      onChange={(e) => setId(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                      placeholder="sentinel"
                      required
                      className="w-full h-8 pl-6 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary font-mono placeholder-zv-muted outline-none focus:border-zv-accent"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-semibold text-zv-primary">
                  Functional Role Title
                </label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Autonomous security scanner, permission boundary and risk auditor"
                  className="h-8 px-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-semibold text-zv-primary">
                  System Prompt & Mandate (DDD Governance Contract)
                </label>
                <textarea
                  value={mandate}
                  onChange={(e) => setMandate(e.target.value)}
                  placeholder="Specify operating invariants, guidelines, verification ratchets, and forbidden actions..."
                  rows={4}
                  className="p-3 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent leading-relaxed font-sans"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-semibold text-zv-primary">
                  Composition Mode
                </label>
                <select
                  value={composition}
                  onChange={(e) => setComposition(e.target.value as BotComposition)}
                  className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-accent cursor-pointer"
                >
                  <option value="specialist">Specialist (Core Implementation)</option>
                  <option value="verifier">Verifier (Security & QA Gatekeeper)</option>
                  <option value="swarm">Swarm Orchestrator (Multi-Agent Dispatch)</option>
                  <option value="researcher">Researcher (Codebase & Asset Mining)</option>
                  <option value="executor">Executor (High-Speed Code Generation)</option>
                  <option value="background">Background Daemon (Standing Observer)</option>
                </select>
              </div>
            </div>
          )}

          {/* TAB 3: RUNTIME & GOVERNANCE */}
          {activeTab === 'runtime' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px] font-semibold text-zv-primary">
                    Model Preference
                  </label>
                  <select
                    value={modelPreference}
                    onChange={(e) => setModelPreference(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-accent cursor-pointer"
                  >
                    <option value="DeepSeek-V4.1-Flash">DeepSeek-V4.1-Flash (Fast, Analytical)</option>
                    <option value="Claude-3.7-Sonnet">Claude-3.7-Sonnet (Architect, Deep Thinking)</option>
                    <option value="Gemini-2.0-Flash">Gemini-2.0-Flash (High-Volume, Multimodal)</option>
                    <option value="DeepSeek-R1-Distill">DeepSeek-R1-Distill (Strict Reasoning)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px] font-semibold text-zv-primary">
                    Isolation Mode
                  </label>
                  <select
                    value={isolationMode}
                    onChange={(e) => setIsolationMode(e.target.value as BotIsolationMode)}
                    className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-accent cursor-pointer"
                  >
                    <option value="direct">Direct (Active Workspace)</option>
                    <option value="temp-worktree">Isolated Git Worktree (Surgical Branch)</option>
                    <option value="docker">Docker Container Sandbox</option>
                    <option value="wsl">WSL Sandbox</option>
                    <option value="external-sandbox">External Isolated Cloud</option>
                  </select>
                </div>
              </div>

              {/* Allowed Tools Checklist */}
              <div className="flex flex-col gap-2">
                <label className="text-[11.5px] font-semibold text-zv-primary">
                  Capability & Tool Boundaries
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {AVAILABLE_TOOLS.map((tool) => {
                    const isChecked = selectedTools.includes(tool.id);
                    return (
                      <div
                        key={tool.id}
                        onClick={() => handleToolToggle(tool.id)}
                        className={`p-2.5 rounded-xl border flex items-start gap-2.5 transition-all cursor-pointer ${
                          isChecked
                            ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                            : 'bg-zv-sunken border-zv-line opacity-70 hover:opacity-100'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded mt-0.5 border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? 'bg-zv-accent-solid border-zv-accent-solid text-zv-accent-contrast'
                              : 'border-zv-line bg-zv-canvas'
                          }`}
                        >
                          {isChecked && <IconCheck size={11} stroke={3} />}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[12px] font-semibold text-zv-primary block">
                            {tool.label}
                          </span>
                          <span className="text-[10.5px] text-zv-secondary line-clamp-1">
                            {tool.desc}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SWARM PODS */}
          {activeTab === 'swarm' && (
            <div className="flex flex-col gap-3.5">
              <div className="p-3.5 rounded-xl bg-zv-canvas/60 border border-zv-line flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-zv-accent">
                  <IconUsers size={16} />
                  <span className="text-[12.5px] font-semibold">Multi-Agent Swarm Pods</span>
                </div>
                <p className="text-[11.5px] text-zv-secondary leading-relaxed">
                  Assign this persona to a collaborative Swarm Pod. Bots in the same pod share context, perform parallel task execution, and coordinate via the central message bus.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-semibold text-zv-primary">
                  Assigned Pod Group
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {['Core Mesh Pod', 'Security & Audit Pod', 'Delivery & QA Pod', 'Research & Scraping Pod'].map(
                    (grp) => {
                      const isSel = podGroup === grp;
                      return (
                        <button
                          key={grp}
                          type="button"
                          onClick={() => setPodGroup(grp)}
                          className={`p-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                            isSel
                              ? 'bg-zv-overlay border-zv-line-accent text-zv-primary shadow-xs font-semibold'
                              : 'bg-zv-sunken border-zv-line text-zv-secondary hover:text-zv-primary'
                          }`}
                        >
                          <span className="text-[12px]">{grp}</span>
                          {isSel && <IconCheck size={14} className="text-zv-accent" />}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          )}
        </form>

        {/* Modal Footer */}
        <footer className="px-5 py-3 border-t border-zv-line flex items-center justify-between bg-zv-canvas/60">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-xl bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[12px] font-medium transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!name.trim() || !id.trim()}
              className="h-8 px-5 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[12px] font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
            >
              <IconCheck size={14} stroke={2.5} />
              <span>{initialBot ? 'Update Persona' : 'Forge Persona'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
