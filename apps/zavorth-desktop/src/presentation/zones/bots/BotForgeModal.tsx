import React, { useState, useEffect } from 'react';
import {
  IconX,
  IconSparkles,
  IconDice,
  IconRefresh,
  IconCheck,
  IconTools,
  IconRobot,
  IconWand,
  IconPaw,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition, BotIsolationMode } from '@zavorth/ui';
import {
  BloubAvatar,
  OPENBOT_SWATCHES,
  type BloubShape,
  type BloubMood,
} from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';

export interface BotForgeModalProps {
  readonly initialBot?: BotSummary | undefined;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (bot: BotSummary) => void;
}

const SHAPES: readonly { id: BloubShape; label: string }[] = [
  { id: 'diamond', label: 'Diamond' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'squircle', label: 'Squircle' },
  { id: 'crystal', label: 'Crystal' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'circle', label: 'Circle' },
  { id: 'blob', label: 'Blob' },
  { id: 'pill', label: 'Pill' },
  { id: 'drop', label: 'Drop' },
] as const;

const EXPRESSIONS: readonly { id: BloubMood; label: string }[] = [
  { id: 'curious', label: 'Curious' },
  { id: 'happy', label: 'Happy' },
  { id: 'focused', label: 'Focused' },
  { id: 'wink', label: 'Wink' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'sleepy', label: 'Sleepy' },
] as const;

const AVAILABLE_TOOLS = [
  { id: 'read_file', label: 'File Read' },
  { id: 'edit_file', label: 'File Edit' },
  { id: 'run_command', label: 'Terminal CLI' },
  { id: 'security_audit', label: 'Security Boundary' },
  { id: 'search_web', label: 'Web Search' },
  { id: 'git_operations', label: 'Git Worktree' },
] as const;

const AVAILABLE_PODS = [
  'Launch',
  'Core Mesh Pod',
  'Security & Audit Pod',
  'Delivery & QA Pod',
  'Research Pod',
] as const;

interface PetdexCompanion {
  id: string;
  name: string;
  role: string;
  shape: BloubShape;
  color: string;
  mood: BloubMood;
  description: string;
}

const PETDEX_COMPANIONS: readonly PetdexCompanion[] = [
  {
    id: 'atlas-proto',
    name: 'Atlas Prime',
    role: 'Team lead & Orchestrator',
    shape: 'diamond',
    color: '#f97316',
    mood: 'curious',
    description: 'Autonomous leader coordinating subagents and verifying delivery boundaries.',
  },
  {
    id: 'pulse-proto',
    name: 'Pulse Echo',
    role: 'Signals & Web Sentinel',
    shape: 'cloud',
    color: '#8b5cf6',
    mood: 'happy',
    description: 'Scans social mentions, incoming events and webhook traffic.',
  },
  {
    id: 'forge-proto',
    name: 'Forge Builder',
    role: 'Full-stack Architect',
    shape: 'squircle',
    color: '#10b981',
    mood: 'focused',
    description: 'Writes zero-placeholder, strictly typed, verifiable code contracts.',
  },
  {
    id: 'scout-proto',
    name: 'Scout Vanguard',
    role: 'Deep Research Specialist',
    shape: 'crystal',
    color: '#0ea5e9',
    mood: 'glasses',
    description: 'Explores codebase topology, dependencies and architectural patterns.',
  },
  {
    id: 'sentinel-proto',
    name: 'Sentinel Guard',
    role: 'Security & AGENTS.md Auditor',
    shape: 'hexagon',
    color: '#f43f5e',
    mood: 'focused',
    description: 'Verifies safety invariants, isolated worktrees and permission boundaries.',
  },
  {
    id: 'cosmo-proto',
    name: 'Cosmo Droid',
    role: 'Autonomous Test Verifier',
    shape: 'blob',
    color: '#06b6d4',
    mood: 'wink',
    description: 'Executes automated vitest, typechecks and integration gates.',
  },
];

export const BotForgeModal: React.FC<BotForgeModalProps> = ({
  initialBot,
  isOpen,
  onClose,
  onSave,
}) => {
  const t = useTranslator();
  const [activeTab, setActiveTab] = useState<'persona' | 'generate' | 'petdex'>('persona');

  // Identity & Specs
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [mandate, setMandate] = useState('');
  const [composition, setComposition] = useState<BotComposition>('specialist');
  const [isolationMode, setIsolationMode] = useState<BotIsolationMode>('direct');
  const [modelPreference, setModelPreference] = useState('DeepSeek-V4.1-Flash');
  const [selectedTools, setSelectedTools] = useState<string[]>(['read_file', 'edit_file']);
  const [podGroup, setPodGroup] = useState<string>('Launch');

  // Living Avatar Appearance (OpenBot Standard)
  const [shape, setShape] = useState<BloubShape>('squircle');
  const [expression, setExpression] = useState<BloubMood>('curious');
  const [color, setColor] = useState<string>('#10b981');

  // Generate tab states
  const [genPrompt, setGenPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedDrafts, setGeneratedDrafts] = useState<PetdexCompanion[]>([]);

  // Initialize or reset form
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
      setPodGroup(initialBot.group || 'Launch');
      setShape((initialBot.shape as BloubShape | undefined) || 'squircle');
      setColor(initialBot.color || '#10b981');
    } else {
      setId('');
      setName('');
      setRole('');
      setMandate('');
      setComposition('specialist');
      setIsolationMode('direct');
      setModelPreference('DeepSeek-V4.1-Flash');
      setSelectedTools(['read_file', 'edit_file', 'run_command']);
      setPodGroup('Launch');
      setShape('diamond');
      setColor('#f97316');
      setExpression('curious');
    }
  }, [initialBot, isOpen]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!initialBot) {
      const slug = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      setId(slug);
    }
  };

  const handleShuffle = () => {
    const randomShape = SHAPES[Math.floor(Math.random() * SHAPES.length)]!.id;
    const randomMood = EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)]!.id;
    const randomColor = OPENBOT_SWATCHES[Math.floor(Math.random() * OPENBOT_SWATCHES.length)]!.hex;
    setShape(randomShape);
    setExpression(randomMood);
    setColor(randomColor);
  };

  const handleReset = () => {
    setShape('squircle');
    setExpression('curious');
    setColor('#10b981');
  };

  const toggleTool = (toolId: string) => {
    setSelectedTools((prev) =>
      prev.includes(toolId) ? prev.filter((t) => t !== toolId) : [...prev, toolId]
    );
  };

  const handleAdoptCompanion = (companion: PetdexCompanion) => {
    setName(companion.name);
    setRole(companion.role);
    setMandate(companion.description);
    setShape(companion.shape);
    setColor(companion.color);
    setExpression(companion.mood);
    const slug = companion.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    setId(slug);
    setActiveTab('persona');
  };

  const handleRunGenerate = () => {
    if (!genPrompt.trim()) return;
    setIsGenerating(true);
    setTimeout(() => {
      const p = genPrompt.toLowerCase();
      let chosenShape: BloubShape = 'cloud';
      let chosenColor = '#8b5cf6';
      let chosenMood: BloubMood = 'happy';

      if (p.includes('dragon') || p.includes('fire') || p.includes('red')) {
        chosenShape = 'crystal';
        chosenColor = '#f43f5e';
        chosenMood = 'focused';
      } else if (p.includes('owl') || p.includes('wise') || p.includes('sage')) {
        chosenShape = 'diamond';
        chosenColor = '#f59e0b';
        chosenMood = 'glasses';
      } else if (p.includes('cyber') || p.includes('tech') || p.includes('bot')) {
        chosenShape = 'squircle';
        chosenColor = '#06b6d4';
        chosenMood = 'wink';
      } else if (p.includes('fox') || p.includes('speed')) {
        chosenShape = 'drop';
        chosenColor = '#f97316';
        chosenMood = 'curious';
      }

      setGeneratedDrafts([
        {
          id: `draft-1-${Date.now()}`,
          name: genPrompt.slice(0, 24).trim(),
          role: 'Autonomous Generated Specialist',
          shape: chosenShape,
          color: chosenColor,
          mood: chosenMood,
          description: `Generated persona adhering to: "${genPrompt}"`,
        },
        {
          id: `draft-2-${Date.now()}`,
          name: `${genPrompt.slice(0, 18).trim()} Variant`,
          role: 'Cooperative Swarm Peer',
          shape: 'blob',
          color: '#10b981',
          mood: 'curious',
          description: `Variation with adaptive reasoning and agile tool dispatch.`,
        },
      ]);
      setIsGenerating(false);
    }, 450);
  };

  const handleSave = () => {
    const resolvedId = id.trim() || `bot-${Date.now().toString(36)}`;
    const resolvedName = name.trim() || 'Custom Bot';
    const resolvedRole = role.trim() || 'Autonomous Assistant';

    const savedBot: BotSummary = {
      id: resolvedId,
      name: resolvedName,
      role: resolvedRole,
      mandate: mandate.trim() || resolvedRole,
      composition,
      isolationMode,
      modelPreference,
      allowedTools: selectedTools,
      group: podGroup,
      shape,
      color,
      avatar: 'sparkles',
      presence: 'idle',
    };

    onSave(savedBot);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bot-forge-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-zv-surface border border-zv-line rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-raised/40">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zv-accent/15 border border-zv-accent/30 flex items-center justify-center text-zv-accent">
              <IconSparkles size={18} />
            </div>
            <div>
              <h2 id="bot-forge-modal-title" className="text-sm font-semibold text-zv-primary">
                {initialBot ? t('bots.card.editPersona') : t('bots.studio.forgeBot')}
              </h2>
              <p className="text-[11px] text-zv-muted">
                {t('bots.forge.title')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 pb-0 border-b border-zv-line flex items-center gap-2 shrink-0 bg-zv-canvas">
          <button
            type="button"
            onClick={() => setActiveTab('persona')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'persona'
                ? 'border-zv-accent text-zv-primary'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconRobot size={14} />
            <span>Avatar & Persona</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('generate')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'generate'
                ? 'border-zv-accent text-zv-primary'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconWand size={14} />
            <span>Gerar / Prompt</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('petdex')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'petdex'
                ? 'border-zv-accent text-zv-primary'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconPaw size={14} />
            <span>Pet Gallery</span>
          </button>
        </div>

        {/* Body Container */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'persona' && (
            <>
              {/* Authentic OpenBot Hero Living Avatar Stage */}
              <div className="relative py-7 min-h-[195px] overflow-hidden rounded-xl bg-gradient-to-b from-zv-canvas to-zv-raised/80 border border-zv-line flex flex-col items-center justify-center">
                {/* Ambient Floor Glow */}
                <div
                  className="absolute w-44 h-44 rounded-full blur-2xl opacity-25 transition-colors duration-500 pointer-events-none"
                  style={{ backgroundColor: color }}
                />

                {/* Procedural Living Avatar */}
                <div className="relative z-10 flex flex-col items-center">
                  <BloubAvatar
                    size={96}
                    shape={shape}
                    color={color}
                    mood={expression}
                    name={name || 'Agent'}
                  />

                  {/* Soft Organic Floor Shadow */}
                  <div
                    className="w-16 h-2 rounded-full blur-[2px] opacity-40 transition-all duration-300 pointer-events-none mt-2"
                    style={{
                      background: `radial-gradient(ellipse at center, #000000 0%, transparent 75%)`,
                    }}
                  />
                </div>

                {/* Shuffle / Randomize Controls */}
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-20">
                  <button
                    type="button"
                    onClick={handleShuffle}
                    className="p-1.5 rounded-md bg-zv-raised/90 border border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover shadow-xs transition-colors flex items-center gap-1 text-[11px]"
                    title={t('bots.forge.randomizeAppearance')}
                  >
                    <IconDice size={13} />
                    <span>{t('action.randomize')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="p-1.5 rounded-md bg-zv-raised/90 border border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover shadow-xs transition-colors"
                    title={t('action.reset')}
                  >
                    <IconRefresh size={13} />
                  </button>
                </div>
              </div>

              {/* 1. Silhouette & Shape */}
              <div>
                <label className="text-[11px] font-semibold text-zv-muted tracking-wider uppercase mb-2 block">
                  {t('bots.forge.silhouette')}
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {SHAPES.map((s) => {
                    const isSelected = shape === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setShape(s.id)}
                        className={`py-2 px-2.5 rounded-lg border flex flex-col items-center gap-1.5 transition-all text-xs ${
                          isSelected
                            ? 'border-zv-accent bg-zv-accent/10 text-zv-primary font-medium ring-1 ring-zv-accent/30'
                            : 'border-zv-line bg-zv-raised/40 text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        <BloubAvatar size={24} shape={s.id} color={color} mood="curious" />
                        <span className="text-[10.5px] truncate max-w-full">{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Eyes & Expression */}
              <div>
                <label className="text-[11px] font-semibold text-zv-muted tracking-wider uppercase mb-2 block">
                  {t('bots.forge.eyes')}
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {EXPRESSIONS.map((e) => {
                    const isSelected = expression === e.id;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setExpression(e.id)}
                        className={`py-1.5 px-2 rounded-lg border text-center transition-all text-[11px] ${
                          isSelected
                            ? 'border-zv-accent bg-zv-accent/10 text-zv-primary font-medium ring-1 ring-zv-accent/30'
                            : 'border-zv-line bg-zv-raised/40 text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        {e.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Color Swatches Palette */}
              <div>
                <label className="text-[11px] font-semibold text-zv-muted tracking-wider uppercase mb-2 block">
                  {t('bots.forge.swatch')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {OPENBOT_SWATCHES.map((swatch) => {
                    const isSelected = color.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => setColor(swatch.hex)}
                        title={swatch.label}
                        className={`w-6 h-6 rounded-full transition-transform flex items-center justify-center ${
                          isSelected
                            ? 'scale-125 ring-2 ring-zv-primary ring-offset-2 ring-offset-zv-surface'
                            : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {isSelected && <IconCheck size={12} className="text-white drop-shadow-xs" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Identity & Form Fields */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zv-line">
                <div>
                  <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                    {t('bots.forge.name')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder={t('bots.forge.namePlaceholder')}
                    className="w-full px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas text-zv-primary text-xs focus:outline-hidden focus:border-zv-accent transition-colors"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                    {t('bots.forge.handle')}
                  </label>
                  <input
                    type="text"
                    value={id ? `@${id}` : ''}
                    readOnly
                    className="w-full px-3 py-1.5 rounded-lg border border-zv-line bg-zv-raised/50 text-zv-muted text-xs cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                    {t('bots.forge.titleRole')}
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder={t('bots.forge.titleRolePlaceholder')}
                    className="w-full px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas text-zv-primary text-xs focus:outline-hidden focus:border-zv-accent transition-colors"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                    {t('bots.forge.pod')}
                  </label>
                  <select
                    value={podGroup}
                    onChange={(e) => setPodGroup(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas text-zv-primary text-xs focus:outline-hidden focus:border-zv-accent transition-colors"
                  >
                    {AVAILABLE_PODS.map((pod) => (
                      <option key={pod} value={pod}>
                        {pod}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                  {t('bots.forge.instructions')}
                </label>
                <textarea
                  value={mandate}
                  onChange={(e) => setMandate(e.target.value)}
                  placeholder={t('bots.forge.instructionsPlaceholder')}
                  rows={3}
                  className="w-full px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas text-zv-primary text-xs focus:outline-hidden focus:border-zv-accent transition-colors resize-none"
                />
              </div>

              {/* 5. Tool Permissions */}
              <div>
                <label className="text-[11px] font-semibold text-zv-muted tracking-wider uppercase mb-2 flex items-center gap-1.5">
                  <IconTools size={13} />
                  <span>{t('bots.forge.toolPermissions')}</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {AVAILABLE_TOOLS.map((tool) => {
                    const isSelected = selectedTools.includes(tool.id);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => toggleTool(tool.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors border ${
                          isSelected
                            ? 'bg-zv-accent/15 border-zv-accent/40 text-zv-accent'
                            : 'bg-zv-raised/40 border-zv-line text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {tool.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {activeTab === 'generate' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-zv-line bg-zv-raised/30 space-y-3">
                <label className="text-xs font-semibold text-zv-primary block">
                  {t('bots.forge.generateLabel')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={genPrompt}
                    onChange={(e) => setGenPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRunGenerate();
                    }}
                    placeholder={t('bots.forge.generatePlaceholder')}
                    className="flex-1 px-3 py-2 rounded-lg border border-zv-line bg-zv-canvas text-zv-primary text-xs focus:outline-hidden focus:border-zv-accent transition-colors"
                  />
                  <button
                    type="button"
                    onClick={handleRunGenerate}
                    disabled={isGenerating || !genPrompt.trim()}
                    className="px-4 py-2 rounded-lg bg-zv-accent text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center gap-1.5"
                  >
                    <IconWand size={14} />
                    <span>
                      {isGenerating ? t('bots.forge.generating') : t('bots.forge.generate')}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="text-[10px] text-zv-muted mr-1 self-center">
                    {t('bots.forge.suggestions')}
                  </span>
                  {[
                    t('bots.forge.suggestionNeonFox'),
                    t('bots.forge.suggestionQuantumOwl'),
                    t('bots.forge.suggestionMicroDragon'),
                    t('bots.forge.suggestionRetroDroid'),
                  ].map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => {
                        setGenPrompt(sug);
                      }}
                      className="text-[10.5px] px-2 py-0.5 rounded-full border border-zv-line bg-zv-canvas text-zv-muted hover:text-zv-primary transition-colors"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              {generatedDrafts.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-zv-muted uppercase tracking-wider">
                    {t('bots.forge.generatedVariants')}
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    {generatedDrafts.map((draft) => (
                      <div
                        key={draft.id}
                        className="p-3 rounded-xl border border-zv-line bg-zv-canvas flex items-start gap-3 hover:border-zv-accent/40 transition-colors"
                      >
                        <BloubAvatar
                          size={48}
                          shape={draft.shape}
                          color={draft.color}
                          mood={draft.mood}
                          name={draft.name}
                        />
                        <div className="flex-1 min-w-0">
                          <h5 className="text-xs font-medium text-zv-primary truncate">
                            {draft.name}
                          </h5>
                          <p className="text-[10.5px] text-zv-muted line-clamp-2 mt-0.5">
                            {draft.description}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleAdoptCompanion(draft)}
                            className="mt-2 text-[10.5px] px-2 py-1 rounded-md bg-zv-accent/15 text-zv-accent font-medium hover:bg-zv-accent/25 transition-colors"
                          >
                            {t('bots.forge.adoptPersona')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'petdex' && (
            <div className="space-y-3">
              <p className="text-xs text-zv-muted">
                {t('bots.forge.petdexChoice')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {PETDEX_COMPANIONS.map((companion) => (
                  <div
                    key={companion.id}
                    className="p-3.5 rounded-xl border border-zv-line bg-zv-canvas hover:border-zv-accent/50 transition-all flex items-start gap-3 cursor-pointer group"
                    onClick={() => handleAdoptCompanion(companion)}
                  >
                    <BloubAvatar
                      size={44}
                      shape={companion.shape}
                      color={companion.color}
                      mood={companion.mood}
                      name={companion.name}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zv-primary group-hover:text-zv-accent transition-colors">
                          {companion.name}
                        </span>
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-zv-raised text-zv-muted border border-zv-line">
                          {companion.shape}
                        </span>
                      </div>
                      <p className="text-[11px] text-zv-muted truncate mt-0.5">
                        {companion.role}
                      </p>
                      <p className="text-[10px] text-zv-muted/80 line-clamp-2 mt-1">
                        {companion.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-zv-line flex items-center justify-between shrink-0 bg-zv-raised/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover text-xs transition-colors"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg bg-zv-accent text-white text-xs font-medium hover:opacity-90 transition-opacity flex items-center gap-1.5 shadow-sm"
          >
            <IconCheck size={14} />
            <span>{t('bots.studio.forgeBot')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
