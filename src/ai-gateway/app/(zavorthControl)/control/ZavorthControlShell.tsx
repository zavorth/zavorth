import { TerminalInboxSector } from "./TerminalInboxSector";
import { ZavorthControlBridge } from "./ZavorthControlBridge";
import { ZavorthControlDock } from "./ZavorthControlDock";
import { ExtensionSlotRenderer } from "@/shared/components/extensions/ExtensionSlotRenderer";
import {
  ZavorthControlBootGate,
  ZavorthControlCommandPalette,
  ZavorthControlMobileDrawer,
  ZavorthControlModal,
  ZavorthControlToolSheet,
  ZavorthControlTraceSheet,
} from "./ZavorthControlOverlays";
import {
  MemorySurface,
  LearningSurface,
  CanvasSurface,
  ProvidersSurface,
  SettingsSurface,
  SkillsSurface,
  WorkSurface,
  ReviewSurface,
  ProofSurface,
  ChannelsSurface,
  SessionsSurface,
  CronSurface,
  AgentsSurface,
  DocsSurface,
} from "./ZavorthControlSurfaces";

function HtmlFragment({ markup }: { markup: string }) {
  return <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: markup }} />;
}

/**
 * The two overlay anchors the cockpit keeps from the original shell markup.
 * Static by design: both elements are empty containers that the runtime
 * hydrates (signal feed) or styles (shade). No fs read, no shell dependency.
 */
const OVERLAY_SHADE_MARKUP = '<div class="overlay-shade" id="overlay-shade"></div>';
const SIGNAL_FEED_MARKUP = '<div id="signal-feed"></div>';

/**
 * Inactive sectors are React surfaces — the shell's HTML placeholders were
 * always empty and are now owned natively (no fs extraction).
 */
function ZavorthControlInactiveSectors() {
  return (
    <>
      <WorkSurface />
      <ChannelsSurface />
      <ReviewSurface />
      <ProofSurface />
      <SessionsSurface />
      <ProvidersSurface />
      <AgentsSurface />
      <SkillsSurface />
      <MemorySurface />
      <LearningSurface />
      <CanvasSurface />
      <SettingsSurface />
      <DocsSurface />
      <CronSurface />
    </>
  );
}

function ZavorthControlOverlays() {
  return (
    <>
      <HtmlFragment markup={OVERLAY_SHADE_MARKUP} />
      <ZavorthControlToolSheet />
      <ZavorthControlTraceSheet />
      <ZavorthControlMobileDrawer />
      <ZavorthControlCommandPalette />
      <ZavorthControlModal />
      <HtmlFragment markup={SIGNAL_FEED_MARKUP} />
      <ZavorthControlBootGate />
    </>
  );
}

export function ZavorthControlShell() {
  return (
    <>
      <div className="core-frame" id="core-frame">
        <ZavorthControlBridge />
        <main className="viewport" id="viewport">
          <TerminalInboxSector />
          <ZavorthControlInactiveSectors />
          <ExtensionSlotRenderer slot="dashboard.widget" />
        </main>
        <ZavorthControlDock />
      </div>
      <ZavorthControlOverlays />
    </>
  );
}
