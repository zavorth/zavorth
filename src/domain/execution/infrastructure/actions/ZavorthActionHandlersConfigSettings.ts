import {
  configSettingsSchemaForLlm,
  findConfigSetting,
  writeConfigSetting,
  CONFIG_SETTINGS_REGISTRY,
} from '../../../../shared/config/configSettings.js';
import { ConfigApprovalTokenStore } from '../../../../shared/config/configApprovalTokens.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

/** Lists every registered setting with its LLM-facing contract. */
export async function configSettingsListHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const settings = configSettingsSchemaForLlm();
  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'ok',
    summary: `${settings.length} conversationally-manageable settings registered.`,
    lines: settings.map((setting) => `- ${setting.id} [${setting.sensitivity}]: ${setting.acceptedValues}\n    ${setting.description}`),
    data: { settings, secretsSerialized: false },
  });
}

/**
 * Generic governed write. The LLM translates the operator's request into
 * { setting, value }; everything else (validation, sensitivity, audit,
 * external-change watch, metrics) happens in writeConfigSetting.
 */
export async function configSettingsSetHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const settingId = String(input.args.setting || input.args.settingId || input.args.key || '').trim();
  const value = input.args.value !== undefined ? input.args.value : input.args.mode;
  if (!settingId) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: 'Missing setting id.',
      lines: [
        'Usage: config.settings.set { setting, value }.',
        `Known settings: ${CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id).join(', ')}.`,
        'Use config.settings.list for the full contract of each setting.',
      ],
      data: { knownSettings: CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id) },
    });
  }

  const definition = findConfigSetting(settingId);
  if (!definition) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Unknown setting "${settingId}".`,
      lines: [`Known settings: ${CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id).join(', ')}.`],
      data: { knownSettings: CONFIG_SETTINGS_REGISTRY.map((entry) => entry.id) },
    });
  }

  const isConversation = input.sourceSurface === 'conversation' || input.sourceSurface === 'agent';
  let approvalTicketId: string | null = null;

  if (definition.sensitivity === 'sensitive' && isConversation && input.args.requestApprovalTicket === true) {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: input.root });
    const issued = tokens.issue({
      actionId: 'config.settings.set',
      scope: settingId,
      mode: String(value),
      field: settingId,
      requestedBy: input.actorId || null,
    });
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'approval_required',
      summary: `Approval ticket issued: ${issued.ticketId}. Awaiting the operator token.`,
      lines: [
        `The change (${settingId} = ${String(value)}) is prepared but NOT applied.`,
        `Out-of-band approval required: ticket ${issued.ticketId}, valid until ${issued.expiresAt}.`,
        'The operator reads the token from data/runtime/policy/config-approval-tokens.json and supplies it as confirmationToken.',
      ],
      data: { ticketId: issued.ticketId, expiresAt: issued.expiresAt, secretsSerialized: false },
    });
  }

  if (definition.sensitivity === 'sensitive' && isConversation) {
    const token = String(input.args.confirmationToken || '').trim();
    if (!token) {
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: `${settingId} is sensitive: conversational writes need out-of-band authorization.`,
        lines: [
          'Two ways to proceed:',
          '1. requestApprovalTicket: true — then the operator supplies the token as confirmationToken.',
          '2. zavorth config allow-agent-apply --ttl 30m — time-boxed agent-apply autonomy.',
        ],
        data: { settingId, sensitivity: definition.sensitivity },
      });
    }
    const tokens = new ConfigApprovalTokenStore({ projectRoot: input.root });
    const consumed = tokens.consume({
      token,
      actionId: 'config.settings.set',
      scope: settingId,
      mode: String(value),
      consumedBy: input.actorId || null,
    });
    if (consumed.ok === false) {
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: `Approval token rejected: ${consumed.rule}.`,
        lines: [consumed.reason, 'Issue a fresh ticket and have the operator supply the new token.'],
        data: { rejectedRule: consumed.rule },
      });
    }
    approvalTicketId = consumed.ticketId;
  }

  const outcome = writeConfigSetting({
    root: input.root,
    settingId,
    value,
    channel: isConversation ? 'conversation' : 'system',
    origin: isConversation ? 'agent' : 'operator',
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
    confirmationToken: approvalTicketId ? null : null,
    approvalTicketId,
  });

  if (!outcome.ok) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: outcome.status === 'invalid' ? 'blocked' : 'blocked',
      summary: outcome.reasons[0] || 'Setting write failed.',
      lines: outcome.reasons,
      data: { rule: outcome.rule, settingId: outcome.settingId },
    });
  }

  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied',
    summary: outcome.reasons[0] || `Setting applied: ${settingId}.`,
    lines: [
      ...outcome.reasons,
      ...(approvalTicketId ? [`Authorized by out-of-band approval ticket ${approvalTicketId}.`] : []),
      'Applies from the next run onward. Use config.audit to see it in the ledger.',
    ],
    data: {
      settingId: outcome.settingId,
      previousValue: outcome.previousValue,
      newValue: outcome.newValue,
      approvalTicketId,
      secretsSerialized: false,
    },
  });
}
