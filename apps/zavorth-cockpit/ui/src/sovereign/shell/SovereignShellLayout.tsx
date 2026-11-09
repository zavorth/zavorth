import type { JSX } from "solid-js";
import { SovereignSidebar } from "./SovereignSidebar.tsx";
import { SovereignTopBar } from "./SovereignTopBar.tsx";
import "../theme/sovereign-tokens.css";

export interface SovereignShellLayoutProps {
  currentPath?: string;
  onNavigate?: (path: string) => void;
  title?: string;
  subtitle?: string;
  activeModel?: string;
  onNewSession?: () => void;
  children: JSX.Element;
}

export function SovereignShellLayout(props: SovereignShellLayoutProps): JSX.Element {
  return (
    <div class="sovereign-viewport">
      {/* Background Ambient Mesh Gradients */}
      <div class="sovereign-ambient-mesh" />

      {/* Sovereign Collapsible Sidebar */}
      <SovereignSidebar
        currentPath={props.currentPath}
        onNavigate={props.onNavigate}
      />

      {/* Main Viewport Container */}
      <div class="flex-1 flex flex-col h-full overflow-hidden relative z-10">
        <SovereignTopBar
          title={props.title}
          subtitle={props.subtitle}
          activeModel={props.activeModel}
          onNewSession={props.onNewSession}
        />

        {/* Dynamic Page Outlet with Fade-In Animation */}
        <main class="flex-1 overflow-auto sovereign-animate-fade-in relative flex flex-col">
          {props.children}
        </main>
      </div>
    </div>
  );
}
