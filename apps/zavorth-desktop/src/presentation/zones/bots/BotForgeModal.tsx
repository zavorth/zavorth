import React, { useState } from 'react';
import {
  IconX,
  IconSparkles,
  IconRobot,
  IconCheck,
  IconShield,
  IconTools,
  IconTerminal2,
  IconCpu,
  IconFlame,
  IconPalette,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition, BotIsolationMode } from '@zavorth/ui';
import { BotIconGenerator } from './BotIconGenerator';

export interface BotForgeModalProps {
  readonly initialBot?: BotSummary | undefined;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (bot: BotSummary) => void;
}

const AVAILABLE_TOOLS = [
  'read_file',
  'write_file',
  'edit_file',
  'run_command',
  'grep_search',
  'git_diff',
  'playwright_browser',
  'inspect_security',
  'database_query',
  'docker_exec',
] as const;

export const BotForgeModal: React.FC<BotForgeModalProps> = ({
  initialBot,
  isOpen,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<'intent' | 'manual' | 'icon'>('intent');

  // Form Fields
  const [id, setId] = useState(initialBot?.id ?? '');
  const [name, setName] = useState(initialBot?.name ?? '');
  const [role, setRole] = useState(initialBot?.role ?? '');
  const [mandate, setMandate] = useState(initialBot?.mandate ?? '');
  const [composition, setComposition] = useState<BotComposition>(
    initialBot?.composition ?? 'specialist'
  );
  const [isolationMode, setIsolationMode] = useState<BotIsolationMode>(
    initialBot?.isolationMode ?? 'direct'
  );
  const [modelPreference, setModelPreference] = useState(
    initialBot?.modelPreference ?? 'DeepSeek-V4.1-Flash'
  );
  const [selectedTools, setSelectedTools] = useState<string[]>(
    initialBot?.allowedTools ? [...initialBot.allowedTools] : ['read_file', 'edit_file']
  );
  const [avatarUri, setAvatarUri] = useState<string>(
    initialBot?.avatar ?? 'robot'
  );

  // Intent Synthesizer State
  const [intentPrompt, setIntentPrompt] = useState('');
  const [isSynthesizing, setIsSynthesizing] = useState(false);

  if (!isOpen) return null;

  const handleSynthesizeIntent = () => {
    if (!intentPrompt.trim()) return;
    setIsSynthesizing(true);

    setTimeout(() => {
      const p = intentPrompt.toLowerCase();
      let genId = 'custom-agent';
      let genName = 'Specialist Agent';
      let genRole = intentPrompt;
      let genComposition: BotComposition = 'specialist';
      let genTools = ['read_file', 'edit_file'];

      if (p.includes('security') || p.includes('audit') || p.includes('vuln')) {
        genId = 'sentinel-auditor';
        genName = 'Boundary Sentinel';
        genRole = 'Autonomous security scanner, permission boundary and risk auditor';
        genComposition = 'verifier';
        genTools = ['read_file', 'inspect_security', 'grep_search'];
      } else if (p.includes('test') || p.includes('qa') || p.includes('regression')) {
        genId = 'qa-sentry';
        genName = 'Quality & Test Sentry';
        genRole = 'Unit & integration test generator, test runner and regression guard';
        genComposition = 'verifier';
        genTools = ['read_file', 'edit_file', 'run_command'];
      } else if (p.includes('swarm') || p.includes('orchestrat') || p.includes('lead')) {
        genId = 'swarm-lead';
        genName = 'Cognitive Swarm Orchestrator';
        genRole = 'Unified multi-agent dispatch, turn synthesis, and arbitration';
        genComposition = 'swarm';
        genTools = ['read_file', 'run_command', 'git_diff'];
      }

      setId(genId);
      setName(genName);
      setRole(genRole);
      setMandate(`Governed execution under DDD contracts: ${intentPrompt}`);
      setComposition(genComposition);
      setSelectedTools(genTools);
      setIsSynthesizing(false);
      setActiveTab('manual');
    }, 400);
  };

  const handleToolToggle = (tool: string) => {
    setSelectedTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !name.trim()) return;

    const bot: BotSummary = {
      id: id.trim().toLowerCase().replace(/\s+/g, '-'),
      name: name.trim(),
      role: role.trim() || 'Governed Agent Persona',
      mandate: mandate.trim() || role.trim(),
      avatar: (avatarUri as any) || 'robot',
      composition,
      isolationMode,
      presence: 'idle',
      modelPreference,
      allowedTools: selectedTools,
    };

    onSave(bot);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-xl rounded-2xl bg-zv-raised border border-zv-line shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-zv-primary">
        {/* Modal Header */}
        <div className="p-4 border-b border-zv-line flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent">
              <IconRobot size={18} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zv-primary">
                {initialBot ? `Edit Persona: ${initialBot.name}` : 'Sovereign Bot Forge'}
              </h3>
              <p className="text-[11px] text-zv-muted">
                Synthesize, configure and govern autonomous agent personas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-4 pt-2.5 flex items-center gap-1 border-b border-zv-line bg-zv-canvas/50">
          <button
            type="button"
            onClick={() => setActiveTab('intent')}
            className={`px-3 py-1.5 text-[11.5px] font-medium rounded-t-lg border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'intent'
                ? 'border-zv-violet text-zv-primary bg-zv-overlay'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconSparkles size={13} className="text-zv-violet" />
            <span>AI Intent Synthesis</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`px-3 py-1.5 text-[11.5px] font-medium rounded-t-lg border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'manual'
                ? 'border-zv-violet text-zv-primary bg-zv-overlay'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconTools size={13} className="text-zv-muted" />
            <span>Persona Spec</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('icon')}
            className={`px-3 py-1.5 text-[11.5px] font-medium rounded-t-lg border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'icon'
                ? 'border-zv-violet text-zv-primary bg-zv-overlay'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconPalette size={13} className="text-zv-accent" />
            <span>Pet & Icon Generator</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5 scrollbar-thin">
          {activeTab === 'intent' && (
            <div className="flex flex-col gap-3">
              <div className="p-3 rounded-xl bg-zv-sunken border border-zv-line text-[11.5px] text-zv-secondary leading-relaxed">
                Describe the role, domain responsibility or tools your agent needs in natural
                language. The Zavorth Domain Governor will derive the architecture, permissions, and
                anti-loop boundaries.
              </div>

              <textarea
                value={intentPrompt}
                onChange={(e) => setIntentPrompt(e.target.value)}
                placeholder="e.g. Create a QA Verifier agent that writes Vitest suites, checks boundary regressions, and executes automated code reviews before git commits..."
                className="w-full h-28 p-3 rounded-xl bg-zv-sunken border border-zv-line text-[12.5px] text-zv-primary placeholder-zv-muted focus:border-zv-violet outline-none resize-none leading-relaxed"
              />

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={!intentPrompt.trim() || isSynthesizing}
                  onClick={handleSynthesizeIntent}
                  className="h-8 px-4 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[12px] font-semibold transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  <IconSparkles size={14} className={isSynthesizing ? 'animate-spin' : ''} />
                  <span>{isSynthesizing ? 'Synthesizing Spec...' : 'Synthesize Persona'}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'manual' && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">Handle (@id)</label>
                  <input
                    type="text"
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    placeholder="e.g. sentinel-guard"
                    required
                    className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-violet"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">Display Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sentinel Guard"
                    required
                    className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-violet"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">Role Description</label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Autonomous security scanner and risk auditor"
                  required
                  className="h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-violet"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-zv-secondary">Mandate / System Directive</label>
                <textarea
                  value={mandate}
                  onChange={(e) => setMandate(e.target.value)}
                  placeholder="Mandate directives executed on turn initialization..."
                  className="w-full h-20 p-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary outline-none focus:border-zv-violet resize-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">Composition</label>
                  <select
                    value={composition}
                    onChange={(e) => setComposition(e.target.value as BotComposition)}
                    className="h-8 px-2 rounded-lg bg-zv-sunken border border-zv-line text-[11.5px] text-zv-primary outline-none"
                  >
                    <option value="specialist">Specialist</option>
                    <option value="verifier">Verifier</option>
                    <option value="swarm">Swarm Leader</option>
                    <option value="researcher">Researcher</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">Isolation Mode</label>
                  <select
                    value={isolationMode}
                    onChange={(e) => setIsolationMode(e.target.value as BotIsolationMode)}
                    className="h-8 px-2 rounded-lg bg-zv-sunken border border-zv-line text-[11.5px] text-zv-primary outline-none"
                  >
                    <option value="direct">Direct (Workspace)</option>
                    <option value="temp-worktree">Temporary Worktree</option>
                    <option value="docker">Docker Container</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-zv-secondary">Default Model</label>
                  <select
                    value={modelPreference}
                    onChange={(e) => setModelPreference(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-zv-sunken border border-zv-line text-[11.5px] text-zv-primary outline-none"
                  >
                    <option value="DeepSeek-V4.1-Flash">DeepSeek-V4.1-Flash</option>
                    <option value="Claude-3.7-Sonnet">Claude-3.7-Sonnet</option>
                    <option value="Gemini-2.5-Pro">Gemini-2.5-Pro</option>
                  </select>
                </div>
              </div>

              {/* Tool Toggles */}
              <div className="flex flex-col gap-1.5 pt-1">
                <label className="text-[11px] font-medium text-zv-secondary">Allowed Capability Tools</label>
                <div className="grid grid-cols-2 gap-1.5 p-2 rounded-xl bg-zv-sunken border border-zv-line max-h-32 overflow-y-auto">
                  {AVAILABLE_TOOLS.map((tool) => {
                    const isChecked = selectedTools.includes(tool);
                    return (
                      <label
                        key={tool}
                        className="flex items-center gap-2 text-[11px] text-zv-primary cursor-pointer hover:bg-zv-hover p-1 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToolToggle(tool)}
                          className="accent-zv-violet"
                        />
                        <span className="font-mono text-[10.5px]">{tool}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </form>
          )}

          {activeTab === 'icon' && (
            <BotIconGenerator
              initialPrompt={name || role || 'Autonomous Sentry'}
              onSelectIcon={(svgUri) => {
                setAvatarUri(svgUri);
                setActiveTab('manual');
              }}
              onCancel={() => setActiveTab('manual')}
            />
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-zv-line flex items-center justify-between bg-zv-canvas/40">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg text-[12px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!id.trim() || !name.trim()}
            className="h-8 px-4 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[12px] font-semibold transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <IconCheck size={14} stroke={2.5} />
            <span>{initialBot ? 'Save Changes' : 'Forge Persona'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
