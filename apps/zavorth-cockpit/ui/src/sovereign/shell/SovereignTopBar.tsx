import type { JSX } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";

export interface SovereignTopBarProps {
  title?: string;
  subtitle?: string;
  activeModel?: string;
  onNewSession?: () => void;
  onOpenCommandPalette?: () => void;
}

export function SovereignTopBar(props: SovereignTopBarProps): JSX.Element {
  return (
    <header class="h-16 px-6 flex items-center justify-between border-b border-[rgba(255,255,255,0.06)] bg-[rgba(9,14,23,0.7)] backdrop-blur-xl z-10 select-none">
      {/* Route & Title Section */}
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2 text-sm text-slate-400">
          <span class="hover:text-slate-200 transition-colors cursor-pointer">Cockpit</span>
          <SovereignIcon name="chevron-right" size={14} class="text-slate-600" />
          <span class="text-white font-semibold flex items-center gap-2">
            {props.title ?? "Mission Chat"}
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
          </span>
        </div>

        {props.subtitle && (
          <span class="text-xs text-slate-500 pl-2 border-l border-white/10 hidden md:inline">
            {props.subtitle}
          </span>
        )}
      </div>

      {/* Center Command Palette Search Pill */}
      <div class="hidden lg:flex items-center">
        <button
          type="button"
          onClick={props.onOpenCommandPalette}
          class="flex items-center gap-3 px-4 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-slate-400 hover:text-slate-200 transition-all cursor-pointer shadow-inner"
        >
          <SovereignIcon name="search" size={14} class="text-emerald-400" />
          <span>Search missions, agents, tasks...</span>
          <kbd class="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300 border border-white/10">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Right Controls & Agent Status HUD */}
      <div class="flex items-center gap-3">
        {/* Active Model Indicator Chip */}
        <div class="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/5 text-xs">
          <SovereignIcon name="sparkles" size={14} class="text-emerald-400" />
          <span class="text-slate-300 font-medium">
            {props.activeModel ?? "Gemini 2.5 Pro Sovereign"}
          </span>
          <SovereignBadge tone="emerald">Active</SovereignBadge>
        </div>

        {/* New Mission Action */}
        <SovereignButton
          variant="emerald"
          size="sm"
          icon="plus"
          onClick={props.onNewSession}
        >
          New Mission
        </SovereignButton>
      </div>
    </header>
  );
}
