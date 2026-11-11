import React, { useState } from 'react';
import {
  IconFileText,
  IconDownload,
  IconExternalLink,
  IconCheck,
  IconCopy,
  IconMaximize,
  IconCode,
  IconEye,
  IconSparkles,
} from '@tabler/icons-react';
import { BloubAvatar, ChannelClusterAvatar } from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';

export interface MultiAgentTeamChatViewProps {
  readonly channelId?: string | undefined;
  readonly onReply?: ((text: string) => void) | undefined;
}

export const MultiAgentTeamChatView: React.FC<MultiAgentTeamChatViewProps> = ({
  channelId = 'launch',
  onReply,
}) => {
  const t = useTranslator();
  const [selectedChoices, setSelectedChoices] = useState<string[]>(['A', 'B']);
    const [activeMermaidTab, setActiveMermaidTab] = useState<'preview' | 'code'>('preview');
    const [isDone, setIsDone] = useState(false);
    const [reactions, setReactions] = useState<{
        emoji: string;
        count: number;
    }[]>([
        { emoji: '🚀', count: 1 },
        { emoji: '🔥', count: 1 },
        { emoji: '👏', count: 1 },
    ]);
    const toggleChoice = (id: string) => {
        setSelectedChoices((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
    };
    const handleAddReaction = (emoji: string) => {
        setReactions((prev) => prev.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1 } : r)));
    };
    const clusterMembers = [
        { id: 'atlas', name: 'Atlas', shape: 'diamond', color: '#f97316' },
        { id: 'pulse', name: 'Pulse', shape: 'cloud', color: '#8b5cf6' },
        { id: 'forge', name: 'Forge', shape: 'squircle', color: '#10b981' },
        { id: 'scout', name: 'Scout', shape: 'crystal', color: '#0ea5e9' },
    ];
    return (<div className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10" data-testid="multi-agent-team-chat">
      {/* Multi-Agent Channel Status Bar (OpenBot Image 2 Parity) */}
      <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-zv-sunken/40 border border-zv-line text-[11px] select-none">
        <div className="flex items-center gap-2 text-zv-muted">
          <span>{t('team.subagentsRan', { count: 2 })}</span>
          <span>•</span>
          <span className="text-zv-success">{t('team.completed', { count: 2 })}</span>
          <span>•</span>
          <span className="font-mono">2 s &gt;</span>
        </div>

        <div className="flex items-center gap-1.5 text-zv-secondary font-mono text-[10.5px]">
          <span>{t('team.messagesWith', { count: 4 })}</span>
          <span>💎</span>
          <span className="font-semibold text-zv-primary">{t('team.agents', { count: 3 })}</span>
          <span>01:24</span>
        </div>
      </div>

      {/* Turn 1: User Directive */}
      <div className="flex flex-col items-end ml-auto max-w-[85%] gap-1">
        <span className="text-[10px] text-zv-disabled pr-1">{t('team.todayAt', { time: '0:32' })}</span>
        <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm">
          The launch is on Friday at 10:00. Let&apos;s keep the launch updates in this channel.
        </div>
      </div>

      {/* Turn 2: Atlas (Team Lead) Initial Response */}
      <div className="flex items-start gap-3 mr-auto w-full group">
        <div className="shrink-0 mt-0.5">
          <BloubAvatar size={34} name="Atlas" shape="diamond" color="#f97316" mood="curious"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-orange-500">Atlas</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-orange-500/10 text-orange-400 font-mono">
              Team lead
            </span>
          </div>

          <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text">
            Got it. I will split the work across the team and post the plan here when it is ready.
          </div>
        </div>
      </div>

      {/* Turn 3: Pulse (Signals) */}
      <div className="flex items-start gap-3 mr-auto w-full group">
        <div className="shrink-0 mt-0.5">
          <BloubAvatar size={34} name="Pulse" shape="cloud" color="#8b5cf6" mood="curious"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-purple-400">Pulse</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-400 font-mono">
              Signals
            </span>
          </div>

          <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text">
            I will watch what people say on launch day and post a summary at 12:00.
          </div>
        </div>
      </div>

      {/* Turn 4: Scout (Research) */}
      <div className="flex items-start gap-3 mr-auto w-full group">
        <div className="shrink-0 mt-0.5">
          <BloubAvatar size={34} name="Scout" shape="crystal" color="#0ea5e9" mood="happy"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-sky-400">Scout</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 font-mono">
              Research
            </span>
          </div>

          <div className="bg-zv-raised/60 border border-zv-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text">
            Nobody else launches on Friday morning. I will post here if that changes.
          </div>
        </div>
      </div>

      {/* Turn 5: Interactive Choice Prompt Card (OpenBot Image 2 Parity) */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <BloubAvatar size={34} name="Atlas" shape="diamond" color="#f97316" mood="focused"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-orange-500">Atlas</span>
          </div>

          <div className="text-[12.5px] text-zv-secondary">
            Reading the launch brief and this week&apos;s team updates.
          </div>

          {/* Interactive Choice Card Box */}
          <div className="rounded-2xl border border-zv-line bg-zv-raised/80 p-5 flex flex-col gap-4 shadow-zv-sm">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zv-primary">
                  Which channels should the launch use?
                </h3>
                <p className="text-[12px] text-zv-muted mt-0.5">
                  Select all the options that apply.
                </p>
              </div>
            </div>

            {/* Options List [A] through [F] */}
            <div className="flex flex-col gap-1.5">
              {[
            { id: 'A', title: 'Blog and changelog', sub: 'The draft is ready.' },
            { id: 'B', title: 'X', sub: 'The draft is ready.' },
            { id: 'C', title: 'LinkedIn', sub: 'The draft is ready.' },
            { id: 'D', title: 'Newsletter', sub: 'The draft is ready.' },
            { id: 'E', title: 'Product Hunt', sub: 'Needs a hunter, so it can only go out next week.' },
            { id: 'F', title: t('team.otherOption'), sub: '' },
        ].map((opt) => {
            const isSelected = selectedChoices.includes(opt.id);
            return (<button key={opt.id} type="button" onClick={() => toggleChoice(opt.id)} className={`w-full p-2.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${isSelected
                    ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                    : 'bg-zv-sunken/40 border-zv-line hover:border-zv-line-secondary hover:bg-zv-hover'}`}>
                    <div className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold font-mono shrink-0 transition-colors ${isSelected
                    ? 'bg-zv-accent-solid text-zv-accent-contrast'
                    : 'bg-zv-raised border border-zv-line text-zv-muted'}`}>
                      {opt.id}
                    </div>

                    <div className="min-w-0 flex flex-col">
                      <span className="text-[12.5px] font-medium text-zv-primary">{opt.title}</span>
                      {opt.sub && <span className="text-[11px] text-zv-muted">{opt.sub}</span>}
                    </div>
                  </button>);
        })}
            </div>

            {/* Bottom Card Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-zv-line">
              <button type="button" onClick={() => setIsDone(true)} className="text-[12px] text-zv-secondary hover:text-zv-primary font-medium transition-colors cursor-pointer px-2 py-1">
                {t('team.skip')}
              </button>

              <button type="button" onClick={() => {
            setIsDone(true);
            onReply?.(`Confirmed launch channels: ${selectedChoices.join(', ')}`);
        }} className="h-8 px-5 rounded-full bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[12px] font-semibold transition-all cursor-pointer shadow-xs">
                {isDone ? t('team.savedOptions') : t('action.done')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Turn 6: Mermaid Diagram & Shared Files (OpenBot Image 3 Parity) */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <BloubAvatar size={34} name="Atlas" shape="diamond" color="#f97316" mood="focused"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Mermaid Diagram Box */}
          <div className="rounded-2xl border border-zv-line bg-zv-raised/80 overflow-hidden shadow-zv-sm">
            {/* Header with tabs: preview, code, copy, expand */}
            <div className="h-9 px-4 border-b border-zv-line bg-zv-sunken/40 flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-zv-secondary font-mono">Mermaid</span>

              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setActiveMermaidTab('preview')} className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${activeMermaidTab === 'preview'
            ? 'bg-zv-overlay text-zv-primary font-semibold'
            : 'text-zv-muted hover:text-zv-primary'}`}>
                  {t('team.preview')}
                </button>
                <button type="button" onClick={() => setActiveMermaidTab('code')} className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${activeMermaidTab === 'code'
            ? 'bg-zv-overlay text-zv-primary font-semibold'
            : 'text-zv-muted hover:text-zv-primary'}`}>
                  {t('team.code')}
                </button>
                <button type="button" className="px-2 py-1 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1" title={t('action.copy')}>
                  <IconCopy size={11}/>
                  <span>{t('action.copy')}</span>
                </button>
                <button type="button" className="px-2 py-1 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1" title={t('action.expand')}>
                  <IconMaximize size={11} />
                  <span>{t('action.expand')}</span>
                </button>
              </div>
            </div>

            {/* Mermaid Canvas */}
            <div className="p-6 flex items-center justify-center bg-zv-canvas/60 min-h-[180px]">
              {activeMermaidTab === 'preview' ? (<svg viewBox="0 0 540 180" className="w-full max-w-[500px] h-auto overflow-visible">
                  {/* Left node 1: Scout: market check */}
                  <rect x="20" y="15" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="39" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Scout: market check
                  </text>

                  {/* Left node 2: Forge: launch banner */}
                  <rect x="20" y="70" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="94" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Forge: launch banner
                  </text>

                  {/* Left node 3: Pulse: post and socials */}
                  <rect x="20" y="125" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="149" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Pulse: post and socials
                  </text>

                  {/* Connectors from nodes to Atlas */}
                  <path d="M 150 35 L 210 35 L 210 85 L 220 85" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <path d="M 150 90 L 220 90" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <path d="M 150 145 L 210 145 L 210 95 L 220 95" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  {/* Arrowhead */}
                  <polygon points="220,90 214,86 214,94" fill="#71717a"/>

                  {/* Center Node: Atlas */}
                  <rect x="224" y="70" width="110" height="40" rx="4" fill="#27272a" stroke="#71717a" strokeWidth="1.5"/>
                  <text x="279" y="94" fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="sans-serif" textAnchor="middle">
                    Atlas
                  </text>

                  {/* Connector from Atlas to Friday */}
                  <path d="M 334 90 L 390 90" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <polygon points="390,90 384,86 384,94" fill="#71717a"/>

                  {/* Right Circle: Friday 10:00 */}
                  <circle cx="435" cy="90" r="42" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="435" y="94" fill="#e4e4e7" fontSize="12" fontFamily="sans-serif" textAnchor="middle">
                    Friday 10:00
                  </text>
                </svg>) : (<pre className="font-mono text-[11.5px] text-zv-secondary w-full p-2 bg-zv-sunken rounded-lg overflow-x-auto">
            {`graph LR
  Scout["Scout: market check"] --> Atlas["Atlas"]
  Forge["Forge: launch banner"] --> Atlas["Atlas"]
  Pulse["Pulse: post and socials"] --> Atlas["Atlas"]
  Atlas --> Friday(("Friday 10:00"))`}
                </pre>)}
            </div>
          </div>

          {/* Open item description */}
          <p className="text-[12.5px] text-zv-primary">
            Open item: you approve the banner in PR #418.
          </p>

          {/* Shared Files (launch-plan.md & social-drafts.md) */}
          <div className="flex flex-col gap-2">
            <div className="p-3 rounded-xl border border-zv-line bg-zv-sunken/40 flex items-center justify-between hover:border-zv-line-secondary transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent">
                  <IconFileText size={16}/>
                </div>
                <div className="flex flex-col">
                  <span className="text-[12.5px] font-semibold text-zv-primary">launch-plan.md</span>
                  <span className="text-[10.5px] font-mono text-zv-muted">5 KB</span>
                </div>
              </div>

              <div className="flex items-center gap-1 text-zv-muted">
                <button type="button" className="p-1 hover:text-zv-primary transition-colors cursor-pointer" title={t('action.download')}>
                  <IconDownload size={14}/>
                </button>
                <button type="button" className="p-1 hover:text-zv-primary transition-colors cursor-pointer" title={t('action.openFile')}>
                  <IconExternalLink size={14}/>
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-zv-line bg-zv-sunken/40 flex items-center justify-between hover:border-zv-line-secondary transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent">
                  <IconFileText size={16}/>
                </div>
                <div className="flex flex-col">
                  <span className="text-[12.5px] font-semibold text-zv-primary">social-drafts.md</span>
                  <span className="text-[10.5px] font-mono text-zv-muted">4 KB</span>
                </div>
              </div>

              <div className="flex items-center gap-1 text-zv-muted">
                <button type="button" className="p-1 hover:text-zv-primary transition-colors cursor-pointer" title={t('action.download')}>
                  <IconDownload size={14}/>
                </button>
                <button type="button" className="p-1 hover:text-zv-primary transition-colors cursor-pointer" title={t('action.openFile')}>
                  <IconExternalLink size={14}/>
                </button>
              </div>
            </div>
          </div>

          {/* Reactions bar on bottom right (🚀 🔥 👏) */}
          <div className="flex items-center justify-end gap-1.5 pt-1">
            {reactions.map((r) => (<button key={r.emoji} type="button" onClick={() => handleAddReaction(r.emoji)} className="h-6 px-2 rounded-full bg-zv-raised hover:bg-zv-hover border border-zv-line text-[12px] flex items-center gap-1 cursor-pointer transition-transform hover:scale-110 shadow-xs">
                <span>{r.emoji}</span>
              </button>))}
          </div>
        </div>
      </div>

      {/* Footer Awaiting Response indicator (Image 2 Parity) */}
      <div className="flex items-center gap-2 pt-2 px-1 text-zv-secondary text-[12px] select-none">
        <BloubAvatar size={20} name="Atlas" shape="diamond" color="#f97316" mood="curious" />
        <span>{t('team.awaitingReply')}</span>
      </div>
    </div>
  );
};
