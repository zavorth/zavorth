/**
 * CanvasEditorCodeHealService — orchestrates source-level self-repair of
 * the canvas editor artifact after a preview runtime failure (editor
 * mode). Mirrors the document-mode RuntimeAutoHealService contract:
 * Zod-at-boundary validation against the canonical telemetry schemas, a
 * defensively trimmed console tail and never-throws semantics.
 *
 * The repair request stays technology-AGNOSTIC by design: it carries the
 * structured failure facts (kind, message, sanitized origin, egress
 * target), the recent console tail, the artifact language token, the
 * current source and the mandatory output language — no language-specific
 * keywords or pattern heuristics are embedded anywhere. The concrete
 * adapter behind ICanvasCodeRepairPort renders these structured facts
 * into its own provider messages.
 */

import {
  CanvasConsoleEntrySchema,
  CanvasRuntimeErrorSchema,
  type CanvasConsoleEntry,
  type CanvasRuntimeError,
} from '../../infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { logger } from '../../../../../logger.js';

/** Number of recent console entries forwarded to the repair port (most recent last). */
const CONSOLE_TAIL_SIZE = 20;
/** Neutral language token used when the caller cannot resolve the artifact language. */
const DEFAULT_LANGUAGE_TOKEN = 'plaintext';

/** Provider-agnostic repair request handed to the code repair port. */
export interface CanvasCodeRepairRequest {
  /** Current source code of the failing artifact. */
  sourceCode: string;
  /** Language token of the artifact (preview registry vocabulary). */
  languageToken: string;
  /** Structured runtime failure captured by the telemetry bridge. */
  error: CanvasRuntimeError;
  /** Last 20 console entries, most recent last. */
  consoleTail: readonly CanvasConsoleEntry[];
  /** BCP-47 tag of the session language the repaired code must use. */
  outputLanguage: string;
}

/** Raw port outcome — 'ready' carries the repaired code, 'error' a reason. */
export interface CanvasCodeRepairOutcome {
  status: 'ready' | 'error';
  code?: string;
  message?: string;
}

/** Port implemented by concrete code-repair adapters. */
export interface ICanvasCodeRepairPort {
  repairCode(request: CanvasCodeRepairRequest): Promise<CanvasCodeRepairOutcome>;
}

/** Editor-mode heal input assembled by the presentation controller. */
export interface CanvasEditorCodeHealInput {
  /** Current source code of the failing artifact. */
  sourceCode: string;
  /** Language token of the artifact (preview registry vocabulary). */
  languageToken: string;
  /** Structured runtime failure captured by the telemetry bridge. */
  error: CanvasRuntimeError;
  /** Recent console activity (oldest first); only the last entries are used. */
  consoleEntries: readonly CanvasConsoleEntry[];
  /** BCP-47 tag of the session language the healed artifact must use. */
  outputLanguage: string;
}

/** Editor-mode heal result — 'healed' carries the repaired code. */
export interface CanvasEditorCodeHealResult {
  status: 'healed' | 'failed';
  code?: string;
  message?: string;
}

/**
 * Requests a source-level auto-heal for a failed canvas editor artifact.
 * Never throws: every failure path (invalid input, port exception, port
 * error outcome, outcome without usable code) resolves with status
 * 'failed' and a diagnostic message.
 */
export async function requestEditorCodeHeal(
  port: ICanvasCodeRepairPort,
  input: CanvasEditorCodeHealInput,
): Promise<CanvasEditorCodeHealResult> {
  if (!port || typeof port.repairCode !== 'function') {
    return { status: 'failed', message: 'editor code heal requires a code repair port' };
  }
  try {
    const sourceCode = readString(input?.sourceCode);
    if (sourceCode.trim().length === 0) {
      return { status: 'failed', message: 'editor code heal requires non-empty source code' };
    }
    const outputLanguage = readString(input?.outputLanguage).trim();
    if (outputLanguage.length === 0) {
      return { status: 'failed', message: 'editor code heal requires a non-empty outputLanguage (BCP-47 tag)' };
    }
    const errorParsed = CanvasRuntimeErrorSchema.safeParse(input?.error);
    if (!errorParsed.success) {
      return { status: 'failed', message: 'editor code heal input error is not a valid canvas runtime error' };
    }
    const languageToken = readString(input?.languageToken).trim();
    const request: CanvasCodeRepairRequest = {
      sourceCode,
      languageToken: languageToken.length > 0 ? languageToken : DEFAULT_LANGUAGE_TOKEN,
      error: errorParsed.data,
      consoleTail: collectConsoleTail(input?.consoleEntries),
      outputLanguage,
    };
    let outcome: CanvasCodeRepairOutcome;
    try {
      outcome = await port.repairCode(request);
    } catch (portError: unknown) {
      const reason = portError instanceof Error ? portError.message : String(portError);
      return { status: 'failed', message: `editor code heal port failed: ${reason}` };
    }
    return mapRepairOutcome(outcome);
  } catch (boundaryError: unknown) {
    // Malformed inputs must never throw out of the heal flow.
    const reason = boundaryError instanceof Error ? boundaryError.message : String(boundaryError);
    return { status: 'failed', message: `editor code heal failed: ${reason}` };
  }
}

/** Keeps the last CONSOLE_TAIL_SIZE schema-valid console entries (most recent last). */
function collectConsoleTail(
  entries: readonly CanvasConsoleEntry[] | undefined,
): readonly CanvasConsoleEntry[] {
  const valid: CanvasConsoleEntry[] = [];
  try {
    for (const candidate of entries ?? []) {
      const parsed = CanvasConsoleEntrySchema.safeParse(candidate);
      if (parsed.success) {
        valid.push(parsed.data);
      }
    }
  } catch {
    // A non-iterable consoleEntries value degrades to an empty tail.
    return [];
  }
  return valid.slice(-CONSOLE_TAIL_SIZE);
}

/** Maps a port outcome: 'ready' with non-empty code heals, anything else fails. */
function mapRepairOutcome(outcome: CanvasCodeRepairOutcome): CanvasEditorCodeHealResult {
  if (outcome?.status === 'ready' && typeof outcome.code === 'string' && outcome.code.trim().length > 0) {
    return { status: 'healed', code: outcome.code };
  }
  const message =
    typeof outcome?.message === 'string' && outcome.message.trim().length > 0
      ? outcome.message
      : 'code repair returned no usable code';
  return { status: 'failed', message };
}

/** Defensive string reader — non-string values degrade to the empty string. */
function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
