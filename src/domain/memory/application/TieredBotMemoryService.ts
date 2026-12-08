export type BotMemoryTier = 'essential' | 'searchable';
export type BotMemoryAuthor = 'user' | 'agent';

export interface BotMemoryEntry {
  readonly id: string;
  readonly botId: string;
  readonly content: string;
  readonly tier: BotMemoryTier;
  readonly userControlled: boolean;
  readonly hostScope?: string | undefined;
  readonly revision: number;
  readonly updatedAt: number;
}

export interface UpsertBotMemoryInput {
  readonly id: string;
  readonly botId: string;
  readonly content: string;
  readonly tier: BotMemoryTier;
  readonly actor: BotMemoryAuthor;
  readonly userControlled?: boolean | undefined;
  readonly hostScope?: string | undefined;
  readonly expectedRevision?: number | undefined;
}

export interface ITieredBotMemoryRepository {
  listByBot(botId: string): Promise<readonly BotMemoryEntry[]>;
  getById(botId: string, id: string): Promise<BotMemoryEntry | null>;
  save(entry: BotMemoryEntry): Promise<void>;
  remove(botId: string, id: string): Promise<boolean>;
}

export class InMemoryTieredBotMemoryRepository implements ITieredBotMemoryRepository {
  readonly #byBot = new Map<string, Map<string, BotMemoryEntry>>();

  async listByBot(botId: string): Promise<readonly BotMemoryEntry[]> {
    return Array.from(this.#byBot.get(botId)?.values() ?? []);
  }

  async getById(botId: string, id: string): Promise<BotMemoryEntry | null> {
    return this.#byBot.get(botId)?.get(id) ?? null;
  }

  async save(entry: BotMemoryEntry): Promise<void> {
    let bucket = this.#byBot.get(entry.botId);
    if (!bucket) {
      bucket = new Map<string, BotMemoryEntry>();
      this.#byBot.set(entry.botId, bucket);
    }
    bucket.set(entry.id, entry);
  }

  async remove(botId: string, id: string): Promise<boolean> {
    return this.#byBot.get(botId)?.delete(id) ?? false;
  }
}

export const DEFAULT_ESSENTIAL_MEMORY_BUDGET_BYTES = 8 * 1024;

function normalizeHostname(host?: string): string | undefined {
  if (!host) return undefined;
  const cleaned = host.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]?.trim();
  return cleaned && cleaned.length > 0 ? cleaned : undefined;
}

function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

/**
 * Provider- and storage-agnostic two-tier per-bot memory service:
 * - `essential`: always loaded into context, strictly bounded by `essentialBudgetBytes`.
 * - `searchable`: retrieved on demand by query or hostname scope.
 * - `userControlled`: prevents autonomous agents from mutating or demoting user-pinned memories.
 */
export class TieredBotMemoryService {
  readonly #repo: ITieredBotMemoryRepository;
  readonly #essentialBudgetBytes: number;

  constructor(
    repo: ITieredBotMemoryRepository = new InMemoryTieredBotMemoryRepository(),
    essentialBudgetBytes: number = DEFAULT_ESSENTIAL_MEMORY_BUDGET_BYTES,
  ) {
    this.#repo = repo;
    this.#essentialBudgetBytes = Math.max(256, essentialBudgetBytes);
  }

  async upsert(input: UpsertBotMemoryInput): Promise<BotMemoryEntry> {
    const content = input.content.trim();
    if (!content) {
      throw new Error('Bot memory content must not be empty');
    }

    const existing = await this.#repo.getById(input.botId, input.id);
    if (existing) {
      if (input.expectedRevision !== undefined && existing.revision !== input.expectedRevision) {
        throw new Error(
          `Revision conflict for memory "${input.id}": expected ${input.expectedRevision}, found ${existing.revision}`,
        );
      }
      if (existing.userControlled && input.actor === 'agent') {
        throw new Error(`Memory "${input.id}" is user-locked and cannot be modified by an agent`);
      }
    }

    if (input.tier === 'essential') {
      await this.#assertEssentialBudget(input.botId, input.id, content);
    }

    const nextEntry: BotMemoryEntry = {
      id: input.id,
      botId: input.botId,
      content,
      tier: input.tier,
      userControlled: input.actor === 'user' ? (input.userControlled ?? existing?.userControlled ?? true) : false,
      hostScope: normalizeHostname(input.hostScope),
      revision: (existing?.revision ?? 0) + 1,
      updatedAt: Date.now(),
    };
    await this.#repo.save(nextEntry);
    return nextEntry;
  }

  async remove(botId: string, id: string, actor: BotMemoryAuthor): Promise<boolean> {
    const existing = await this.#repo.getById(botId, id);
    if (!existing) return false;
    if (existing.userControlled && actor === 'agent') {
      throw new Error(`Memory "${id}" is user-locked and cannot be removed by an agent`);
    }
    return this.#repo.remove(botId, id);
  }

  async listEssential(botId: string): Promise<readonly BotMemoryEntry[]> {
    const all = await this.#repo.listByBot(botId);
    return all.filter((entry) => entry.tier === 'essential');
  }

  async listForHost(botId: string, hostname: string): Promise<readonly BotMemoryEntry[]> {
    const target = normalizeHostname(hostname);
    if (!target) return [];
    const all = await this.#repo.listByBot(botId);
    return all.filter(
      (entry) => entry.hostScope === target || (entry.hostScope ? target.endsWith(`.${entry.hostScope}`) : false),
    );
  }

  async search(botId: string, query: string): Promise<readonly BotMemoryEntry[]> {
    const needle = query.trim().toLowerCase();
    const all = await this.#repo.listByBot(botId);
    if (!needle) return all;
    return all.filter((entry) => entry.content.toLowerCase().includes(needle));
  }

  async #assertEssentialBudget(botId: string, targetId: string, nextContent: string): Promise<void> {
    const existing = await this.listEssential(botId);
    const otherBytes = existing
      .filter((entry) => entry.id !== targetId)
      .reduce((sum, entry) => sum + utf8ByteLength(entry.content), 0);
    const totalBytes = otherBytes + utf8ByteLength(nextContent);
    if (totalBytes > this.#essentialBudgetBytes) {
      throw new Error(
        `Essential memory budget exceeded (${totalBytes} > ${this.#essentialBudgetBytes} bytes). Demote or shorten an entry first.`,
      );
    }
  }
}
