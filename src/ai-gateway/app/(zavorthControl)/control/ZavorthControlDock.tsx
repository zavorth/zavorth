import type { ReactNode } from "react";
import {
  IconBook,
  IconCreditCard,
  IconMessage,
  IconClock,
  IconLayout,
  IconMoon,
  IconNetwork,
  IconServer,
  IconSettings,
  IconStar,
  IconActivity,
  IconUsers,
  IconWifi,
} from "./ZavorthControlIcons";
import { ExtensionSlotRenderer } from "@/shared/components/extensions/ExtensionSlotRenderer";

type DockNodeProps = {
  active?: boolean;
  children: ReactNode;
  label: string;
  sector: string;
  title: string;
};

function DockNode({ active = false, children, label, sector, title }: DockNodeProps) {
  return (
    <a className={`dock-node${active ? " active" : ""}`} data-sector={sector} href="#" title={title}>
      <span className="dock-node__glyph">{children}</span>
      <span className="dock-node__label">{label}</span>
    </a>
  );
}

function HiddenDockNode({ children, label, sector, title }: DockNodeProps) {
  return (
    <a
      className="dock-node"
      data-sector={sector}
      href="#"
      title={title}
      style={{ display: "none" }}
      aria-hidden="true"
      tabIndex={-1}
    >
      <span className="dock-node__glyph">{children}</span>
      <span className="dock-node__label">{label}</span>
    </a>
  );
}

const IconCanvas = IconLayout;

export function ZavorthControlDock() {
  return (
    <nav className="nexus-dock" id="nexus-dock">
      <div className="nexus-dock__rail">
        <div className="dock-group">
          <DockNode active sector="terminal" title="Inbox" label="Inbox">
            <IconMessage />
          </DockNode>
          <DockNode sector="overview" title="Work" label="Work">
            <IconLayout />
          </DockNode>
          <DockNode sector="nodes" title="Memory" label="Memory">
            <IconNetwork />
          </DockNode>
          <DockNode sector="dreams" title="Learning" label="Learning">
            <IconMoon />
          </DockNode>
          <DockNode sector="canvas" title="Canvas" label="Canvas">
            <IconCanvas />
          </DockNode>
          <DockNode sector="skills" title="IconTools" label="IconTools">
            <IconStar />
          </DockNode>
          <DockNode sector="usage" title="Models" label="Models">
            <IconActivity />
          </DockNode>
          <DockNode sector="config" title="IconSettings" label="IconSettings">
            <IconSettings />
          </DockNode>
          <ExtensionSlotRenderer slot="dashboard.tab" />
        </div>
        <div className="dock-group" aria-hidden="true" style={{ display: "none" }}>
          <HiddenDockNode sector="channels" title="Channels" label="Channels">
            <IconWifi />
          </HiddenDockNode>
          <HiddenDockNode sector="sales-os" title="Approvals" label="Approvals">
            <IconCreditCard />
          </HiddenDockNode>
          <HiddenDockNode sector="instances" title="History" label="History">
            <IconServer />
          </HiddenDockNode>
          <HiddenDockNode sector="sessions" title="History" label="History">
            <IconClock />
          </HiddenDockNode>
          <HiddenDockNode sector="agents" title="Review" label="Review">
            <IconUsers />
          </HiddenDockNode>
          <HiddenDockNode sector="dreams" title="Learning" label="Learning">
            <IconMoon />
          </HiddenDockNode>
          <HiddenDockNode sector="docs" title="Docs" label="Docs">
            <IconBook />
          </HiddenDockNode>
          <HiddenDockNode sector="cron" title="Scheduled" label="Cron">
            <IconClock />
          </HiddenDockNode>
        </div>
      </div>
      <div className="dock-sys-info">
        <span className="dock-sys-info__version">v2026.4</span>
        <span className="dock-sys-info__status dock-sys-info__status--live" />
      </div>
    </nav>
  );
}
