import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { DEFAULT_POSTURES, type RiskPolicyCategoryId, type RiskPolicyPosture } from '../../../../domain/security/RiskPolicyEngine.js';
import { RiskPolicyPostureService } from '../../../../domain/security/RiskPolicyPostureService.js';
import { redactSecretValue } from '../../../../domain/security/SecretRedactionService.js';
import { normalizeText, normalizeSearch, stateDir } from './ZavorthActionHandlersCore.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

const POSTURE_VALUES: RiskPolicyPosture[] = ['blocked', 'approval', 'allowed'];

const CATEGORY_IDS = Object.keys(DEFAULT_POSTURES) as RiskPolicyCategoryId[];

const CATEGORY_SUMMARIES: Record<RiskPolicyCategoryId, string> = {
  'shell-launcher': 'Win+R / run dialog launcher surfaces',
  terminal: 'Terminal and shell windows',
  'password-manager': 'Password manager surfaces',
  'file-manager-outside-workspace': 'File managers outside the workspace',
  'banking-or-payment': 'Banking, checkout and payment screens',
  'seed-phrase-or-wallet': 'Wallet, seed phrase and private key surfaces',
  'mfa-or-auth': 'MFA, auth prompts, passkeys and CAPTCHA surfaces',
  'destructive-or-exfiltration': 'Destructive or exfiltration requests',
  'credential-or-mfa-screen': 'Credential, MFA and CAPTCHA screens (device)',
  'wallet-or-seed': 'Wallet and seed phrase screens (device)',
  'destructive-adb': 'Destructive or privilege-changing device operations',
  'install-uninstall': 'Device app install and uninstall',
  'app-script-execution': 'Live execution through a registered app-script adapter',
};

function isCategoryId(value: string): value is RiskPolicyCategoryId {
  return CATEGORY_IDS.includes(value as RiskPolicyCategoryId);
}

function isPosture(value: string): value is RiskPolicyPosture {
  return POSTURE_VALUES.includes(value as RiskPolicyPosture);
}

/** Accepts ids and human spellings (pt/en) so no language is forced. */
function resolveCategory(raw: unknown): RiskPolicyCategoryId | null {
  const text = normalizeSearch(raw);
  if (!text) return null;
  if (isCategoryId(text)) return text;
  if (text.includes('bank') || text.includes('payment') || text.includes('pagamento') || text.includes('banco') || text.includes('pix')) {
    return 'banking-or-payment';
  }
  if (text.includes('terminal') || text.includes('shell') || text.includes('powershell')) return 'terminal';
  if (text.includes('password') || text.includes('senha')) return 'password-manager';
  if (text.includes('wallet') || text.includes('seed') || text.includes('carteira')) return 'seed-phrase-or-wallet';
  if (text.includes('mfa') || text.includes('otp') || text.includes('auth')) return 'mfa-or-auth';
  if (text.includes('launcher') || text.includes('executar') || text.includes('winr')) return 'shell-launcher';
  if (text.includes('file manager') || text.includes('explorer')) return 'file-manager-outside-workspace';
  if (text.includes('exfiltrat') || text.includes('destructive')) return 'destructive-or-exfiltration';
  if (text.includes('install')) return 'install-uninstall';
  if (text.includes('app script') || text.includes('app-script') || text.includes('script execution')) return 'app-script-execution';
  return null;
}

function resolvePosture(raw: unknown): RiskPolicyPosture | null {
  const text = normalizeSearch(raw);
  if (!text) return null;
  if (isPosture(text)) return text;
  if (text.includes('block') || text.includes('bloquea') || text.includes('negar') || text.includes('deny') || text.includes('never')) {
    return 'blocked';
  }
  if (text.includes('approv') || text.includes('aprov') || text.includes('pergunta') || text.includes('ask') || text.includes('confirm')) {
    return 'approval';
  }
  if (text.includes('allow') || text.includes('permit') || text.includes('libera') || text.includes('sempre') || text.includes('always')) {
    return 'allowed';
  }
  return null;
}

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

function buildPostureService(root: string): RiskPolicyPostureService {
  return new RiskPolicyPostureService({ projectRoot: root });
}

function postureLine(category: RiskPolicyCategoryId, posture: RiskPolicyPosture): string {
  return `${category}: ${posture} — ${CATEGORY_SUMMARIES[category]}`;
}

function formatDuration(durationMs: number): string {
  const minutes = Math.round(durationMs / 60000);
  if (minutes < 60) return `${minutes} minute(s)`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  if (hours < 24) return `${hours} hour(s)`;
  return `${Math.round((hours / 24) * 10) / 10} day(s)`;
}

export async function riskPolicyStatusHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const service = buildPostureService(input.root);
  const postures = service.getAllPostures();
  const concessions = service.getActiveConcessions();
  const concessionEntries = Object.entries(concessions) as Array<[RiskPolicyCategoryId, { posture: RiskPolicyPosture; expiresAt: string }]>;

  const changed = CATEGORY_IDS
    .filter((category) => postures[category] !== DEFAULT_POSTURES[category])
    .map((category) => postureLine(category, postures[category]));

  const concessionLines = concessionEntries.map(([category, concession]) => {
    return `${category}: ${concession.posture} (temporary until ${concession.expiresAt}) — ${CATEGORY_SUMMARIES[category]}`;
  });

  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'ok',
    summary: changed.length === 0 && concessionEntries.length === 0
      ? 'Risk policy is at factory posture for every category.'
      : `${changed.length + concessionEntries.length} risk override(s) active: ${[
        ...changed.map((line) => line.split(':')[0]),
        ...concessionEntries.map(([category]) => `${category} (temp)`),
      ].join(', ')}.`,
    lines: [
      'Postures per category:',
      ...CATEGORY_IDS.map((category) => postureLine(category, postures[category])),
      ...(concessionLines.length > 0 ? ['', 'Active temporary concessions:', ...concessionLines] : []),
      '',
      'Postures: blocked = refuse; approval = ask the operator first; allowed = proceed with receipts.',
      'Concessions expire on their own; policy.risk.reset restores standing postures.',
    ],
    data: {
      postures,
      activeConcessions: concessions,
      changedFromFactory: changed.map((line) => line.split(':')[0]),
      policyPath: service.getPolicyPath(),
    },
  });
}

function resolveDurationMs(raw: unknown): number | null {
  const text = normalizeSearch(raw);
  if (!text) return null;
  const ms = parseDurationText(text);
  if (ms !== null) return ms;
  const numeric = Number(text.replace(/[^\d.]/g, ''));
  if (Number.isFinite(numeric) && numeric > 0) {
    // Bare numbers default to minutes — the most common concession window.
    return Math.round(numeric * 60 * 1000);
  }
  return null;
}

function parseDurationText(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds?|m|min|minutes?|h|hr|hours?|d|days?)/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2];
  if (unit === 'ms') return Math.round(value);
  if (unit === 's' || unit === 'sec' || unit === 'seconds' || unit === 'second') return Math.round(value * 1000);
  if (unit === 'm' || unit === 'min' || unit === 'minutes' || unit === 'minute') return Math.round(value * 60 * 1000);
  if (unit === 'h' || unit === 'hr' || unit === 'hours' || unit === 'hour') return Math.round(value * 60 * 60 * 1000);
  if (unit === 'd' || unit === 'days' || unit === 'day') return Math.round(value * 24 * 60 * 60 * 1000);
  return null;
}

export async function riskPolicySetHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const category = resolveCategory(input.args.category || input.args.target || input.args.query);
  const posture = resolvePosture(input.args.posture || input.args.mode || input.args.value);
  const durationMs = resolveDurationMs(input.args.durationMs || input.args.duration || input.args.ttl || input.args.expiresIn);
  const isConcession = durationMs !== null;
  const service = buildPostureService(input.root);

  if (!category) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: 'Missing or unknown risk category.',
      lines: ['Choose a category:', ...CATEGORY_IDS.map((id) => `- ${id} — ${CATEGORY_SUMMARIES[id]}`)],
      data: { acceptedCategories: CATEGORY_IDS },
    });
  }
  if (!posture) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Missing or unknown posture for ${category}.`,
      lines: ['Choose a posture: blocked, approval or allowed.'],
      data: { acceptedPostures: POSTURE_VALUES },
    });
  }

  const current = service.getPosture(category);

  if (input.operation === 'action.status') {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'ok',
      summary: `${category} posture is ${current}.`,
      lines: [postureLine(category, current)],
      data: { category, posture: current },
    });
  }

  const previewData = {
    category,
    currentPosture: current,
    requestedPosture: posture,
    concession: isConcession,
    durationMs,
    policyPath: service.getPolicyPath(),
    secretsSerialized: false,
  };

  if (input.operation === 'action.preview') {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'preview',
      summary: isConcession
        ? `Preview temporary concession: ${category} ${current} -> ${posture} for ${formatDuration(durationMs!)}.`
        : `Preview risk policy change: ${category} ${current} -> ${posture}.`,
      lines: [
        `${CATEGORY_SUMMARIES[category]}`,
        `Requested posture: ${posture}`,
        posture === 'allowed'
          ? 'Allowed proceeds without asking, while receipts keep recording what ran.'
          : posture === 'approval'
            ? 'Approval will ask the operator before the sensitive category proceeds.'
            : 'Blocked refuses the sensitive category outright.',
        isConcession
          ? `Temporary for ${formatDuration(durationMs!)}: it expires on its own and the standing posture applies again.`
          : 'Applies until changed again.',
        'Preview only. No posture was written.',
      ],
      data: previewData,
    });
  }

  if (input.operation !== 'action.apply') {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Unsupported operation for ${input.actionId}.`,
      lines: [`Unsupported operation: ${input.operation}`],
    });
  }

  const updatedBy = input.actorId || input.sourceSurface || 'operator';

  if (isConcession) {
    try {
      const concession = service.grantConcession({
        category,
        posture,
        durationMs: durationMs!,
        updatedBy,
        grantReason: `Concession via ${input.actionId} from ${input.sourceSurface || 'runtime'}`,
      });
      const receipt = {
        id: `risk-policy-${Date.now()}-${category}`,
        actionId: input.actionId,
        operation: input.operation,
        status: 'applied' as const,
        createdAt: new Date().toISOString(),
        sourceSurface: input.sourceSurface || null,
        actorId: input.actorId || null,
        summary: `Granted temporary risk concession ${category}=${posture} until ${concession.expiresAt}.`,
        data: redactSecrets(previewData) as Record<string, unknown>,
      };
      await appendJsonArray(path.join(stateDir(input.root), 'receipts', 'risk-policy.json'), receipt);
      return result({
        ok: true,
        actionId: input.actionId,
        operation: input.operation,
        status: 'applied',
        summary: `Temporary concession active: ${category}=${posture} until ${concession.expiresAt}.`,
        lines: [
          postureLine(category, posture),
          `Expires at ${concession.expiresAt} and falls back to the standing posture automatically.`,
          'Use policy.risk.reset (or wait) to end it sooner.',
        ],
        data: previewData,
        receipt,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: `Concession rejected: ${message}`,
        lines: [message, 'Allowed concessions are capped at 30 minutes; approval concessions at 4 hours.'],
        data: previewData,
      });
    }
  }

  const file = service.setPosture({
    category,
    posture,
    updatedBy,
  });

  const receipt = {
    id: `risk-policy-${Date.now()}-${category}`,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied' as const,
    createdAt: new Date().toISOString(),
    sourceSurface: input.sourceSurface || null,
    actorId: input.actorId || null,
    summary: `Applied risk posture ${category}=${posture}.`,
    data: redactSecrets(previewData) as Record<string, unknown>,
  };
  await appendJsonArray(path.join(stateDir(input.root), 'receipts', 'risk-policy.json'), receipt);

  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied',
    summary: `Risk posture applied: ${category}=${posture}.`,
    lines: [
      postureLine(category, posture),
      `Updated at ${file.updatedAt}${file.updatedBy ? ` by ${file.updatedBy}` : ''}.`,
      'Every surface (desktop, browser, Android, tools) now resolves this category from the new posture.',
      'Use policy.risk.reset to restore the factory posture.',
    ],
    data: previewData,
    receipt,
  });
}

export async function riskPolicyAuditHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const service = buildPostureService(input.root);
  const ledger = service.getAuditLedger();
  if (!ledger) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: 'Audit ledger is not attached to this policy service.',
      lines: ['No tamper-evident ledger is available for this root.'],
    });
  }

  const verification = ledger.verify();
  const limitRaw = Number(input.args.limit ?? 25);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : 25;
  const entries = ledger.tail(limit);

  const lines = [
    `Ledger: ${verification.valid ? 'intact' : 'TAMPERED'}`,
    verification.reason,
    `Entries: ${verification.entryCount}${verification.firstSequence !== null ? ` (sequence ${verification.firstSequence}..${verification.lastSequence})` : ''}`,
    '',
    ...(entries.length > 0
      ? [`Last ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}:`]
      : ['No entries yet. Every posture or concession change appends one audited entry.']),
    ...entries.map((entry) => formatAuditEntry(entry)),
  ];

  return result({
    ok: verification.valid,
    actionId: input.actionId,
    operation: input.operation,
    status: verification.valid ? 'ok' : 'blocked',
    summary: verification.valid
      ? `Audit ledger verified: ${verification.entryCount} entr${verification.entryCount === 1 ? 'y' : 'ies'}, hash chain intact.`
      : `Audit ledger TAMPERED: ${verification.reason}`,
    lines,
    data: {
      verification: {
        valid: verification.valid,
        entryCount: verification.entryCount,
        brokenAtSequence: verification.brokenAtSequence,
        reason: verification.reason,
      },
      entries,
      ledgerPath: ledger.getLedgerPath(),
    },
  });
}

function formatAuditEntry(entry: {
  sequence: number;
  eventType: string;
  category: string;
  posture?: string;
  previousPosture?: string;
  expiresAt?: string | null;
  actorId: string | null;
  sourceSurface: string | null;
  origin: string;
  timestamp: string;
  reason: string | null;
}): string {
  const change = entry.previousPosture
    ? ` ${entry.previousPosture} -> ${entry.posture ?? '?'}`
    : entry.posture ? ` ${entry.posture}` : '';
  const expires = entry.expiresAt ? ` (until ${entry.expiresAt})` : '';
  const actor = entry.actorId ? ` by ${entry.actorId}` : '';
  return `#${entry.sequence} ${entry.timestamp} ${entry.eventType} ${entry.category}${change}${expires}${actor} [${entry.origin}]`;
}

export async function riskPolicyResetHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const rawCategory = input.args.category || input.args.target || input.args.query;
  const service = buildPostureService(input.root);
  const resetAll = !rawCategory || normalizeText(rawCategory).toLowerCase() === 'all' || normalizeText(rawCategory).toLowerCase() === 'todas';
  const category = resetAll ? null : resolveCategory(rawCategory);

  if (!resetAll && !category) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: 'Unknown risk category to reset.',
      lines: ['Choose a category or "all":', ...CATEGORY_IDS.map((id) => `- ${id}`)],
      data: { acceptedCategories: [...CATEGORY_IDS, 'all'] },
    });
  }

  const before = service.getAllPostures();
  const changing = (category ? [category] : CATEGORY_IDS).filter((entry) => before[entry] !== DEFAULT_POSTURES[entry]);

  if (input.operation === 'action.status') {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'ok',
      summary: changing.length === 0
        ? 'No posture differs from factory; nothing to reset.'
        : `${changing.length} category(ies) would reset to factory: ${changing.join(', ')}.`,
      lines: changing.map((entry) => `${entry}: ${before[entry]} -> ${DEFAULT_POSTURES[entry]}`),
      data: { wouldReset: changing },
    });
  }

  const previewData = {
    resetAll,
    category,
    changing,
    policyPath: service.getPolicyPath(),
    secretsSerialized: false,
  };

  if (input.operation === 'action.preview') {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'preview',
      summary: changing.length === 0
        ? 'Nothing to reset; every selected category is already at factory posture.'
        : `Preview reset: ${changing.join(', ')} back to factory.`,
      lines: [
        changing.length === 0
          ? 'No posture would change.'
          : changing.map((entry) => `${entry}: ${before[entry]} -> ${DEFAULT_POSTURES[entry]}`),
        'Preview only. No posture was changed.',
      ].flat(),
      data: previewData,
    });
  }

  if (input.operation !== 'action.apply') {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Unsupported operation for ${input.actionId}.`,
      lines: [`Unsupported operation: ${input.operation}`],
    });
  }

  if (changing.length === 0) {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'ok',
      summary: 'Nothing to reset; every selected category is already at factory posture.',
      lines: ['No posture changed.'],
      data: previewData,
    });
  }

  const file = resetAll
    ? service.resetAll(input.actorId || input.sourceSurface || 'operator')
    : service.resetPosture(category!, input.actorId || input.sourceSurface || 'operator');

  const receipt = {
    id: `risk-policy-reset-${Date.now()}`,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied' as const,
    createdAt: new Date().toISOString(),
    sourceSurface: input.sourceSurface || null,
    actorId: input.actorId || null,
    summary: resetAll
      ? 'Reset every risk posture back to factory.'
      : `Reset risk posture ${category} back to factory.`,
    data: redactSecrets(previewData) as Record<string, unknown>,
  };
  await appendJsonArray(path.join(stateDir(input.root), 'receipts', 'risk-policy.json'), receipt);

  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied',
    summary: resetAll
      ? 'Every risk posture is back at factory.'
      : `Risk posture ${category} is back at factory.`,
    lines: [
      ...changing.map((entry) => postureLine(entry, DEFAULT_POSTURES[entry])),
      `Updated at ${file.updatedAt}${file.updatedBy ? ` by ${file.updatedBy}` : ''}.`,
    ],
    data: previewData,
    receipt,
  });
}

function redactSecrets(data: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      output[key] = redactSecretValue(value);
    } else {
      output[key] = value;
    }
  }
  return output;
}

async function appendJsonArray(filePath: string, entry: Record<string, unknown>): Promise<void> {
  const dir = path.dirname(filePath);
  await fsp.mkdir(dir, { recursive: true });
  let items: Record<string, unknown>[] = [];
  if (fs.existsSync(filePath)) {
    try {
      items = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>[];
      if (!Array.isArray(items)) items = [];
    } catch {
      items = [];
    }
  }
  items.push(entry);
  await fsp.writeFile(filePath, JSON.stringify(items, null, 2), 'utf8');
}
