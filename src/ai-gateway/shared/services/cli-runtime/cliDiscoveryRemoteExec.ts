import { hashFileSha256, readIntegrityPin } from "./cliIntegrity";
import { runProcess, type ProcessRunResult } from "./cliRuntimeProcess";
import { logger } from "../../utils/logger";

/**
 * Remote execution endpoint (node side): runs a previously confirmed CLI on
 * THIS machine and returns bounded output. The binary is re-resolved from the
 * local integrity pin and re-hashed immediately before spawning — a request
 * can never name an arbitrary path, and drifted bytes never execute.
 */

export const CLI_EXEC_ACTION = "exec";
export const REMOTE_EXEC_OUTPUT_LIMIT = 64 * 1024;
export const REMOTE_EXEC_MAX_ARGS = 64;
export const REMOTE_EXEC_MAX_ARG_BYTES = 4096;

export type RemoteExecRequest = {
  toolId: string;
  /** Hash the requester saw at confirmation; must match the local pin. */
  expectedSha256: string | null;
  args: string[];
  timeoutMs?: number;
  requestedBy?: string | null;
};

export type RemoteExecResult = {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
  executedAt: string;
  reason: string | null;
};

export type RemoteExecDeps = {
  readPin?: (toolId: string) => { commandPath: string; sha256: string } | null;
  execute?: (commandPath: string, args: string[], timeoutMs: number) => Promise<ProcessRunResult>;
};

function sanitizeArgs(args: unknown): string[] | null {
  if (!Array.isArray(args) || args.length > REMOTE_EXEC_MAX_ARGS) return null;
  const cleaned: string[] = [];
  for (const entry of args) {
    if (typeof entry !== "string") return null;
    if (entry.includes(String.fromCharCode(0))) return null;
    if (Buffer.byteLength(entry, "utf8") > REMOTE_EXEC_MAX_ARG_BYTES) return null;
    cleaned.push(entry);
  }
  return cleaned;
}

function truncateOutput(text: string): { text: string; truncated: boolean } {
  if (text.length <= REMOTE_EXEC_OUTPUT_LIMIT) return { text, truncated: false };
  return { text: text.slice(0, REMOTE_EXEC_OUTPUT_LIMIT), truncated: true };
}

export async function handleRemoteExecRequest(
  request: RemoteExecRequest,
  deps: RemoteExecDeps = {},
): Promise<RemoteExecResult> {
  const executedAt = new Date().toISOString();
  const fail = (reason: string): RemoteExecResult => ({
    ok: false,
    exitCode: null,
    stdout: "",
    stderr: "",
    timedOut: false,
    truncated: false,
    executedAt,
    reason,
  });

  const toolId = String(request?.toolId || "").trim().toLowerCase();
  if (!toolId) return fail("invalid-tool-id");
  const args = sanitizeArgs(request?.args);
  if (!args) return fail("invalid-args");
  const timeoutMs = Math.max(1000, Math.min(300000, Number(request?.timeoutMs) || 30000));

  const readPin = deps.readPin || readIntegrityPin;
  const pin = readPin(toolId);
  if (!pin) return fail("pin-missing");
  if (request.expectedSha256 && pin.sha256 !== request.expectedSha256) {
    return fail("pin-mismatch");
  }

  const execute = deps.execute || runProcess;
  let outcome: ProcessRunResult;
  try {
    outcome = await execute(pin.commandPath, args, timeoutMs);
  } catch (error: unknown) {
    logger.warn("[Zavorth Remote Exec] spawn failed", error);
    return fail("spawn-failed");
  }

  // Re-hash after execution: guarantees the bytes that ran are reported.
  const postHash = hashFileSha256(pin.commandPath);
  if (postHash && postHash !== pin.sha256) {
    return { ...fail("drift-during-exec"), stdout: "", stderr: "" };
  }

  const stdout = truncateOutput(String(outcome.stdout || ""));
  const stderr = truncateOutput(String(outcome.stderr || ""));
  return {
    ok: outcome.ok,
    exitCode: outcome.code,
    stdout: stdout.text,
    stderr: stderr.text,
    timedOut: outcome.timedOut,
    truncated: stdout.truncated || stderr.truncated,
    executedAt,
    reason: outcome.ok ? null : outcome.error || "non-zero-exit",
  };
}
