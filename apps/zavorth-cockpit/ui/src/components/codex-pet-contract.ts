import type { SessionRunStatus } from "../../../packages/gateway-protocol/src/schema/sessions-row.js";
import type { ThemeArtwork, ThemeCritterId } from "../../../packages/gateway-protocol/src/theme.ts";
import { fnv1aUtf16 } from "../../../src/shared/fnv1a.js";
import { isSessionRunStateActive } from "../lib/session-run-state.ts";
import type { CODEX_PALETTE_WEIGHTS } from "./codex-pet-palettes.ts";

export type CodexPetMode = "idle" | "busy" | "offline";

export type CodexRunOutcome = "ok" | "error" | "aborted";

// Renderers own the collision surfaces; the pet only measures their individual boxes.
export type CodexComposerElements = {
  root: HTMLElement;
  composer: HTMLElement;
  editor: HTMLTextAreaElement;
  footer: HTMLElement;
  controls: readonly HTMLElement[];
  obstacles: readonly HTMLElement[];
};

export type CodexPetProps = {
  composerElements: (() => CodexComposerElements | null) | undefined;
  seed: number;
  mode: CodexPetMode;
  visitsEnabled: boolean;
  residentEnabled: boolean;
  critters: readonly string[] | undefined;
  critterArtwork: ThemeArtwork["critters"];
  floorEnabled: boolean;
  runOutcome: CodexRunOutcome;
  soundsEnabled: boolean;
  gatewayVersion: string | null;
  onVisitsDisabled: () => void;
};

export type CodexPetPersonalityId = "sleepy" | "zoomy" | "friendly" | "showoff";

export type CodexPetPaletteId = (typeof CODEX_PALETTE_WEIGHTS)[number][0]["id"];

// Pass-through ledge visitors. Strangers are other codexs; everyone else
// is, at best, codex-adjacent. None of them count for the EpistemicCodex.
export type CodexPasserKind =
  | "stranger"
  | "crab"
  | "snail"
  | "duck"
  | "jellyfish"
  | ThemeCritterId
  | (string & {});

// How an arriving pet gets onto the ledge. Rolled per arrival from its own
// seeded stream; "walk" is the classic pop-up from behind the ledge.
export type CodexPetEntrance = "walk" | "balloon" | "bubble";

export type CodexPetPalette = {
  id: CodexPetPaletteId;
  shell: string;
  claw: string;
};

export type CodexPetAccessory =
  | "none"
  | "crown"
  | "sprout"
  | "patch"
  | "santa"
  | "pumpkin"
  | "party"
  | "barnacle"
  | "monocle";

export type CodexPetAntennae = "perky" | "droopy";

export type CodexPetClawSize = "dainty" | "regular" | "mighty";

export type CodexPetLook = {
  palette: CodexPetPalette;
  scale: number;
  accessory: CodexPetAccessory;
  antennae: CodexPetAntennae;
  spotPct: number;
  facing: 1 | -1;
  personality: CodexPetPersonalityId;
  blinkDelayS: number;
  clawSize: CodexPetClawSize;
  tailFan: boolean;
  // Pokemon-style shiny roll (~1 in 512): sparkles plus a saturated sheen,
  // logged separately in the EpistemicCodex.
  shiny: boolean;
  // Real codexs carry a crusher and a pincer; when set, that side's claw
  // grows mighty while the other stays dainty (overrides clawSize).
  crusherSide: "left" | "right" | null;
  freckles: boolean;
  // Seeded eye-glint tint for common palettes; rare palettes keep their
  // signature glints via CSS, and null keeps the default teal.
  glint: string | null;
  // Chimera deliberately mixes four donor palettes. Other variants keep this
  // null so palette swaps cannot accidentally leak mismatched part colors.
  chimeraParts: {
    body: string;
    clawLeft: string;
    clawRight: string;
    antennae: string;
  } | null;
};

// One salt per page load: revisiting the UI re-rolls every session's codex,
// while re-renders within a load stay stable for a given session key.
const LOAD_SALT = Math.trunc(Math.random() * 0xffffffff);

export function codexPetSeed(sessionKey: string): number {
  return (fnv1aUtf16(sessionKey) ^ LOAD_SALT) >>> 0;
}

// The most recently active session with a terminal status decides how the
// pet reacts when the busy state clears: failures earn sympathy, not cheers.
export function resolveCodexRunOutcome(
  sessions:
    | ReadonlyArray<{
        status?: SessionRunStatus;
        endedAt?: number | null;
        lastActivityAt?: number | null;
        updatedAt?: number | null;
      }>
    | null
    | undefined,
): CodexRunOutcome {
  let latest: { at: number; outcome: CodexRunOutcome } | null = null;
  for (const row of sessions ?? []) {
    if (!row.status || row.status === "running") {
      continue;
    }
    // endedAt is the run-completion timestamp; activity/updated stamps also
    // move on unrelated events (reads, renames) and only serve as fallbacks.
    const at = row.endedAt ?? row.lastActivityAt ?? row.updatedAt ?? 0;
    if (!latest || at > latest.at) {
      const outcome: CodexRunOutcome =
        row.status === "failed" || row.status === "timeout"
          ? "error"
          : row.status === "killed"
            ? "aborted"
            : "ok";
      latest = { at, outcome };
    }
  }
  return latest?.outcome ?? "ok";
}

export function resolveCodexPetMode(
  connected: boolean,
  sessions: ReadonlyArray<{ hasActiveRun?: boolean; status?: SessionRunStatus }> | null | undefined,
): CodexPetMode {
  if (!connected) {
    return "offline";
  }
  return sessions?.some(isSessionRunStateActive) ? "busy" : "idle";
}
