import type { JSX } from "solid-js";
import { SovereignSidebar } from "./SovereignSidebar.tsx";
import { SovereignTopBar } from "./SovereignTopBar.tsx";
import "../theme/sovereign.css";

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
    <div class="sv-viewport">
      <div class="sv-ambient-mesh" />

      <SovereignSidebar
        currentPath={props.currentPath}
        onNavigate={props.onNavigate}
      />

      <div class="sv-main-container">
        <SovereignTopBar
          title={props.title}
          subtitle={props.subtitle}
          activeModel={props.activeModel}
          onNewSession={props.onNewSession}
        />

        <main class="sv-page-outlet">
          {props.children}
        </main>
      </div>
    </div>
  );
}
