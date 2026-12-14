import type { IHarnessApprovalPort } from '../HarnessReflectionPorts.js';
import type { HarnessComponentRef } from '../types.js';
import {
  isHeadlessApprovalTransport,
  type ApprovalTransportKind,
} from '../../../governance/infrastructure/approvals/ApprovalTransportCapability.js';

export type HarnessApprovalScope = 'once' | 'session' | 'workspace' | 'persistent';

export interface PermissionHarnessApprovalOptions {
  readonly createRequest: (input: {
    readonly executor: string;
    readonly kind: string;
    readonly scope: HarnessApprovalScope;
    readonly reason: string;
    readonly requestedValue: string;
  }) => Promise<{ readonly permission_id: string }>;
  readonly getRequest: (permissionId: string) => Promise<{
    readonly status: 'pending' | 'approved' | 'rejected' | 'expired';
  } | undefined>;
  readonly timeoutMs?: number;
  readonly pollIntervalMs?: number;
  /**
   * How long an approval lasts. Defaults to 'session': the user approves
   * once per conversation, not once per invocation, so repeated full-mode
   * evaluations inside one conversation do not re-prompt.
   */
  readonly defaultScope?: HarnessApprovalScope;
  readonly transportKind?: ApprovalTransportKind;
}

/**
 * Wires full-mode budget approval into the existing permission governance
 * system: creates a permission request and polls it to resolution. Never
 * invents a decision — pending/timeout/expired are surfaced as denial.
 */
export class PermissionHarnessApproval implements IHarnessApprovalPort {
  private readonly options: Required<Pick<PermissionHarnessApprovalOptions, 'timeoutMs' | 'pollIntervalMs' | 'defaultScope'>>
    & Omit<PermissionHarnessApprovalOptions, 'timeoutMs' | 'pollIntervalMs' | 'defaultScope'>;

  constructor(options: PermissionHarnessApprovalOptions) {
    this.options = {
      ...options,
      timeoutMs: options.timeoutMs ?? 5 * 60 * 1000,
      pollIntervalMs: options.pollIntervalMs ?? 2000,
      defaultScope: options.defaultScope ?? 'session',
    };
  }

  public async requestBudgetApproval(input: {
    readonly component: HarnessComponentRef;
    readonly caseSummary: string;
    readonly reason: string;
  }): Promise<'approved' | 'denied'> {
    if (this.options.transportKind && isHeadlessApprovalTransport(this.options.transportKind)) {
      return 'denied';
    }
    const request = await this.options.createRequest({
      executor: 'main',
      kind: 'service_access',
      scope: this.options.defaultScope,
      requestedValue: `harness_reflection:${input.component.kind}:${input.component.id}`,
      reason: `${input.reason} (case: ${input.caseSummary})`,
    });

    const deadline = Date.now() + this.options.timeoutMs;
    for (;;) {
      const current = await this.options.getRequest(request.permission_id);
      if (!current) {
        throw new Error(`Harness reflection approval request disappeared: ${request.permission_id}`);
      }
      if (current.status === 'approved') {
        return 'approved';
      }
      if (current.status === 'rejected' || current.status === 'expired') {
        return 'denied';
      }
      if (Date.now() >= deadline) {
        return 'denied';
      }
      await delay(this.options.pollIntervalMs);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
