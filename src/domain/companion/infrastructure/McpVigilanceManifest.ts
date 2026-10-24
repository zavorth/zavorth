import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { logger } from '../../../logger.js';

/**
 * Vigilance source manifests (F6) - the declarative "alarm clock".
 *
 * Each entry tells the companion vigilance cycle WHICH existing MCP tool to
 * call, with which arguments, and how to classify what comes back. No
 * connector-specific code exists anywhere: a new monitored connector is a new
 * JSON entry, and removing monitoring is flipping "enabled" to false.
 */

export const vigilanceSourceEntrySchema = z.object({
  sourceId: z.string().trim().min(1),
  mcpServer: z.string().trim().min(1),
  collectTool: z.string().trim().min(1),
  collectArgs: z.record(z.string(), z.unknown()).optional().default({}),
  enabled: z.boolean().optional().default(true),
  signalKind: z.enum(['connector', 'mcp', 'bot', 'session', 'schedule', 'custom']).optional().default('connector'),
  riskClass: z.enum(['low', 'moderate', 'dangerous']).optional(),
  maxItems: z.number().int().positive().max(100).optional().default(10),
});

export type VigilanceSourceManifestEntry = z.infer<typeof vigilanceSourceEntrySchema>;

export class McpVigilanceManifestError extends Error {
  public readonly manifestPath: string;

  public constructor(manifestPath: string, message: string) {
    super(message);
    this.name = 'McpVigilanceManifestError';
    this.manifestPath = manifestPath;
  }
}

export class McpVigilanceManifestLoader {
  private readonly manifestPath: string;

  public constructor(manifestPath?: string) {
    this.manifestPath = manifestPath ?? path.join(process.cwd(), 'config', 'vigilance-sources.json');
  }

  public load(): VigilanceSourceManifestEntry[] {
    const absolute = path.resolve(this.manifestPath);
    if (!fs.existsSync(absolute)) {
      throw new McpVigilanceManifestError(this.manifestPath, `Vigilance source manifest not found at ${absolute}.`);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
    } catch (error: unknown) {
      throw new McpVigilanceManifestError(this.manifestPath, `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!Array.isArray(raw)) {
      throw new McpVigilanceManifestError(this.manifestPath, 'Content must be a JSON array of source entries.');
    }

    const entries: VigilanceSourceManifestEntry[] = [];
    const seen = new Set<string>();
    for (const candidate of raw) {
      const parsed = vigilanceSourceEntrySchema.safeParse(candidate);
      if (!parsed.success) {
        const id = (candidate as { sourceId?: unknown } | null)?.sourceId ?? '(unnamed)';
        logger.warn('[McpVigilanceManifest] Invalid source entry ignored.', {
          sourceId: String(id),
          issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).slice(0, 3),
        });
        continue;
      }
      if (seen.has(parsed.data.sourceId)) {
        logger.warn('[McpVigilanceManifest] Duplicate sourceId ignored.', { sourceId: parsed.data.sourceId });
        continue;
      }
      seen.add(parsed.data.sourceId);
      entries.push(parsed.data);
    }
    return entries;
  }

  public loadEnabled(): VigilanceSourceManifestEntry[] {
    return this.load().filter((entry) => entry.enabled);
  }
}
