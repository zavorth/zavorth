import React, { useState, useEffect } from 'react';
import {
  IconX,
  IconSparkles,
  IconDice,
  IconRefresh,
  IconCheck,
  IconTools,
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

export const BotForgeModal: React.FC<BotForgeModalProps> = ({
  initialBot,
  isOpen,
  onClose,
  onSave,
}) => {
  const t = useTranslator();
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
      setShape((initialBot.shape as BloubShape) || 'squircle');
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
      presence: initialBot?.presence || 'active',
      look: 'face',
      shape,
      color,
      avatar: 'bot',
    };

    onSave(savedBot);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none animate-in fade-in duration-150"
      data-testid="bot-forge-modal"
    >
      <div className="relative w-full max-w-2xl bg-zv-canvas border border-zv-line rounded-2xl shadow-zv-xl flex flex-col max-h-[92vh] overflow-hidden text-zv-primary">
        {/* Modal Header */}
        <div className="h-14 shrink-0 px-6 border-b border-zv-line bg-zv-raised/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-zv-violet-soft border border-zv-line-violet flex items-center justify-center text-zv-violet shadow-xs">
              <IconSparkles size={17} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zv-primary">
                {initialBot ? 'Edit Bot Persona' : t('sidebar.botForgePersona')}
              </h2>
              <p className="text-[11px] text-zv-muted">
                OpenBot-inspired procedural avatar &amp; autonomous capability specification
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={t('action.close')}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6 scrollbar-thin">
          {/* Top Hero: Living Bloub Avatar with Ambient Glow & Quick Actions */}
          <div className="relative flex flex-col items-center justify-center py-7 px-4 rounded-2xl bg-zv-sunken/40 border border-zv-line min-h-[195px] overflow-hidden">
            {/* Dynamic ambient color glow */}
            <div
              className="absolute inset-0 pointer-events-none transition-all duration-500 opacity-35"
              style={{
                background: `radial-gradient(circle at 50% 45%, ${color} 0%, transparent 65%)`,
              }}
            />

            {/* Living Avatar */}
            <div className="relative z-10 flex flex-col items-center gap-2">
              <BloubAvatar
                size={96}
                name={name || 'Agent'}
                shape={shape}
                color={color}
                mood={expression}
                isWorking={false}
              />

              {/* Contact shadow oval */}
              <div
                className="w-20 h-2 rounded-full opacity-25 mt-0.5"
                style={{
                  background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.6) 0%, transparent 70%)',
                }}
              />

              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={handleShuffle}
                  className="h-7 px-3 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  title={t('bots.forge.randomizeAppearance')}
                >
                  <IconDice size={13} />
                  <span>{t('action.randomize')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="h-7 px-3 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  title={t('bots.forge.resetToDefault')}
                >
                  <IconRefresh size={13} />
                  <span>{t('action.reset')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Section: Silhouette / Shape */}
          <div className="flex flex-col gap-2">
            <label className="text-[11.5px] font-semibold text-zv-secondary uppercase tracking-wider">
              Silhouette &amp; Shape
            </label>
            <div className="grid grid-cols-6 gap-2">
              {SHAPES.map((s) => {
                const isActive = shape === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setShape(s.id)}
                    className={`h-16 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-zv-overlay border-zv-line-accent shadow-xs ring-1 ring-zv-line-accent'
                        : 'bg-zv-raised/60 border-zv-line hover:border-zv-line-secondary hover:bg-zv-hover'
                    }`}
                  >
                    <BloubAvatar
                      size={28}
                      shape={s.id}
                      color={isActive ? color : '#64748b'}
                      mood={expression}
                    />
                    <span className="text-[10px] font-medium text-zv-primary">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section: Eyes & Expression */}
          <div className="flex flex-col gap-2">
            <label className="text-[11.5px] font-semibold text-zv-secondary uppercase tracking-wider">
              Eyes &amp; Expression
            </label>
            <div className="grid grid-cols-6 gap-2">
              {EXPRESSIONS.map((expr) => {
                const isActive = expression === expr.id;
                return (
                  <button
                    key={expr.id}
                    type="button"
                    onClick={() => setExpression(expr.id)}
                    className={`h-10 rounded-xl border flex items-center justify-center gap-1.5 px-2 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-zv-overlay border-zv-line-accent shadow-xs text-zv-primary font-semibold'
                        : 'bg-zv-raised/60 border-zv-line hover:bg-zv-hover text-zv-secondary'
                    }`}
                  >
                    <span className="text-[11.5px]">{expr.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section: Color Palette (17 OpenBot Swatches) */}
          <div className="flex flex-col gap-2">
            <label className="text-[11.5px] font-semibold text-zv-secondary uppercase tracking-wider">
              {t('bots.forge.swatch')}</label>
            <div className="flex items-center flex-wrap gap-2.5 p-3 rounded-xl bg-zv-sunken/40 border border-zv-line">
              {OPENBOT_SWATCHES.map((swatch) => {
                const isSelected = color.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setColor(swatch.hex)}
                    style={{ backgroundColor: swatch.hex }}
                    className={`relative w-7 h-7 rounded-full shadow-xs transition-transform hover:scale-110 cursor-pointer flex items-center justify-center ${
                      isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-zv-canvas scale-105' : ''
                    }`}
                    title={swatch.label}
                  >
                    {isSelected && <IconCheck size={13} className="text-white drop-shadow-sm" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section: Identity Specifications */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-semibold text-zv-secondary">{t('bots.forge.name')}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={t('bots.forge.namePlaceholder')}
                className="h-8 px-3 rounded-lg bg-zv-sunken border border-zv-line text-[12.5px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-semibold text-zv-secondary">{t('bots.forge.handle')}</label>
              <div className="relative flex items-center">
                <span className="absolute left-2.5 text-zv-muted text-[12px] font-mono">@</span>
                <input
                  type="text"
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  placeholder={t('bots.forge.handlePlaceholder')}
                  className="w-full h-8 pl-6 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-[12.5px] font-mono text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Section: Role and Team Pod */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-semibold text-zv-secondary">Title &amp; Role</label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder={t('bots.forge.titleRolePlaceholder')}
                className="h-8 px-3 rounded-lg bg-zv-sunken border border-zv-line text-[12.5px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-semibold text-zv-secondary">{t('bots.forge.pod')}</label>
              <select
                value={podGroup}
                onChange={(e) => setPodGroup(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-accent transition-colors cursor-pointer"
              >
                {AVAILABLE_PODS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section: System Prompt Mandate */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-semibold text-zv-secondary">
              System Instructions &amp; Mandate
            </label>
            <textarea
              rows={3}
              value={mandate}
              onChange={(e) => setMandate(e.target.value)}
              placeholder={t('bots.forge.instructionsPlaceholder')}
              className="p-3 rounded-lg bg-zv-sunken border border-zv-line text-[12.5px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors resize-none"
            />
          </div>

          {/* Section: Tool Capabilities */}
          <div className="flex flex-col gap-2">
            <label className="text-[11.5px] font-semibold text-zv-secondary uppercase tracking-wider">
              {t('bots.forge.toolPermissions')}</label>
            <div className="flex items-center flex-wrap gap-2">
              {AVAILABLE_TOOLS.map((tool) => {
                const isSelected = selectedTools.includes(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => toggleTool(tool.id)}
                    className={`h-7 px-3 rounded-lg text-[11.5px] font-medium border flex items-center gap-1.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-zv-violet-soft border-zv-line-violet text-zv-violet font-semibold'
                        : 'bg-zv-sunken border-zv-line text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                    }`}
                  >
                    <IconTools size={12} />
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="h-14 shrink-0 px-6 border-t border-zv-line bg-zv-raised/50 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-xl border border-zv-line hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-[12px] font-medium transition-colors cursor-pointer"
          >
            {t('action.cancel')}</button>

          <button
            type="button"
            onClick={handleSave}
            disabled={!name.trim()}
            className="h-8 px-5 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[12px] font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
          >
            <IconCheck size={14} stroke={2.5} />
            <span>{initialBot ? 'Update Persona' : 'Forge Persona'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
