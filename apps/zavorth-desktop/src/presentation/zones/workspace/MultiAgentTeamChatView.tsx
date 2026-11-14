import React, { useState } from 'react';
import {
  IconFileText,
  IconDownload,
  IconExternalLink,
  IconCopy,
  IconMaximize,
  IconCheck,
  IconEye,
  IconSparkles,
} from '@tabler/icons-react';
import { ProceduralAvatar, ChannelClusterAvatar, Icon, type IconName } from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';
import { PrismWidgetCard } from './prism/PrismWidgetCard';

export interface MultiAgentTeamChatViewProps {
  readonly channelId?: string | undefined;
  readonly onReply?: ((text: string) => void) | undefined;
}

const launchChannelsWidgetSpec = {
  id: 'widget_launch_channels',
  title: 'Launch Channels Distribution',
  template: 'interactive-choice',
  report: {
    question: 'Which channels should the launch use?',
    description: 'Select all the distribution options that apply.',
    multiSelect: true,
    options: [
      { id: 'A', title: 'Blog and changelog', sub: 'The draft is ready.' },
      { id: 'B', title: 'X', sub: 'The draft is ready.' },
      { id: 'C', title: 'LinkedIn', sub: 'The draft is ready.' },
      { id: 'D', title: 'Newsletter', sub: 'The draft is ready.' },
      { id: 'E', title: 'Product Hunt', sub: 'Needs a hunter, so it can only go out next week.' },
      { id: 'F', title: 'Beta Early Access', sub: 'Direct invite link ready.' },
    ],
    defaultSelected: ['A', 'B'],
  },
};

const forgeMatrixWidgetSpec = {
  id: 'widget_release_matrix',
  title: 'Subsystem Verification Matrix',
  template: 'data-table',
  report: {
    searchable: true,
    summary: 'Automated contract verification across distributed runtime targets.',
    pagination: { pageSize: 4 },
    columns: [
      { key: 'module', label: 'Engine Subsystem' },
      { key: 'target', label: 'Runtime Target' },
      { key: 'size', label: 'Payload', align: 'right', format: 'number' },
      { key: 'status', label: 'Status', format: 'badge' },
    ],
    rows: [
      { module: 'Core Sovereign Kernel', target: 'x86_64 / arm64', size: '1.4 MB', status: 'verified' },
      { module: 'Desktop PrismUI Bridge', target: 'Chromium / Electron', size: '280 KB', status: 'active' },
      { module: 'Mesh Pod Dispatcher', target: 'Zavorth Mesh', size: '512 KB', status: 'syncing' },
      { module: 'Local Model Adapter', target: 'ONNX / WebGPU', size: '4.2 MB', status: 'ready' },
      { module: 'Sandbox Boundary Guard', target: 'IPC Isolated', size: '390 KB', status: 'verified' },
    ],
  },
};

const sentinelSimWidgetSpec = {
  id: 'widget_cluster_simulator',
  title: 'Cluster Dispatch Simulator',
  template: 'simulator',
  report: {
    label: 'Agent Pod Concurrency',
    formulaDescription: 'Dynamic live formula: Throughput = Nodes × 1,250 req/s, Latency = 42 / √Nodes',
    min: 1,
    max: 16,
    step: 1,
    initialValue: 4,
    unit: 'pods',
  },
};

export const MultiAgentTeamChatView: React.FC<MultiAgentTeamChatViewProps> = ({
  channelId = 'launch',
  onReply,
}) => {
  const t = useTranslator();
  const [activeMermaidTab, setActiveMermaidTab] = useState<'preview' | 'code'>('preview');
  const [reactions, setReactions] = useState<Array<{
    icon: IconName;
    count: number;
  }>>([
    { icon: 'chrome.rocket', count: 1 },
    { icon: 'chrome.flame', count: 1 },
    { icon: 'chrome.thumb-up', count: 1 },
  ]);

  const handleAddReaction = (icon: IconName) => {
    setReactions((prev) => prev.map((r) => (r.icon === icon ? { ...r, count: r.count + 1 } : r)));
  };

  return (
    <div className="max-w-[768px] mx-auto flex flex-col gap-6 text-zv-primary pb-10" data-testid="multi-agent-team-chat">
      {/* Turn 1: User Directive */}
      <div className="flex flex-col items-end ml-auto max-w-[85%] gap-1">
        <span className="text-[10px] text-zv-disabled pr-1">{t('team.todayAt', { time: '0:32' })}</span>
        <div className="bg-zv-raised border border-zv-line rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm">
          The launch is on Friday at 10:00. Let&apos;s keep the launch updates in this channel.
        </div>
      </div>

      {/* Turn 2: Atlas (Team lead) */}
      <div className="flex items-start gap-3 mr-auto w-full group">
        <div className="shrink-0 mt-0.5">
          <ProceduralAvatar size={34} name="Atlas" shape="star" color="#f36c21"/>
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
          <ProceduralAvatar size={34} name="Pulse" shape="cloud" color="#7b61ff"/>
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
          <ProceduralAvatar size={34} name="Scout" shape="hexagon" color="#007aff"/>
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

      {/* Turn 5: Atlas - Dynamic Living Surface (Interactive Choice Widget) */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <ProceduralAvatar size={34} name="Atlas" shape="star" color="#f36c21" />
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-orange-500">Atlas</span>
          </div>

          <div className="text-[12.5px] text-zv-secondary">
            Reading the launch brief and this week&apos;s team updates.
          </div>

          {/* Real Dynamic Living Surface: Interactive Choice */}
          <PrismWidgetCard
            spec={launchChannelsWidgetSpec}
            onIntent={(prompt) => {
              onReply?.(prompt);
            }}
          />
        </div>
      </div>

      {/* Turn 6: Forge - Subsystem Verification Matrix (Data Table Living Surface) */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <ProceduralAvatar size={34} name="Forge" shape="pill" color="#00b074" />
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-emerald-400">Forge</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 font-mono">
              Build & QA
            </span>
          </div>

          <div className="text-[12.5px] text-zv-secondary">
            Continuous integration complete. Here is our subsystem verification matrix:
          </div>

          {/* Real Dynamic Living Surface: Data Table */}
          <PrismWidgetCard
            spec={forgeMatrixWidgetSpec}
            onIntent={(prompt) => {
              onReply?.(prompt);
            }}
          />
        </div>
      </div>

      {/* Turn 7: Sentinel Guard - Cluster Capacity Simulator (Slider Living Surface) */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <ProceduralAvatar size={34} name="Sentinel Guard" shape="diamond" color="#f59e0b" />
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-amber-400">Sentinel Guard</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 font-mono">
              Cluster Ops
            </span>
          </div>

          <div className="text-[12.5px] text-zv-secondary">
            Resource model calibrated. Adjust pod concurrency to simulate traffic envelope:
          </div>

          {/* Real Dynamic Living Surface: Simulator */}
          <PrismWidgetCard
            spec={sentinelSimWidgetSpec}
            onIntent={(prompt) => {
              onReply?.(prompt);
            }}
          />
        </div>
      </div>

      {/* Turn 8: Mermaid Diagram & Shared Files */}
      <div className="mr-auto w-full flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          <ProceduralAvatar size={34} name="Atlas" shape="star" color="#f36c21"/>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Mermaid Diagram Box */}
          <div className="rounded-2xl border border-zv-line bg-zv-raised/80 overflow-hidden shadow-zv-sm">
            {/* Header with tabs: preview, code, copy, expand */}
            <div className="h-9 px-4 border-b border-zv-line bg-zv-sunken/40 flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-zv-secondary font-mono">Mermaid</span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveMermaidTab('preview')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    activeMermaidTab === 'preview'
                      ? 'bg-zv-overlay text-zv-primary font-semibold'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('team.preview')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMermaidTab('code')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    activeMermaidTab === 'code'
                      ? 'bg-zv-overlay text-zv-primary font-semibold'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {t('team.code')}
                </button>
                <button
                  type="button"
                  className="px-2 py-1 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1"
                  title={t('action.copy')}
                >
                  <IconCopy size={11}/>
                  <span>{t('action.copy')}</span>
                </button>
                <button
                  type="button"
                  className="px-2 py-1 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1"
                  title={t('action.expand')}
                >
                  <IconMaximize size={11} />
                  <span>{t('action.expand')}</span>
                </button>
              </div>
            </div>

            {/* Mermaid Canvas */}
            <div className="p-6 flex items-center justify-center bg-zv-canvas/60 min-h-[180px]">
              {activeMermaidTab === 'preview' ? (
                <svg viewBox="0 0 540 180" className="w-full max-w-[500px] h-auto overflow-visible">
                  <rect x="20" y="15" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="39" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Scout: market check
                  </text>

                  <rect x="20" y="70" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="94" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Forge: launch banner
                  </text>

                  <rect x="20" y="125" width="130" height="40" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="85" y="149" fill="#f4f4f5" fontSize="11" fontFamily="sans-serif" textAnchor="middle">
                    Pulse: post and socials
                  </text>

                  <path d="M 150 35 L 210 35 L 210 85 L 220 85" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <path d="M 150 90 L 220 90" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <path d="M 150 145 L 210 145 L 210 95 L 220 95" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <polygon points="220,90 214,86 214,94" fill="#71717a"/>

                  <rect x="224" y="70" width="110" height="40" rx="4" fill="#27272a" stroke="#71717a" strokeWidth="1.5"/>
                  <text x="279" y="94" fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="sans-serif" textAnchor="middle">
                    Atlas
                  </text>

                  <path d="M 334 90 L 390 90" fill="none" stroke="#52525b" strokeWidth="1.5"/>
                  <polygon points="390,90 384,86 384,94" fill="#71717a"/>

                  <circle cx="435" cy="90" r="42" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5"/>
                  <text x="435" y="94" fill="#e4e4e7" fontSize="12" fontFamily="sans-serif" textAnchor="middle">
                    Friday 10:00
                  </text>
                </svg>
              ) : (
                <pre className="font-mono text-[11.5px] text-zv-secondary w-full p-2 bg-zv-sunken rounded-lg overflow-x-auto">
                  {`graph LR
  Scout["Scout: market check"] --> Atlas["Atlas"]
  Forge["Forge: launch banner"] --> Atlas["Atlas"]
  Pulse["Pulse: post and socials"] --> Atlas["Atlas"]
  Atlas --> Friday(("Friday 10:00"))`}
                </pre>
              )}
            </div>
          </div>

          {/* Open item description */}
          <p className="text-[12.5px] text-zv-primary">
            Open item: you approve the banner in PR #418.
          </p>

          {/* Shared Files (launch-plan.md & social-drafts.md) */}
          <div className="flex flex-col gap-2">
            <div className="p-3 rounded-xl border border-zv-line bg-zv-sunken/40 flex items-center justify-between hover:border-zv-line-strong transition-colors">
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

            <div className="p-3 rounded-xl border border-zv-line bg-zv-sunken/40 flex items-center justify-between hover:border-zv-line-strong transition-colors">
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

          {/* Reactions bar on bottom right */}
          <div className="flex items-center justify-end gap-1.5 pt-1">
            {reactions.map((r) => (
              <button
                key={r.icon}
                type="button"
                onClick={() => handleAddReaction(r.icon)}
                className="h-6 px-2 rounded-full bg-zv-raised hover:bg-zv-hover border border-zv-line text-[12px] flex items-center gap-1 cursor-pointer transition-transform hover:scale-110 shadow-xs"
              >
                <Icon name={r.icon} size={12} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Awaiting Response indicator (Image 2 Parity) */}
      <div className="flex items-center gap-2 pt-2 px-1 text-zv-secondary text-[12px] select-none">
        <ProceduralAvatar size={20} name="Atlas" shape="star" color="#f36c21" />
        <span>{t('team.awaitingReply')}</span>
      </div>
    </div>
  );
};
