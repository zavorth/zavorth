import { ZavorthPublicError } from '../../../../contracts/public/errors.js';

export class SandboxPortExhaustionException extends ZavorthPublicError {
  public readonly startPort: number;
  public readonly endPort: number;
  public readonly host: string;

  public constructor(startPort: number, endPort: number, host = '127.0.0.1') {
    super(
      503,
      'SANDBOX_PORT_EXHAUSTION',
      `All sandbox ports in range ${startPort}-${endPort} on host ${host} are currently occupied or unavailable.`,
      [
        {
          code: 'PORT_RANGE_EXHAUSTED',
          message: `Active port probe failed to bind on any port between ${startPort} and ${endPort}.`,
          target: `${host}:${startPort}-${endPort}`,
        },
      ],
    );
    this.name = 'SandboxPortExhaustionException';
    this.startPort = startPort;
    this.endPort = endPort;
    this.host = host;
  }
}

/**
 * Raised when the isolation level required by policy cannot be provided.
 *
 * This is intentionally not a fallback signal. Callers must fail closed and
 * surface the missing sandbox rather than silently running weaker isolation.
 */
export class SandboxUnavailableException extends ZavorthPublicError {
  public readonly requestedLevel: string;
  public readonly attemptedLevels: string[];

  public constructor(input: {
    requestedLevel: string;
    attemptedLevels: string[];
    detail?: string;
  }) {
    const attempted = input.attemptedLevels.length > 0
      ? input.attemptedLevels.join(', ')
      : 'none';
    super(
      503,
      'SANDBOX_UNAVAILABLE',
      input.detail
        || `Required sandbox isolation '${input.requestedLevel}' is unavailable (attempted: ${attempted}).`,
      [
        {
          code: 'SANDBOX_UNAVAILABLE',
          message: `No runtime satisfied isolation '${input.requestedLevel}'.`,
          target: input.requestedLevel,
        },
      ],
    );
    this.name = 'SandboxUnavailableException';
    this.requestedLevel = input.requestedLevel;
    this.attemptedLevels = [...input.attemptedLevels];
  }
}

export class SandboxPolicyViolationException extends ZavorthPublicError {
  public readonly violationReason: string;

  public constructor(violationReason: string, target?: string) {
    super(
      403,
      'SANDBOX_POLICY_VIOLATION',
      `Sandbox serve request rejected by policy: ${violationReason}`,
      [
        {
          code: 'POLICY_REJECTED',
          message: violationReason,
          target,
        },
      ],
    );
    this.name = 'SandboxPolicyViolationException';
    this.violationReason = violationReason;
  }
}

export class SandboxProcessTerminationException extends ZavorthPublicError {
  public readonly pid: number | null;

  public constructor(message: string, pid: number | null = null) {
    super(
      500,
      'SANDBOX_PROCESS_TERMINATION_ERROR',
      message,
      pid !== null
        ? [
            {
              code: 'PROCESS_KILL_FAILED',
              message,
              target: String(pid),
            },
          ]
        : undefined,
    );
    this.name = 'SandboxProcessTerminationException';
    this.pid = pid;
  }
}
