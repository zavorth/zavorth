/**
 * GatewayBotRegistryService — the host-side identity of every bot the
 * control surface exposes.
 *
 * A bot is a first-class entity on the gateway harness: name, model profile,
 * workspace hint and composition live in a process-owned catalog file, loaded
 * once and written through on every mutation. Chat identity still belongs to
 * sessions; a bot is what an operator configures before spawning one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { envString } from '@zavorth/config/runtimeEnv';

import { logger } from '../../../logger.js';

export type GatewayBotRecord = {
  readonly id: string;
  readonly name: string;
  readonly modelProfile: string | null;
  readonly workspaceHint: string | null;
  readonly composition: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type GatewayBotCreateInput = {
  readonly name: string;
  readonly modelProfile?: string | null;
  readonly workspaceHint?: string | null;
  readonly composition?: string | null;
};

export type GatewayBotUpdateInput = {
  readonly name?: string | null;
  readonly modelProfile?: string | null;
  readonly workspaceHint?: string | null;
  readonly composition?: string | null;
};

type GatewayBotCatalogFile = {
  readonly version: 1;
  readonly bots: readonly GatewayBotRecord[];
};

export class GatewayBotRegistryService {
  private readonly filePath: string;
  private records: readonly GatewayBotRecord[] | null = null;

  constructor(filePath?: string) {
    this.filePath =
      filePath ??
      envString('ZAVORTH_GATEWAY_BOTS_FILE') ??
      path.resolve(process.cwd(), 'data', 'runtime', 'gateway-bots.json');
  }

  public list(): readonly GatewayBotRecord[] {
    return this.load();
  }

  public create(input: GatewayBotCreateInput): GatewayBotRecord {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('agents.create requires a name.');
    }

    const now = new Date().toISOString();
    const record: GatewayBotRecord = {
      id: `bot-${crypto.randomUUID()}`,
      name,
      modelProfile: normalizeOptional(input.modelProfile),
      workspaceHint: normalizeOptional(input.workspaceHint),
      composition: normalizeOptional(input.composition),
      createdAt: now,
      updatedAt: now,
    };
    this.commit([...this.load(), record]);
    return record;
  }

  public update(id: string, input: GatewayBotUpdateInput): GatewayBotRecord | null {
    const botId = String(id || '').trim();
    if (!botId) {
      throw new Error('agents.update requires agentId.');
    }

    const current = this.load();
    const existing = current.find((bot) => bot.id === botId);
    if (!existing) {
      return null;
    }

    const updated: GatewayBotRecord = {
      ...existing,
      name: input.name === undefined ? existing.name : String(input.name || '').trim() || existing.name,
      modelProfile: input.modelProfile === undefined ? existing.modelProfile : normalizeOptional(input.modelProfile),
      workspaceHint: input.workspaceHint === undefined ? existing.workspaceHint : normalizeOptional(input.workspaceHint),
      composition: input.composition === undefined ? existing.composition : normalizeOptional(input.composition),
      updatedAt: new Date().toISOString(),
    };
    this.commit(current.map((bot) => (bot.id === botId ? updated : bot)));
    return updated;
  }

  private load(): readonly GatewayBotRecord[] {
    if (this.records) {
      return this.records;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as GatewayBotCatalogFile;
      this.records = Array.isArray(parsed.bots) ? parsed.bots : [];
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('[GatewayBotRegistry] bot catalog unreadable; starting empty', {
          file: this.filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      this.records = [];
    }
    return this.records;
  }

  private commit(records: readonly GatewayBotRecord[]): void {
    const payload: GatewayBotCatalogFile = { version: 1, bots: records };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    this.records = records;
  }
}

function normalizeOptional(value: string | null | undefined): string | null {
  if (value === null) return null;
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

let instance: GatewayBotRegistryService | null = null;

/** Process-wide registry: the catalog is loaded once and written through. */
export function resolveGatewayBotRegistry(): GatewayBotRegistryService {
  instance ??= new GatewayBotRegistryService();
  return instance;
}