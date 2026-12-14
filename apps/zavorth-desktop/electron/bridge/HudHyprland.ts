/**
 * HUD promotion on Hyprland (Hermes pattern).
 *
 * Finds the HUD window by its exact title over `j/clients` and dispatches
 * float + pin for it, retrying because the client list can lag the first
 * frame (24 attempts × 100ms). Two dispatch dialects exist (legacy
 * `dispatch setfloating …` and Lua `hl.dsp.window.float(…)`); the winning
 * syntax is cached after the first `ok`. No Hyprland signature in the
 * environment returns false immediately — Windows/macOS are unaffected.
 */

import { hyprlandRequest, hyprlandSocketPath } from './HyprlandSocket.js';

export type HyprlandDispatchReply = 'ok' | 'wrong-syntax' | 'failed';

export interface HudHyprlandClient {
  readonly address: string;
  readonly floating: boolean;
  readonly pinned: boolean;
}

type HyprlandGrammarFlavor = 'legacy' | 'lua';

/** Sends one command to the Hyprland socket; null means no answer. */
export type HyprlandRequestFn = (socketPath: string, command: string) => Promise<string | null>;

const MAX_PROMOTION_ATTEMPTS = 24;
const RETRY_INTERVAL_MS = 100;

let activeGrammarCache: HyprlandGrammarFlavor | null = null;

export function resetHyprlandDispatchSyntax(): void {
  activeGrammarCache = null;
}

export function classifyHyprlandDispatchReply(reply: string): HyprlandDispatchReply {
  const normalized = reply.trim();

  if (normalized === 'ok') {
    return 'ok';
  }

  if (normalized.startsWith('Invalid dispatcher') || normalized.startsWith('error:')) {
    return 'wrong-syntax';
  }

  return 'failed';
}

function normalizeWindowAddress(rawAddress: string): string {
  return rawAddress.startsWith('0x') || rawAddress.startsWith('0X') ? rawAddress : `0x${rawAddress}`;
}

/** First client with the exact HUD title and a usable address, or null. */
export function parseHudHyprlandClient(payload: string, targetTitle: string): HudHyprlandClient | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const candidate = item as { address?: unknown; floating?: unknown; pinned?: unknown; title?: unknown };

    if (candidate.title !== targetTitle || typeof candidate.address !== 'string' || candidate.address.length === 0) {
      continue;
    }

    return {
      address: normalizeWindowAddress(candidate.address),
      floating: candidate.floating === true,
      pinned: candidate.pinned === true,
    };
  }

  return null;
}

/** The float/pin dispatch commands in both Hyprland dialects. */
export function hudOverlayCommands(
  windowAddress: string,
  targetAction: 'float' | 'pin',
): { readonly legacy: string; readonly lua: string } {
  const selector = `address:${windowAddress}`;

  if (targetAction === 'float') {
    return {
      legacy: `dispatch setfloating ${selector}`,
      lua: `dispatch hl.dsp.window.float({ action = "enable", window = "${selector}" })`,
    };
  }

  return {
    legacy: `dispatch pin ${selector}`,
    lua: `dispatch hl.dsp.window.pin({ action = "enable", window = "${selector}" })`,
  };
}

async function executeDispatchWithFallback(
  requestSender: HyprlandRequestFn,
  socketPath: string,
  variants: { readonly legacy: string; readonly lua: string },
): Promise<HyprlandDispatchReply> {
  const order: HyprlandGrammarFlavor[] = activeGrammarCache === 'lua' ? ['lua', 'legacy'] : ['legacy', 'lua'];

  for (const grammar of order) {
    const command = grammar === 'legacy' ? variants.legacy : variants.lua;
    const reply = await requestSender(socketPath, command);

    if (reply == null) {
      return 'failed';
    }

    const classification = classifyHyprlandDispatchReply(reply);

    if (classification === 'wrong-syntax') {
      continue;
    }

    activeGrammarCache = grammar;
    return classification;
  }

  return 'wrong-syntax';
}

export interface PromoteHudOnHyprlandOptions {
  readonly title: string;
  readonly attempts?: number;
  readonly delayMs?: number;
  readonly env?: NodeJS.ProcessEnv;
  readonly request?: HyprlandRequestFn;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly uid?: number;
}

/**
 * Float + pin the titled HUD window on Hyprland. Returns true only once
 * the window is floating and pinned (or already was); false when not on
 * Hyprland, when the client never appears, or when dispatch keeps failing.
 */
export async function promoteHudOnHyprland(options: PromoteHudOnHyprlandOptions): Promise<boolean> {
  const env = options.env ?? process.env;
  const uid = options.uid ?? process.getuid?.() ?? 0;
  const socketPath = hyprlandSocketPath(env, uid);

  if (!socketPath) {
    return false;
  }

  const sendRequest = options.request ?? hyprlandRequest;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const totalAttempts = options.attempts ?? MAX_PROMOTION_ATTEMPTS;
  const intervalMs = options.delayMs ?? RETRY_INTERVAL_MS;

  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    if (attempt > 0 && intervalMs > 0) {
      await sleep(intervalMs);
    }

    const clientsPayload = await sendRequest(socketPath, 'j/clients');

    if (!clientsPayload) {
      continue;
    }

    const client = parseHudHyprlandClient(clientsPayload, options.title);

    if (!client) {
      continue;
    }

    if (!client.floating) {
      const floatResult = await executeDispatchWithFallback(
        sendRequest,
        socketPath,
        hudOverlayCommands(client.address, 'float'),
      );
      if (floatResult !== 'ok') {
        continue;
      }
    }

    if (!client.pinned) {
      const pinResult = await executeDispatchWithFallback(
        sendRequest,
        socketPath,
        hudOverlayCommands(client.address, 'pin'),
      );
      if (pinResult !== 'ok') {
        continue;
      }
    }

    return true;
  }

  return false;
}
