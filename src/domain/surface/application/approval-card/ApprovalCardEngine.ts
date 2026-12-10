/**
 * Unified approval-card engine (approval consolidation, phase C1).
 *
 * The feature decides CONTENT (subject, reason, lines, decision actions);
 * this engine decides PRESENTATION (envelope, affordance, human ordinals,
 * i18n). It emits the central `SurfaceResponse` envelope — it never invents
 * one — and is the single chassis the existing card builders migrate onto in
 * C3/C4. Purely additive in this phase: no existing card changes here.
 */

import type { PermissionScope } from '../../../../contracts/core/PermissionRequest.js';
import { interpolate } from '../../../../i18n/interpolation.js';
import { tService } from '../../../../i18n/services.js';
import {
  isAffordanceEnabled,
  resolveSurfaceProfileForChannel,
} from '../surface-affordance/index.js';
import {
  SURFACE_RESPONSE_CONTRACT_VERSION,
  type SurfaceResponse,
  type SurfaceResponseAction,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import { logger } from '../../../../logger.js';

/** Body content line: an engine i18n key (translated) or a domain literal. */
export type ApprovalCardLine =
  | { kind: 'key'; key: string; vars?: Record<string, string | number> }
  | { kind: 'raw'; text: string };

/** Decision action the card offers. Omitted scope means 'once'. */
export type ApprovalCardActionSpec = {
  action: 'approve' | 'reject';
  scope?: PermissionScope;
};

/** Card spec: the feature only describes content and the approval target. */
export type ApprovalCardSpec = {
  /** Short request label, e.g. 'selfmod/apply'. */
  subject: string;
  /** Humanized reason (the feature provides it). */
  reason: string;
  /** Feature-specific content (diff summary, file, impact...). */
  lines?: ApprovalCardLine[];
  approval: {
    /** Central permission id; lives in metadata, never in the human path. */
    permissionId: string;
    /** Missing → ordinalResolver, else 1. */
    ordinal?: number | null;
  };
  /** Default: [{ action: 'approve', scope: 'once' }, { action: 'reject' }]. */
  actions?: ApprovalCardActionSpec[];
  /** Affordance channel ('telegram', 'cli', 'plain'...). Default 'plain'. */
  channel?: string | null;
  locale?: string | null;
  /** Raw payload for rich UIs (web); merged after the engine fields. */
  metadata?: Record<string, unknown>;
};

/** Rendered card: body text plus the emitted surface response. */
export type ApprovalCardPresentation = {
  text: string;
  surfaceResponse: SurfaceResponse;
  usedNativeButtons: boolean;
};

/**
 * Translates engine keys. Default: `tService` with an English safety belt —
 * when the catalog misses the key (or lookup throws), the built-in English
 * text renders with the repo's `{var}` interpolation.
 */
export type ApprovalCardTranslator = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

/**
 * Resolves the 1-based position of the request among the pending approvals;
 * it drives the human ordinal used in decision commands.
 */
export type ApprovalCardOrdinalResolver = (
  permissionId: string,
) => Promise<number> | number;

/**
 * Formats the human decision command. Default: `/approve <reference>` (plus
 * a scope token when the scope is not 'once') and `/reject <reference>`.
 * Compositions may inject formatters that follow their surface's grammar;
 * the engine tests pin the motor contract, not any real command grammar —
 * that is validated by the C3/C4 migrations.
 */
export type ApprovalCardCommandFormatter = (input: {
  action: 'approve' | 'reject';
  /** Ordinal when available, else the permission id. */
  reference: string;
  scope: PermissionScope;
}) => string;

/**
 * English safety net for the engine keys until the `services.cards.*`
 * catalogs land (C2); afterwards it remains the missing-catalog fallback.
 */
const DEFAULT_CARD_TEXTS: Readonly<Record<string, string>> = {
  'cards.title': 'Approval needed: {subject}',
  'cards.queueTitle': 'Pending approvals ({count})',
  'cards.item': 'Item #{ordinal} · {subject}',
  'cards.ref': 'Ref: {shortId}',
  'cards.useButtons': 'Use the buttons below, or reply with {approve} · {reject}.',
  'cards.noButtons': 'This surface has no clickable buttons. Reply with:',
  'cards.listPending': '/perm — list pending approvals',
  'cards.actions.approve.once': '✓ Approve',
  'cards.actions.approve.session': '✓ Approve for this session',
  'cards.actions.approve.workspace': '✓ Approve for this workspace',
  'cards.actions.approve.persistent': '✓ Approve permanently',
  'cards.actions.reject': '✗ Reject',
};

const DEFAULT_ACTION_SPECS: ApprovalCardActionSpec[] = [
  { action: 'approve', scope: 'once' },
  { action: 'reject' },
];

const DEFAULT_COMMAND_FORMATTER: ApprovalCardCommandFormatter = ({ action, reference, scope }) => {
  const command = `/${action} ${reference}`;
  return scope === 'once' ? command : `${command} ${scope}`;
};

function normalizeChannel(channel: string | null | undefined): string {
  return String(channel || 'plain').trim().toLowerCase() || 'plain';
}

function shortPermissionRef(permissionId: string): string {
  const id = String(permissionId || '').trim();
  if (!id) return 'n/a';
  if (id.length <= 10) return id;
  return id.slice(0, 8);
}

/** Human ordinals are integers >= 1; anything else degrades to 1. */
function toSafeOrdinal(value: number | null | undefined): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 1) return 1;
  return Math.floor(numeric);
}

function translateWithBelt(key: string, vars?: Record<string, string | number>): string {
  try {
    const catalog = tService(key, vars);
    if (catalog !== key) return catalog;
  } catch (error) { logger.debug('Catalog unavailable — the English belt below is the safety net.', error); }
  const belt = DEFAULT_CARD_TEXTS[key];
  if (belt === undefined) return key;
  return vars ? interpolate(belt, vars) : belt;
}

type ResolvedDecision = {
  action: 'approve' | 'reject';
  scope: PermissionScope;
  command: string;
};

type SpecCore = {
  buttons: boolean;
  permissionId: string;
  shortId: string;
  ordinal: number;
  reference: string;
  subject: string;
  reason: string;
  decisions: ResolvedDecision[];
  approveCommand: string;
  rejectCommand: string;
};

/** Raised when an approval queue violates the engine invariants (empty, duplicate id, or mixed channels). */
export class InvalidApprovalQueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidApprovalQueueError';
  }
}

export class ApprovalCardEngine {
  private readonly translator: ApprovalCardTranslator;
  private readonly ordinalResolver: ApprovalCardOrdinalResolver | null;
  private readonly commandFormatter: ApprovalCardCommandFormatter;

  constructor(options?: {
    translator?: ApprovalCardTranslator;
    ordinalResolver?: ApprovalCardOrdinalResolver;
    commandFormatter?: ApprovalCardCommandFormatter;
  }) {
    this.translator = options?.translator ?? translateWithBelt;
    this.ordinalResolver = options?.ordinalResolver ?? null;
    this.commandFormatter = options?.commandFormatter ?? DEFAULT_COMMAND_FORMATTER;
  }

  /**
   * Render one approval card. Buttons appear only when the channel profile
   * affords inline_buttons; otherwise the decision commands land in the body.
   */
  async render(spec: ApprovalCardSpec): Promise<ApprovalCardPresentation> {
    const {
      buttons,
      permissionId,
      shortId,
      ordinal,
      subject,
      reason,
      decisions,
      approveCommand,
      rejectCommand,
    } = await this.resolveSpecCore(spec);

    const t = this.translator;
    const title = t('cards.title', { subject });
    const instruction = buttons
      ? t('cards.useButtons', { approve: approveCommand, reject: rejectCommand })
      : [
          t('cards.noButtons'),
          ...decisions.map((decision) => `  ${decision.command}`),
          `  ${t('cards.listPending')}`,
        ].join('\n');

    const contentLines = (spec.lines ?? []).map((line) =>
      line.kind === 'key' ? t(line.key, line.vars) : String(line.text || '').slice(0, 280),
    );

    const text = [
      title,
      '',
      reason ? reason.slice(0, 280) : null,
      t('cards.item', { ordinal, subject }),
      ...contentLines,
      t('cards.ref', { shortId }),
      '',
      instruction,
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const actions: SurfaceResponseAction[] = buttons
      ? decisions.map((decision): SurfaceResponseAction => ({
          id: `approval-${decision.action}-${decision.scope}-${shortId}`,
          label:
            decision.action === 'approve'
              ? t(`cards.actions.approve.${decision.scope}`)
              : t('cards.actions.reject'),
          kind: 'command',
          style: decision.action === 'approve' ? 'success' : 'danger',
          command: decision.command,
          callbackData: decision.command.slice(0, 64),
        }))
      : [];

    const usedNativeButtons = Boolean(buttons && actions.length > 0);

    const surfaceResponse: SurfaceResponse = {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: `approval-card:${shortId}`,
      intent: 'approval',
      title,
      summary: subject.slice(0, 120),
      tone: 'warning',
      blocks: [
        { kind: 'text', text },
        ...(actions.length ? [{ kind: 'actions' as const, title: 'Decide', actions }] : []),
      ],
      actions,
      metadata: {
        approvalCard: true,
        usedNativeButtons,
        permissionId,
        ordinal,
        subject,
        locale: spec.locale ?? null,
        ...spec.metadata,
      },
    };

    return { text, surfaceResponse, usedNativeButtons };
  }

  /**
   * Render a queue of pending approvals as ONE surface response: one text
   * block per item and every item's decision actions merged into a single
   * button set — labels carry the per-item ordinal so a queue stays
   * click-first; typing ordinals is only the no-button fallback.
   */
  async renderQueue(specs: ApprovalCardSpec[]): Promise<ApprovalCardPresentation> {
    const queue = specs.filter((spec): spec is ApprovalCardSpec => Boolean(spec));
    const seenPermissionIds = new Set<string>();
    const channels = new Set<string>();
    for (const spec of queue) {
      const permissionId = String(spec.approval?.permissionId || '').trim();
      if (!permissionId) {
        throw new InvalidApprovalQueueError('Every queued approval requires a central permission id.');
      }
      if (seenPermissionIds.has(permissionId)) {
        throw new InvalidApprovalQueueError(
          `Duplicate approval in the queue: ${shortPermissionRef(permissionId)}`,
        );
      }
      seenPermissionIds.add(permissionId);
      channels.add(normalizeChannel(spec.channel));
    }
    if (!queue.length) {
      throw new InvalidApprovalQueueError('The approval queue is empty.');
    }
    if (channels.size > 1) {
      throw new InvalidApprovalQueueError('An approval queue must render on a single channel.');
    }

    const cores: SpecCore[] = [];
    for (const [index, spec] of queue.entries()) {
      // A queue is its own pending list: the per-item ordinal is the queue
      // position, matching what reference resolution accepts for /approve N.
      cores.push(
        await this.resolveSpecCore({
          ...spec,
          approval: { ...spec.approval, ordinal: index + 1 },
        }),
      );
    }

    const t = this.translator;
    const isMulti = cores.length > 1;
    const title = t('cards.queueTitle', { count: cores.length });

    const itemTexts = cores.map((core) => {
      const lines = [
        t('cards.item', { ordinal: core.ordinal, subject: core.subject }),
        core.reason ? core.reason.slice(0, 120) : null,
        t('cards.ref', { shortId: core.shortId }),
      ].filter((line): line is string => line !== null);
      return lines.join('\n');
    });

    const buttons = cores[0].buttons;
    const actions: SurfaceResponseAction[] = [];
    const commandLines: string[] = [];
    for (const core of cores) {
      for (const decision of core.decisions) {
        commandLines.push(`  ${decision.command}`);
        if (!buttons) {
          continue;
        }
        const baseLabel =
          decision.action === 'approve'
            ? t(`cards.actions.approve.${decision.scope}`)
            : t('cards.actions.reject');
        actions.push({
          id: `approval-${decision.action}-${decision.scope}-${core.shortId}`,
          label: isMulti ? `${baseLabel} #${core.ordinal}` : baseLabel,
          kind: 'command',
          style: decision.action === 'approve' ? 'success' : 'danger',
          command: decision.command,
          callbackData: decision.command.slice(0, 64),
        });
      }
    }

    const instruction = buttons
      ? t('cards.useButtons', {
          approve: cores[0].approveCommand,
          reject: cores[0].rejectCommand,
        })
      : [t('cards.noButtons'), ...commandLines, `  ${t('cards.listPending')}`].join('\n');

    const text = [title, '', itemTexts.join('\n\n'), '', instruction]
      .filter((line) => line !== null)
      .join('\n');

    const usedNativeButtons = Boolean(buttons && actions.length > 0);

    const surfaceResponse: SurfaceResponse = {
      version: SURFACE_RESPONSE_CONTRACT_VERSION,
      id: 'approval-queue',
      intent: 'approval',
      title,
      summary: title.slice(0, 120),
      tone: 'warning',
      blocks: [
        { kind: 'text', text },
        ...(actions.length ? [{ kind: 'actions' as const, title: 'Decide', actions }] : []),
      ],
      actions,
      metadata: {
        approvalQueue: true,
        usedNativeButtons,
        queueSize: cores.length,
        queue: cores.map((core) => ({
          permissionId: core.permissionId,
          ordinal: core.ordinal,
          subject: core.subject,
        })),
        locale: queue[0].locale ?? null,
      },
    };

    return { text, surfaceResponse, usedNativeButtons };
  }

  private async resolveSpecCore(spec: ApprovalCardSpec): Promise<SpecCore> {
    const profile = resolveSurfaceProfileForChannel(normalizeChannel(spec.channel));
    const buttons = isAffordanceEnabled(profile, 'inline_buttons');

    const permissionId = String(spec.approval.permissionId || '').trim();
    const shortId = shortPermissionRef(permissionId);
    const requestedOrdinal =
      spec.approval.ordinal ??
      (this.ordinalResolver ? await this.ordinalResolver(permissionId) : undefined);
    const ordinal = toSafeOrdinal(requestedOrdinal);
    const reference = String(ordinal);
    const subject = String(spec.subject || '').trim();
    const reason = String(spec.reason || '').trim();

    const decisions = this.resolveDecisions(spec.actions, reference);
    const approveCommand =
      decisions.find((decision) => decision.action === 'approve')?.command ??
      this.commandFormatter({ action: 'approve', reference, scope: 'once' });
    const rejectCommand =
      decisions.find((decision) => decision.action === 'reject')?.command ??
      this.commandFormatter({ action: 'reject', reference, scope: 'once' });

    return {
      buttons,
      permissionId,
      shortId,
      ordinal,
      reference,
      subject,
      reason,
      decisions,
      approveCommand,
      rejectCommand,
    };
  }

  /** Deduplicate action specs into distinct (action, scope) decisions. */
  private resolveDecisions(
    actionSpecs: ApprovalCardActionSpec[] | undefined,
    reference: string,
  ): ResolvedDecision[] {
    const specs = actionSpecs && actionSpecs.length ? actionSpecs : DEFAULT_ACTION_SPECS;
    const seen = new Set<string>();
    const decisions: ResolvedDecision[] = [];
    for (const actionSpec of specs) {
      const scope = actionSpec.scope ?? 'once';
      const dedupeKey = `${actionSpec.action}:${scope}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      decisions.push({
        action: actionSpec.action,
        scope,
        command: this.commandFormatter({ action: actionSpec.action, reference, scope }),
      });
    }
    return decisions;
  }
}
