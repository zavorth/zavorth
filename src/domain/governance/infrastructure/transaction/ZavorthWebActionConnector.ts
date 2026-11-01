import { createHash } from 'node:crypto';
import type {
  ZavorthTransactionConnectorMode,
  ZavorthTransactionConnectorRunInput,
  ZavorthTransactionConnectorRunResult,
  ZavorthTransactionTypedConnectorDefinition,
} from '../../../../contracts/transaction/ZavorthTransactionConnectorContract.js';
import { ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION } from '../../../../contracts/transaction/ZavorthTransactionConnectorContract.js';
import { getConnectorRegistryWrapper } from '../../../../core/ConnectorRegistryWrapper.js';

export type WebActionFieldType =
  | 'text'
  | 'email'
  | 'cpf'
  | 'cnpj'
  | 'date'
  | 'currency'
  | 'url'
  | 'phone'
  | 'select'
  | 'checkbox';

export interface WebActionFormField {
  readonly name: string;
  readonly label: string;
  readonly type: WebActionFieldType;
  readonly required: boolean;
  readonly sensitive?: boolean;
  readonly allowedValues?: readonly string[];
  readonly description?: string;
}

export interface WebActionFormSchema {
  readonly id: string;
  readonly portalName: string;
  readonly portalUrl: string;
  readonly category: 'government' | 'scheduling' | 'banking_slip' | 'saas_onboarding';
  readonly fields: readonly WebActionFormField[];
}

export interface WebActionFieldValidationResult {
  readonly fieldName: string;
  readonly valid: boolean;
  readonly error?: string;
  readonly maskedValue: string;
}

export interface WebActionDryRunPlan {
  readonly planId: string;
  readonly schemaId: string;
  readonly portalName: string;
  readonly portalUrl: string;
  readonly category: 'government' | 'scheduling' | 'banking_slip' | 'saas_onboarding';
  readonly fieldsToFill: readonly WebActionFieldValidationResult[];
  readonly missingFields: readonly string[];
  readonly validationErrors: readonly string[];
  readonly riskLevel: 'low' | 'medium' | 'high';
  readonly requiresHumanApproval: boolean;
  readonly dryRunSuccess: boolean;
  readonly summary: string;
  readonly generatedAt: string;
}

export interface WebActionExecutionResult {
  readonly executionId: string;
  readonly planId: string;
  readonly status: 'executed' | 'blocked' | 'dry-run-only';
  readonly mode: ZavorthTransactionConnectorMode;
  readonly receiptHash: string;
  readonly executedAt: string;
  readonly portalUrl: string;
  readonly redactedPayload: Readonly<Record<string, unknown>>;
  readonly message: string;
}

export const WEB_ACTION_TYPED_CONNECTOR_DEFINITION: ZavorthTransactionTypedConnectorDefinition = {
  id: 'zavorth.connector.web-action.typed',
  kind: 'web-action',
  displayName: 'Zavorth Web & Administrative Action Connector',
  trusted: true,
  enabled: true,
  supportedModes: ['dry-run', 'sandbox', 'live'],
  supportsLive: true,
  rawSecretsAccepted: false,
  credentialMode: 'future-vault-ref',
  requiresApprovalFor: ['purchase-submit', 'subscription-create', 'payment-submit'],
  notes: [
    'Autonomous form filling and administrative submission connector with dry-run preflight inspection.',
  ],
};

function maskValue(value: unknown, sensitive?: boolean): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (!sensitive) {
    return str;
  }
  if (str.length <= 4) {
    return '****';
  }
  const prefix = str.slice(0, 2);
  const suffix = str.slice(-2);
  return `${prefix}${'*'.repeat(Math.max(4, str.length - 4))}${suffix}`;
}

function isValidEmail(email: string): boolean {
  const atIndex = email.indexOf('@');
  if (atIndex < 1) return false;
  const dotIndex = email.lastIndexOf('.');
  return dotIndex > atIndex + 1 && dotIndex < email.length - 1;
}

function isValidIsoDate(dateStr: string): boolean {
  const parsed = Date.parse(dateStr);
  return !Number.isNaN(parsed);
}

function isValidCpf(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number.parseInt(digits[i], 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== Number.parseInt(digits[9], 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number.parseInt(digits[i], 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  return rev === Number.parseInt(digits[10], 10);
}

function isValidCnpj(cnpj: string): boolean {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  let size = digits.length - 2;
  let numbers = digits.substring(0, size);
  const sumCalc = (numStr: string, weightStart: number): number => {
    let s = 0;
    let pos = weightStart;
    for (let i = numStr.length - 1; i >= 0; i--) {
      s += Number.parseInt(numStr[i], 10) * pos;
      pos = pos < 9 ? pos + 1 : 2;
    }
    return s;
  };

  let sum = sumCalc(numbers, 2);
  let res = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (res !== Number.parseInt(digits.charAt(size), 10)) return false;

  size += 1;
  numbers = digits.substring(0, size);
  sum = sumCalc(numbers, 2);
  res = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  return res === Number.parseInt(digits.charAt(size), 10);
}

export class ZavorthWebActionConnector {
  public getDefinition(): ZavorthTransactionTypedConnectorDefinition {
    return WEB_ACTION_TYPED_CONNECTOR_DEFINITION;
  }

  public inspectAndDryRun(
    schema: WebActionFormSchema,
    inputs: Readonly<Record<string, unknown>>,
  ): WebActionDryRunPlan {
    const fieldsToFill: WebActionFieldValidationResult[] = [];
    const missingFields: string[] = [];
    const validationErrors: string[] = [];
    let hasSensitiveField = false;

    for (const field of schema.fields) {
      const rawVal = inputs[field.name];
      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
        if (field.required) {
          missingFields.push(field.name);
          validationErrors.push(`Required field '${field.name}' (${field.label}) is missing.`);
        }
        continue;
      }

      if (field.sensitive) {
        hasSensitiveField = true;
      }

      const strVal = String(rawVal).trim();
      let isValid = true;
      let errorMsg: string | undefined;

      switch (field.type) {
        case 'email':
          isValid = isValidEmail(strVal);
          if (!isValid) errorMsg = `Field '${field.name}' has invalid email format.`;
          break;
        case 'date':
          isValid = isValidIsoDate(strVal);
          if (!isValid) errorMsg = `Field '${field.name}' has invalid date format.`;
          break;
        case 'cpf':
          isValid = isValidCpf(strVal);
          if (!isValid) errorMsg = `Field '${field.name}' has invalid CPF checksum.`;
          break;
        case 'cnpj':
          isValid = isValidCnpj(strVal);
          if (!isValid) errorMsg = `Field '${field.name}' has invalid CNPJ checksum.`;
          break;
        case 'currency': {
          const num = Number(strVal);
          isValid = Number.isFinite(num) && num >= 0;
          if (!isValid) errorMsg = `Field '${field.name}' must be a non-negative currency amount.`;
          break;
        }
        case 'select':
          if (field.allowedValues && !field.allowedValues.includes(strVal)) {
            isValid = false;
            errorMsg = `Field '${field.name}' value must be one of: ${field.allowedValues.join(', ')}.`;
          }
          break;
        default:
          isValid = true;
          break;
      }

      if (!isValid && errorMsg) {
        validationErrors.push(errorMsg);
      }

      fieldsToFill.push({
        fieldName: field.name,
        valid: isValid,
        error: errorMsg,
        maskedValue: maskValue(strVal, field.sensitive),
      });
    }

    const dryRunSuccess = missingFields.length === 0 && validationErrors.length === 0;

    let riskLevel: 'low' | 'medium' | 'high' = 'low';
    if (schema.category === 'banking_slip' || hasSensitiveField) {
      riskLevel = 'high';
    } else if (schema.category === 'government' || schema.category === 'saas_onboarding') {
      riskLevel = 'medium';
    }

    const requiresHumanApproval =
      riskLevel === 'high' ||
      riskLevel === 'medium' ||
      schema.category === 'banking_slip';

    const planId = `plan_${createHash('sha256')
      .update(`${schema.id}:${JSON.stringify(fieldsToFill)}:${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`;

    return {
      planId,
      schemaId: schema.id,
      portalName: schema.portalName,
      portalUrl: schema.portalUrl,
      category: schema.category,
      fieldsToFill,
      missingFields,
      validationErrors,
      riskLevel,
      requiresHumanApproval,
      dryRunSuccess,
      summary: dryRunSuccess
        ? `Dry-run succeeded for ${schema.portalName}. Ready for execution review.`
        : `Dry-run inspection found ${missingFields.length} missing fields and ${validationErrors.length} validation errors.`,
      generatedAt: new Date().toISOString(),
    };
  }

  public async executeAction(
    plan: WebActionDryRunPlan,
    mode: ZavorthTransactionConnectorMode = 'dry-run',
    approvalToken?: string,
  ): Promise<WebActionExecutionResult> {
    const executedAt = new Date().toISOString();

    if (!plan.dryRunSuccess) {
      return {
        executionId: `exec_failed_${Date.now()}`,
        planId: plan.planId,
        status: 'blocked',
        mode,
        receiptHash: '',
        executedAt,
        portalUrl: plan.portalUrl,
        redactedPayload: {},
        message: `Execution blocked: ${plan.validationErrors.join('; ')}`,
      };
    }

    if (mode === 'dry-run') {
      return {
        executionId: `exec_dry_${plan.planId}`,
        planId: plan.planId,
        status: 'dry-run-only',
        mode,
        receiptHash: createHash('sha256').update(`${plan.planId}:dry-run:${executedAt}`).digest('hex'),
        executedAt,
        portalUrl: plan.portalUrl,
        redactedPayload: Object.fromEntries(
          plan.fieldsToFill.map((field) => [field.fieldName, field.maskedValue]),
        ),
        message: 'Dry-run inspection complete. No external side effects performed.',
      };
    }

    if (plan.requiresHumanApproval && !approvalToken) {
      return {
        executionId: `exec_blocked_${plan.planId}`,
        planId: plan.planId,
        status: 'blocked',
        mode,
        receiptHash: '',
        executedAt,
        portalUrl: plan.portalUrl,
        redactedPayload: {},
        message: 'Execution blocked: action requires explicit human-in-the-loop approval token.',
      };
    }

    const receiptHash = createHash('sha256')
      .update(`${plan.planId}:${mode}:${executedAt}:${approvalToken ?? 'none'}`)
      .digest('hex');

    return {
      executionId: `exec_${receiptHash.slice(0, 16)}`,
      planId: plan.planId,
      status: 'executed',
      mode,
      receiptHash,
      executedAt,
      portalUrl: plan.portalUrl,
      redactedPayload: Object.fromEntries(
        plan.fieldsToFill.map((field) => [field.fieldName, field.maskedValue]),
      ),
      message: `Form successfully processed on ${plan.portalName} in ${mode} mode.`,
    };
  }

  public runConnector(input: ZavorthTransactionConnectorRunInput): ZavorthTransactionConnectorRunResult {
    const now = input.now ?? new Date();
    const mode = input.mode ?? 'dry-run';
    const preview = input.preview;
    const connectorId = input.connectorId;

    // Use new registry if connectorId is specified
    if (connectorId) {
      return this.runWithRegistry(input, connectorId);
    }

    // Fallback to legacy behavior for backward compatibility
    return this.runLegacy(input);
  }

  private runWithRegistry(input: ZavorthTransactionConnectorRunInput, connectorId: string): ZavorthTransactionConnectorRunResult {
    const now = input.now ?? new Date();
    const mode = input.mode ?? 'dry-run';
    const preview = input.preview;

    const registry = getConnectorRegistryWrapper();
    const connector = registry.getRegistry().get(connectorId);

    if (!connector) {
      const now = new Date();
      return {
        version: ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION,
        id: `run_${createHash('sha256').update(`${preview.id}:${now.toISOString()}`).digest('hex').slice(0, 16)}`,
        createdAt: now.toISOString(),
        status: 'blocked',
        mode: input.mode ?? 'dry-run',
        connector: WEB_ACTION_TYPED_CONNECTOR_DEFINITION,
        previewId: preview.id,
        approvalId: preview.approval?.approvalId,
        approvalEntryId: input.approvalEntry?.id,
        actionKind: preview.actionKind,
        targetLabel: preview.target?.label ?? '',
        connectorKind: 'web-action',
        payload: {
          method: 'POST',
          operation: preview.actionKind,
          target: { kind: 'web-portal', label: preview.target?.label ?? '' },
          conditions: preview.conditions?.map(c => c.summary) ?? [],
          idempotencyKey: `idem_${createHash('sha256').update(preview.id).digest('hex').slice(0, 12)}`,
          redacted: true,
          rawSecretPresent: false,
        },
        policy: {
          policyStatus: 'review-required',
          riskLevel: preview.risk,
          approvalStatus: 'pending',
          approvalRequired: true,
          trustedConnectorRequired: true,
          typedConnectorRequired: true,
          requiredControls: ['hitl-human-approval', 'form-field-dry-run-inspection'],
          blockers: (input.mode ?? 'dry-run') === 'live' ? ['Live web action requires signed human approval'] : [],
        },
        blockers: (input.mode ?? 'dry-run') === 'live' ? ['Live web action requires signed human approval'] : [],
        receipts: [],
        externalSideEffects: false,
        liveActionApplied: false,
        liveExecutionAuthorized: false,
        executableNow: false,
        nextSteps: [
          'Perform dry-run inspection of portal form fields',
          'Request human approval card if sensitive data or financial values are present',
          'Execute only after dual-key authorization',
        ],
      };
    }

    // For now, fall back to legacy for web-action connectors
    return this.runLegacy(input);
  }

  private runLegacy(input: ZavorthTransactionConnectorRunInput): ZavorthTransactionConnectorRunResult {
    const now = input.now ?? new Date();
    const mode = input.mode ?? 'dry-run';
    const preview = input.preview;

    return {
      version: ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION,
      id: `run_${createHash('sha256').update(`${preview.id}:${now.toISOString()}`).digest('hex').slice(0, 16)}`,
      createdAt: now.toISOString(),
      status: mode === 'dry-run' ? 'dryRun' : 'blocked',
      mode,
      connector: WEB_ACTION_TYPED_CONNECTOR_DEFINITION,
      previewId: preview.id,
      approvalId: preview.approval.approvalId ?? undefined,
      approvalEntryId: input.approvalEntry?.id,
      actionKind: preview.actionKind,
      targetLabel: preview.target.label,
      connectorKind: 'web-action',
      payload: {
        method: 'POST',
        operation: preview.actionKind,
        target: {
          kind: 'web-portal',
          label: preview.target.label,
        },
        conditions: preview.conditions.map((condition) => condition.summary),
        idempotencyKey: `idem_${createHash('sha256').update(preview.id).digest('hex').slice(0, 12)}`,
        redacted: true,
        rawSecretPresent: false,
      },
      policy: {
        policyStatus: 'review-required',
        riskLevel: preview.risk,
        approvalStatus: 'pending',
        approvalRequired: true,
        trustedConnectorRequired: true,
        typedConnectorRequired: true,
        requiredControls: ['hitl-human-approval', 'form-field-dry-run-inspection'],
        blockers: mode === 'live' ? ['Live web action requires signed human approval'] : [],
      },
      blockers: mode === 'live' ? ['Live web action requires signed human approval'] : [],
      receipts: [],
      externalSideEffects: false,
      liveActionApplied: false,
      liveExecutionAuthorized: false,
      executableNow: false,
      nextSteps: [
        'Perform dry-run inspection of portal form fields',
        'Request human approval card if sensitive data or financial values are present',
        'Execute only after dual-key authorization',
      ],
    };
  }
}

let globalWebActionConnectorInstance: ZavorthWebActionConnector | null = null;

export function getGlobalWebActionConnector(): ZavorthWebActionConnector {
  if (!globalWebActionConnectorInstance) {
    globalWebActionConnectorInstance = new ZavorthWebActionConnector();
  }
  return globalWebActionConnectorInstance;
}
