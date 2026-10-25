import { randomUUID } from 'node:crypto';
import type { IVigilanceSource, VigilanceSignal } from '../../../domain/channels/companion/contracts/CompanionVigilanceContracts.js';
import type { VigilanceSourceManifestEntry } from '../../../domain/channels/companion/infrastructure/McpVigilanceManifest.js';

/** Structural call surface - satisfied by McpRuntimeService.callTool. */
export type McpToolCaller = {
  callTool(
    serverId: string,
    tool: string,
    args?: Record<string, unknown>,
  ): Promise<{ ok: boolean; result?: unknown; reason?: string; message?: string }>;
};

const SUMMARY_KEYS = ['title', 'subject', 'summary', 'name', 'description', 'text', 'message', 'event'] as const;
const ID_KEYS = ['id', 'uuid', 'key', 'subject', 'name'] as const;

/**
 * The generic connector vigilance source (F6). One adapter for every
 * monitored connector: it calls the MCP tool declared in the manifest on
 * each vigilance cycle and maps the JSON result into vigilance signals.
 * Collect is strictly read-only; failures throw so the vigilance plane
 * isolates the source with an explicit warning - never a silent gap.
 */
export class McpVigilanceSourceAdapter implements IVigilanceSource {
  public readonly sourceId: string;

  private readonly entry: VigilanceSourceManifestEntry;
  private readonly caller: McpToolCaller;

  public constructor(entry: VigilanceSourceManifestEntry, caller: McpToolCaller) {
    this.entry = entry;
    this.sourceId = entry.sourceId;
    this.caller = caller;
  }

  public async collect(): Promise<VigilanceSignal[]> {
    const response = await this.caller.callTool(this.entry.mcpServer, this.entry.collectTool, this.entry.collectArgs ?? {});
    if (!response.ok) {
      throw new Error(
        response.reason
          ?? response.message
          ?? `MCP tool "${this.entry.collectTool}" on server "${this.entry.mcpServer}" failed.`,
      );
    }

    const items = extractItems(response.result).slice(0, this.entry.maxItems);
    const signals: VigilanceSignal[] = [];
    for (const item of items) {
      const signal = mapToSignal(item, this.entry, randomUUID());
      if (signal) signals.push(signal);
    }
    return signals;
  }
}

/** MCP tool results arrive in several shapes; extract the item list generically. */
function extractItems(result: unknown): unknown[] {
  if (result === null || result === undefined) return [];
  if (Array.isArray(result)) return result;
  if (typeof result === 'string') {
    return result.trim() ? [{ text: result }] : [];
  }
  if (typeof result === 'object') {
    const record = result as Record<string, unknown>;
    for (const key of ['items', 'data', 'results', 'issues', 'files', 'messages', 'events', 'content']) {
      const value = record[key];
      if (Array.isArray(value)) return value;
    }
    const firstArray = Object.values(record).find((value) => Array.isArray(value));
    if (Array.isArray(firstArray)) return firstArray;
    return [result];
  }
  return [];
}

function mapToSignal(item: unknown, entry: VigilanceSourceManifestEntry, fallbackId: string): VigilanceSignal | null {
  const now = new Date().toISOString();

  if (typeof item === 'string') {
    return buildSignal({ id: fallbackId, summary: item }, entry, now);
  }
  if (typeof item === 'number' || typeof item === 'boolean') {
    return buildSignal({ id: fallbackId, summary: String(item) }, entry, now);
  }
  if (item === null || item === undefined || typeof item !== 'object') {
    return null;
  }

  const record = item as Record<string, unknown>;

  // MCP text content block: { type: 'text', text: '...' }
  if (record.type === 'text' && typeof record.text === 'string') {
    return buildSignal({ id: fallbackId, summary: record.text }, entry, now);
  }

  const id = firstString(record, ID_KEYS) ?? fallbackId;
  const summary = firstString(record, SUMMARY_KEYS) ?? JSON.stringify(record).slice(0, 300);
  return buildSignal({ id, summary }, entry, now);
}

function firstString(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function buildSignal(
  parts: { id: string; summary: string },
  entry: VigilanceSourceManifestEntry,
  now: string,
): VigilanceSignal {
  return {
    id: `${entry.sourceId}:${parts.id}`,
    sourceId: entry.sourceId,
    kind: entry.signalKind,
    summary: parts.summary.slice(0, 500),
    payload: { sourceId: entry.sourceId, mcpServer: entry.mcpServer, collectTool: entry.collectTool },
    riskClass: entry.riskClass,
    collectedAt: now,
  };
}
