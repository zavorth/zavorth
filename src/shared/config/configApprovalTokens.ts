import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { ConfigAuditLedger } from './configAuditLedger.js';

/**
 * Out-of-band approval tokens for config writes.
 *
 * A conversational agent can PREPARE a sensitive config change, but the
 * authorization arrives through a different channel: the operator reads the
 * token from a ticket file (dashboard/CLI surface) and pastes it back.
 *
 * Properties:
 * - single-use: consuming a token invalidates it;
 * - time-boxed: tokens expire (default 15 min);
 * - bound: a token is bound to one action id + one scope + one mode, so a
 *   token granted for one change cannot authorize another;
 * - never shown to the model: the ticket file is the operator channel; the
 *   conversation only ever receives the token the OPERATOR pastes back.
 */

export const CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION = CONTRACTS.CONFIG_APPROVAL_TOKEN;

export type ConfigApprovalTicket = {
  contractVersion: typeof CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION;
  ticketId: string;
  tokenHash: string;
  actionId: string;
  scope: string;
  mode: string;
  field: string;
  requestedBy: string | null;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedBy: string | null;
};

export type ConfigApprovalToken = {
  ticketId: string;
  /** Shown once to the operator through the out-of-band channel. */
  token: string;
  expiresAt: string;
};

export type IssueConfigApprovalInput = {
  actionId: string;
  scope: string;
  mode: string;
  field: string;
  requestedBy?: string | null;
  ttlMs?: number;
};

export type ConsumeConfigApprovalInput = {
  token: string;
  actionId: string;
  scope: string;
  mode: string;
  consumedBy?: string | null;
};

export type ConsumeConfigApprovalResult =
  | { ok: true; ticketId: string }
  | { ok: false; rule: string; reason: string };

export type ConfigApprovalTokenStoreOptions = {
  projectRoot?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync'>;
  defaultTtlMs?: number;
  maxTickets?: number;
};

const ticketFileSchema = z.object({
  contractVersion: z.string(),
  tickets: z.array(z.object({
    contractVersion: z.string(),
    ticketId: z.string(),
    tokenHash: z.string(),
    actionId: z.string(),
    scope: z.string(),
    mode: z.string(),
    field: z.string(),
    requestedBy: z.string().nullable(),
    createdAt: z.string(),
    expiresAt: z.string(),
    consumedAt: z.string().nullable(),
    consumedBy: z.string().nullable(),
  })),
});

function ticketsFile(projectRoot: string): string {
  return path.join(projectRoot, 'data', 'runtime', 'policy', 'config-approval-tokens.json');
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export class ConfigApprovalTokenStore {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync'>;
  private readonly defaultTtlMs: number;
  private readonly maxTickets: number;

  constructor(options: ConfigApprovalTokenStoreOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
    };
    this.defaultTtlMs = Math.max(60_000, options.defaultTtlMs || 15 * 60_000);
    this.maxTickets = Math.max(10, options.maxTickets || 100);
  }

  /** Issues a new single-use token and writes the operator ticket. */
  public issue(input: IssueConfigApprovalInput): ConfigApprovalToken {
    const file = this.readAll();
    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(this.now().getTime() + this.clampTtl(input.ttlMs)).toISOString();
    const ticket: ConfigApprovalTicket = {
      contractVersion: CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION,
      ticketId: `cfgap-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
      tokenHash: hashToken(token),
      actionId: String(input.actionId || '').slice(0, 160),
      scope: String(input.scope || '').slice(0, 80),
      mode: String(input.mode || '').slice(0, 80),
      field: String(input.field || '').slice(0, 200),
      requestedBy: input.requestedBy ? String(input.requestedBy).slice(0, 200) : null,
      createdAt: this.now().toISOString(),
      expiresAt,
      consumedAt: null,
      consumedBy: null,
    };
    const alive = file.tickets.filter((entry) => new Date(entry.expiresAt).getTime() > this.now().getTime() && !entry.consumedAt);
    if (alive.length >= this.maxTickets) {
      alive.splice(0, alive.length - (this.maxTickets - 1));
    }
    this.writeAll({ contractVersion: CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION, tickets: [...alive, ticket] });
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.approval.issued',
      field: ticket.field,
      newValue: `${ticket.scope}=${ticket.mode}`,
      channel: 'conversation',
      actorId: ticket.requestedBy,
      sourceSurface: 'conversation:approval-ticket',
      origin: 'agent',
      approvalTicketId: ticket.ticketId,
      reason: `Out-of-band ticket valid until ${ticket.expiresAt}.`,
    });
    return { ticketId: ticket.ticketId, token, expiresAt };
  }

  /**
   * Consumes a token. Fails closed on: unknown token, expired, already used,
   * or any binding mismatch (action/scope/mode).
   */
  public consume(input: ConsumeConfigApprovalInput): ConsumeConfigApprovalResult {
    const file = this.readAll();
    const tokenHash = hashToken(String(input.token || ''));
    const ticket = file.tickets.find((entry) => entry.tokenHash === tokenHash);
    if (!ticket) {
      return { ok: false, rule: 'config-approval/unknown-token', reason: 'No ticket matches this token.' };
    }
    if (ticket.consumedAt) {
      return { ok: false, rule: 'config-approval/token-already-used', reason: `Token was already consumed at ${ticket.consumedAt}.` };
    }
    if (new Date(ticket.expiresAt).getTime() <= this.now().getTime()) {
      return { ok: false, rule: 'config-approval/token-expired', reason: `Token expired at ${ticket.expiresAt}.` };
    }
    if (ticket.actionId !== input.actionId || ticket.scope !== input.scope || ticket.mode !== input.mode) {
      return { ok: false, rule: 'config-approval/binding-mismatch', reason: 'Token was issued for a different action/scope/mode.' };
    }
    ticket.consumedAt = this.now().toISOString();
    ticket.consumedBy = input.consumedBy ? String(input.consumedBy).slice(0, 200) : null;
    this.writeAll(file);
    new ConfigAuditLedger({
      projectRoot: this.projectRoot,
      now: this.now,
      fs: { ...this.fsImpl, renameSync: (from: fs.PathLike, to: fs.PathLike) => fs.renameSync(from, to) },
    }).append({
      eventType: 'config.approval.consumed',
      field: ticket.field,
      channel: 'dashboard',
      actorId: ticket.consumedBy,
      sourceSurface: 'out-of-band-token',
      origin: 'operator',
      approvalTicketId: ticket.ticketId,
      reason: `Token consumed for ${ticket.scope}=${ticket.mode}.`,
    });
    return { ok: true, ticketId: ticket.ticketId };
  }

  /** Lists non-consumed, non-expired tickets (the operator dashboard view). */
  public listPending(): Array<Omit<ConfigApprovalTicket, 'tokenHash'>> {
    const nowMs = this.now().getTime();
    return this.readAll().tickets
      .filter((entry) => !entry.consumedAt && new Date(entry.expiresAt).getTime() > nowMs)
      .map((entry) => {
        const { tokenHash: _hash, ...rest } = entry;
        return rest;
      });
  }

  private clampTtl(ttlMs?: number): number {
    const value = Number(ttlMs);
    if (!Number.isFinite(value) || value <= 0) {
      return this.defaultTtlMs;
    }
    return Math.min(this.defaultTtlMs * 4, Math.max(60_000, Math.floor(value)));
  }

  private readAll(): { contractVersion: string; tickets: ConfigApprovalTicket[] } {
    const file = ticketsFile(this.projectRoot);
    try {
      if (!this.fsImpl.existsSync(file)) {
        return { contractVersion: CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION, tickets: [] };
      }
      const validated = ticketFileSchema.safeParse(JSON.parse(this.fsImpl.readFileSync(file, 'utf8')));
      if (!validated.success) {
        return { contractVersion: CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION, tickets: [] };
      }
      return validated.data as { contractVersion: string; tickets: ConfigApprovalTicket[] };
    } catch {
      return { contractVersion: CONFIG_APPROVAL_TOKEN_CONTRACT_VERSION, tickets: [] };
    }
  }

  private writeAll(data: { contractVersion: string; tickets: ConfigApprovalTicket[] }): void {
    const file = ticketsFile(this.projectRoot);
    this.fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    this.fsImpl.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  }
}
