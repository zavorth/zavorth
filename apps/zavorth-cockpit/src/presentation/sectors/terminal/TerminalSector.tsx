import React, { useState, useRef, useEffect } from 'react';
import { useSessionStore } from '@application/state/useSessionStore';
import { ZavorthMascot, MascotMood } from '../../mascot/ZavorthMascot';
import { TactileButton } from '../../atoms/TactileButton';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconSend,
  IconPlayerStop,
  IconSparkles,
  IconShield,
  IconBolt,
  IconPaperclip,
  IconTerminal2,
  IconChevronDown,
  IconChevronRight,
} from '@tabler/icons-react';

export interface TerminalSectorProps {
  readonly sessionStore: ReturnType<typeof useSessionStore>;
  readonly onMascotMoodChange?: (mood: MascotMood) => void;
}

export const TerminalSector: React.FC<TerminalSectorProps> = ({
  sessionStore,
  onMascotMoodChange,
}) => {
  const { session, submitPrompt, setMode, setEffort, setProfile, isStreaming } = sessionStore;
  const [inputPrompt, setInputPrompt] = useState('');
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.turns]);

  useEffect(() => {
    if (isStreaming) {
      onMascotMoodChange?.('thinking');
    } else {
      onMascotMoodChange?.('idle');
    }
  }, [isStreaming, onMascotMoodChange]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputPrompt.trim() || isStreaming) return;
    const promptToSend = inputPrompt;
    setInputPrompt('');
    await submitPrompt(promptToSend);
  };

  const toggleThoughts = (turnId: string) => {
    setExpandedThoughts((prev) => ({ ...prev, [turnId]: !prev[turnId] }));
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Control Strip */}
      <div className="h-11 border-b border-white/[0.06] bg-black/20 px-4 flex items-center justify-between shrink-0 text-xs">
        {/* Left: Mode + Effort */}
        <div className="flex items-center gap-2">
          {/* Mode Segment */}
          <div className="flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            {(['chat', 'fast', 'safe'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-all cursor-pointer ${
                  session.mode === m
                    ? 'bg-white/10 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m === 'safe' && <IconShield size={12} className="inline mr-1 text-emerald-400" />}
                {m === 'fast' && <IconBolt size={12} className="inline mr-1 text-amber-400" />}
                {m}
              </button>
            ))}
          </div>

          {/* Effort Segment */}
          <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            {(['low', 'normal', 'deep', 'ultra'] as const).map((eff) => (
              <button
                key={eff}
                type="button"
                onClick={() => setEffort(eff)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider transition-all cursor-pointer ${
                  session.effort === eff
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {eff}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Profile */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProfile(session.profile === 'personal' ? 'work' : 'personal')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] text-slate-300 transition-all cursor-pointer"
          >
            <span className="text-slate-500">Profile:</span>
            <span className="font-semibold capitalize text-emerald-400">{session.profile}</span>
          </button>
        </div>
      </div>

      {/* Neural Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {session.turns.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 select-none">
            <ZavorthMascot mood="idle" size={80} className="mb-4" />
            <h2 className="text-lg font-semibold text-white tracking-tight">Zavorth Autonomous Cockpit</h2>
            <p className="text-xs text-slate-400 max-w-sm mt-1 mb-6">
              Ready to execute governed missions, inspect workspaces, and coordinate workflows with safety guarantees.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2 max-w-md">
              {[
                'Review workspace safety & pending diffs',
                'Analyze memory scopes and knowledge anchors',
                'Organize autonomous operations plan',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setInputPrompt(suggestion);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-300 hover:text-white transition-all cursor-pointer text-left"
                >
                  <IconSparkles size={12} className="inline mr-1.5 text-emerald-400" />
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          session.turns.map((turn) => {
            const isUser = turn.origin === 'user';
            const isThoughtsOpen = expandedThoughts[turn.turnId] ?? true;

            return (
              <div
                key={turn.turnId}
                className={`flex gap-3 text-xs leading-relaxed ${
                  isUser ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isUser && (
                  <div className="shrink-0 mt-0.5">
                    <ZavorthMascot mood={isStreaming ? 'thinking' : 'idle'} size={28} />
                  </div>
                )}

                <div
                  className={`max-w-2xl rounded-2xl p-4 ${
                    isUser
                      ? 'bg-emerald-500/10 border border-emerald-500/25 text-slate-100'
                      : 'glass-panel text-slate-200'
                  }`}
                >
                  {/* Thoughts Collapsible */}
                  {!isUser && turn.thoughts.steps.length > 0 && (
                    <div className="mb-3 border-b border-white/[0.06] pb-2.5">
                      <button
                        type="button"
                        onClick={() => toggleThoughts(turn.turnId)}
                        className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 font-mono transition-colors cursor-pointer"
                      >
                        {isThoughtsOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                        <span className="font-semibold text-emerald-400">Thought Process</span>
                        <span className="text-slate-600">({turn.thoughts.steps.length} steps)</span>
                      </button>

                      {isThoughtsOpen && (
                        <div className="mt-2 space-y-1 pl-4 border-l border-white/[0.08] text-[11px] text-slate-400 font-mono">
                          {turn.thoughts.steps.map((step) => (
                            <div key={step.stepIndex} className="py-0.5">
                              {step.content}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Turn Content */}
                  <div className="whitespace-pre-wrap font-sans text-sm selection:bg-emerald-500/30">
                    {turn.content || (isStreaming ? 'Synthesizing neural reply...' : '')}
                  </div>

                  {/* Actions / Tool Invocations */}
                  {turn.actions.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-white/[0.06] space-y-2">
                      <div className="text-[10px] uppercase font-mono font-bold text-slate-400 tracking-wider">
                        Dispatched Operations
                      </div>
                      {turn.actions.map((act) => (
                        <div
                          key={act.actionId}
                          className="flex items-center justify-between p-2 rounded-lg bg-black/30 border border-white/[0.06] font-mono text-[11px]"
                        >
                          <div className="flex items-center gap-2">
                            <IconTerminal2 size={14} className="text-emerald-400" />
                            <span className="text-slate-200 font-semibold">{act.toolName}</span>
                          </div>
                          <StatusPill
                            label={act.securityTier}
                            tone={act.securityTier === 'critical' ? 'rose' : act.securityTier === 'governed' ? 'amber' : 'emerald'}
                            dot={false}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Composer Dock */}
      <div className="p-4 border-t border-white/[0.06] bg-[#090a0f]/90 backdrop-blur-md">
        <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-2 relative flex flex-col gap-2">
          <textarea
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Type a mission, question, or instruction for Zavorth (Enter to submit)..."
            rows={2}
            className="w-full bg-transparent border-0 resize-none px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />

          <div className="flex items-center justify-between pt-1 border-t border-white/[0.04] px-2">
            <div className="flex items-center gap-1.5 text-slate-400">
              <button
                type="button"
                title="Attach file or context"
                className="p-1.5 rounded-lg hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
              >
                <IconPaperclip size={16} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                Shift + Enter for new line
              </span>
              <TactileButton
                variant={isStreaming ? 'danger' : 'primary'}
                size="sm"
                type="submit"
                icon={isStreaming ? <IconPlayerStop size={14} /> : <IconSend size={14} />}
              >
                {isStreaming ? 'Stop' : 'Send'}
              </TactileButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
