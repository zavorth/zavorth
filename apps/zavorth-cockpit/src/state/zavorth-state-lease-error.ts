import { extractErrorCode, toErrorObject } from "@zavorth/normalization-core/error-coercion";
import { formatSqliteErrorCodeSuffix } from "../infra/sqlite-error-diagnostics.js";
import { formatStateLeaseLoss, type StateLeaseLoss } from "../shared/state-lease-loss.js";

/** Renewal diagnostics omit error prose, stacks, and database paths. */
export function formatLeaseRenewalError(error: unknown): string {
  const name = toErrorObject(error, "State lease renewal failed").name;
  const code = extractErrorCode(error);
  const safeCode = code && /^[A-Za-z0-9_-]{1,64}$/u.test(code) ? code : "unknown";
  return `errorName=${/^[A-Za-z][A-Za-z0-9_.]{0,63}$/u.test(name) ? name : "unknown"}, errorCode=${safeCode}${formatSqliteErrorCodeSuffix(error)}`;
}

export type ZavorthStateLeaseErrorCode =
  | "ZAVORTH_STATE_LEASE_INVALID_INPUT"
  | "ZAVORTH_STATE_LEASE_HELD"
  | "ZAVORTH_STATE_LEASE_ABORTED"
  | "ZAVORTH_STATE_LEASE_LOST"
  | "ZAVORTH_STATE_LEASE_STORAGE_FAILED";

type ZavorthStateLeaseAcquisitionFailure =
  | { kind: "held"; holder: { owner: string; epoch: number } }
  | { kind: "store-unavailable"; reason: "sqlite-busy" | "lifecycle-busy" | "storage-error" }
  | { kind: "aborted"; reason: "caller-signal"; elapsedMs: number };

export class ZavorthStateLeaseError extends Error {
  readonly code: ZavorthStateLeaseErrorCode;
  readonly loss?: StateLeaseLoss;

  constructor(
    message: string,
    options: { code: ZavorthStateLeaseErrorCode; cause?: unknown; loss?: StateLeaseLoss },
  ) {
    super(message, { cause: options.cause });
    this.name = "ZavorthStateLeaseError";
    this.code = options.code;
    this.loss = options.loss;
  }
}

export class ZavorthStateLeaseAcquisitionError extends ZavorthStateLeaseError {
  constructor(
    label: string,
    readonly outcome: ZavorthStateLeaseAcquisitionFailure,
    cause?: unknown,
  ) {
    super(
      outcome.kind === "held"
        ? `${label} is held by ${outcome.holder.owner} (lease epoch ${outcome.holder.epoch})`
        : outcome.kind === "aborted"
          ? `${label} acquisition was aborted after ${outcome.elapsedMs} ms by caller signal`
          : `failed to acquire ${label}: store unavailable (${outcome.reason})`,
      {
        code:
          outcome.kind === "held"
            ? "ZAVORTH_STATE_LEASE_HELD"
            : outcome.kind === "aborted"
              ? "ZAVORTH_STATE_LEASE_ABORTED"
              : "ZAVORTH_STATE_LEASE_STORAGE_FAILED",
        cause,
      },
    );
  }
}

export function toZavorthStateLeaseVerificationError(
  identity: { scope: string; key: string; leaseLabel?: string },
  error: unknown,
): ZavorthStateLeaseError {
  return error instanceof ZavorthStateLeaseError
    ? error
    : new ZavorthStateLeaseError(
        `failed to verify ${identity.leaseLabel ?? "state lease"} ${identity.scope}/${identity.key}`,
        { code: "ZAVORTH_STATE_LEASE_STORAGE_FAILED", cause: error },
      );
}

export function createZavorthStateLeaseError(
  code: ZavorthStateLeaseErrorCode,
  message: string,
  cause?: unknown,
  loss?: StateLeaseLoss,
): ZavorthStateLeaseError {
  return new ZavorthStateLeaseError(message, { code, cause, loss });
}

export function createZavorthStateLeaseLostError(
  identity: {
    scope: string;
    key: string;
    leaseLabel?: string;
    renewalTimer?: { dueAt?: number; lateByMs: number };
  },
  cause?: unknown,
  loss?: StateLeaseLoss,
): ZavorthStateLeaseError {
  const timer = identity.renewalTimer;
  const lateByMs = timer
    ? Math.max(timer.lateByMs, timer.dueAt === undefined ? 0 : Date.now() - timer.dueAt)
    : 0;
  const diagnostic =
    loss?.reason === "expired" && lateByMs > 0 ? { ...loss, renewalTimerLateByMs: lateByMs } : loss;
  return new ZavorthStateLeaseError(
    `${identity.leaseLabel ?? "state lease"} ${identity.scope}/${identity.key} was lost${diagnostic ? ` (${formatStateLeaseLoss(diagnostic)})` : ""}`,
    { code: "ZAVORTH_STATE_LEASE_LOST", cause, loss: diagnostic },
  );
}

export function createZavorthStateLeaseAbortError(
  signal: AbortSignal,
  label: string,
  leaseLabel: string,
): ZavorthStateLeaseError {
  return createZavorthStateLeaseError(
    "ZAVORTH_STATE_LEASE_ABORTED",
    `${leaseLabel} ${label} was aborted`,
    signal.reason,
  );
}

export function resolveZavorthStateLeaseOperationError(
  operationError: unknown,
  settledError: unknown,
  authorityError: unknown,
): unknown {
  if (!(authorityError instanceof Error)) {
    return settledError;
  }
  if (settledError !== operationError && authorityError instanceof ZavorthStateLeaseError) {
    // Nested owners retain the caller's authority code and all operation/drainage causes.
    const { code, message, loss } = authorityError;
    return createZavorthStateLeaseError(code, message, settledError, loss);
  }
  return authorityError;
}
