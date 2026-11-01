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

export class SandboxProcessRuntimeError extends Error {
  public readonly code: string;

  public constructor(code: string, message: string) {
    super(message);
    this.name = 'SandboxProcessRuntimeError';
    this.code = code;
    Object.setPrototypeOf(this, SandboxProcessRuntimeError.prototype);
  }
}
