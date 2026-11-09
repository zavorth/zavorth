import React from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCpu,
  IconGitFork,
  IconPlayerStop,
  IconPlug,
  IconClock,
} from '@tabler/icons-react';
import { tokenBreakdownStore, calculateUsageRatio } from '@/core/tokens/TokenMeter';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';
import { Card } from '@/presentation/ui-kit/Card';
import { Badge } from '@/presentation/ui-kit/Badge';

export const ContextRail: React.FC = () => {
  const tokenBreakdown = useStore(tokenBreakdownStore);
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const usage = calculateUsageRatio(tokenBreakdown);

  return (
    <aside className="w-72 h-full bg-[#1c1c1f] border-l border-[#27272a] p-3 flex flex-col gap-3 overflow-y-auto text-xs select-none">
      {/* Card 1: Token Usage Breakdown */}
      <Card
        title={
          <div className="flex items-center gap-1.5 text-xs">
            <IconCpu size={14} className="text-[#d97706]" />
            <span>Context Window</span>
          </div>
        }
        action={
          <Badge variant={usage.isCritical ? 'rose' : usage.isWarning ? 'amber' : 'neutral'}>
            {usage.percentUsed}%
          </Badge>
        }
      >
        <div className="flex flex-col gap-2.5">
          <div className="w-full h-2 rounded-full bg-[#27272a] overflow-hidden flex">
            <div
              className="h-full bg-[#3b82f6]"
              style={{ width: `${(tokenBreakdown.systemPromptTokens / tokenBreakdown.totalTokens) * 100}%` }}
              title="System Prompt"
            />
            <div
              className="h-full bg-[#10b981]"
              style={{ width: `${(tokenBreakdown.toolsTokens / tokenBreakdown.totalTokens) * 100}%` }}
              title="Tools & MCPs"
            />
            <div
              className="h-full bg-[#8b5cf6]"
              style={{ width: `${(tokenBreakdown.memoryTokens / tokenBreakdown.totalTokens) * 100}%` }}
              title="Project Memory"
            />
            <div
              className="h-full bg-[#d97706]"
              style={{ width: `${(tokenBreakdown.conversationTokens / tokenBreakdown.totalTokens) * 100}%` }}
              title="Conversation History"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] text-[#a1a1aa]">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#3b82f6]" />
              <span>System ({tokenBreakdown.systemPromptTokens.toLocaleString()})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#10b981]" />
              <span>MCPs ({tokenBreakdown.toolsTokens.toLocaleString()})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#8b5cf6]" />
              <span>Memory ({tokenBreakdown.memoryTokens.toLocaleString()})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#d97706]" />
              <span>Chat ({tokenBreakdown.conversationTokens.toLocaleString()})</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Card 2: Active Worktrees & Sub-agents */}
      <Card
        title={
          <div className="flex items-center gap-1.5 text-xs">
            <IconGitFork size={14} className="text-[#10b981]" />
            <span>Active Subagents</span>
          </div>
        }
        action={
          <span className="text-[10px] text-[#71717a] font-mono">
            {activeSession?.subagents.length ?? 0} active
          </span>
        }
      >
        <div className="flex flex-col gap-2">
          {(!activeSession?.subagents || activeSession.subagents.length === 0) ? (
            <div className="text-[11px] text-[#71717a] italic">No active parallel worktrees</div>
          ) : (
            activeSession.subagents.map((sub) => (
              <div
                key={sub.id}
                className="p-2 rounded bg-[#18181b] border border-[#27272a] flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#f4f4f5]">{sub.name}</span>
                  <Badge variant="emerald">{sub.status}</Badge>
                </div>
                <div className="text-[10px] text-[#71717a] font-mono truncate">
                  {sub.branchName}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Card 3: Background Tasks & Watches */}
      <Card
        title={
          <div className="flex items-center gap-1.5 text-xs">
            <IconClock size={14} className="text-[#06b6d4]" />
            <span>Background Tasks</span>
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          {(!activeSession?.activeTasks || activeSession.activeTasks.length === 0) ? (
            <div className="text-[11px] text-[#71717a] italic">No background tasks running</div>
          ) : (
            activeSession.activeTasks.map((task) => (
              <div
                key={task.id}
                className="p-2 rounded bg-[#18181b] border border-[#27272a] flex items-center justify-between"
              >
                <div className="flex flex-col gap-0.5 truncate">
                  <span className="text-[#f4f4f5] font-medium truncate">{task.title}</span>
                  <span className="text-[10px] text-[#71717a] font-mono">{task.type}</span>
                </div>
                <button
                  className="p-1 text-[#71717a] hover:text-[#f43f5e] rounded hover:bg-[#27272a]"
                  title="Stop Task"
                >
                  <IconPlayerStop size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Card 4: Active Connectors */}
      <Card
        title={
          <div className="flex items-center gap-1.5 text-xs">
            <IconPlug size={14} className="text-[#a1a1aa]" />
            <span>Connectors (MCP)</span>
          </div>
        }
      >
        <div className="flex flex-col gap-1.5 text-[11px]">
          <div className="flex items-center justify-between text-[#a1a1aa]">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
              <span>Chrome Bridge</span>
            </div>
            <span className="text-[10px] text-[#71717a]">9 tools</span>
          </div>
          <div className="flex items-center justify-between text-[#a1a1aa]">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
              <span>Local Filesystem</span>
            </div>
            <span className="text-[10px] text-[#71717a]">14 tools</span>
          </div>
        </div>
      </Card>
    </aside>
  );
};
