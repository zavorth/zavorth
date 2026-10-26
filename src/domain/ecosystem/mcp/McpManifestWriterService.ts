import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../../../shared/config/index.js';
import { logger } from '../../../logger.js';

/**
 * Manifest entry schema — mirrors McpServerManifestEntry so a written entry
 * is exactly what McpManifestLoader accepts. Template placeholders
 * (${...}) and vault refs are preserved verbatim: this service never
 * interpolates, resolves, or invents credentials.
 */
export const manifestEntrySchema = z
  .object({
    id: z.string().trim().min(1),
    enabled: z.boolean().optional(),
    transport: z.enum(['stdio', 'streamable-http', 'sse']).optional(),
    command: z.string().optional(),
    args: z.array(z.string()).optional(),
    env: z.record(z.string(), z.string()).optional(),
    allowedEnv: z.array(z.string()).optional(),
    url: z.string().optional(),
    headers: z.record(z.string(), z.string()).optional(),
    headerRefs: z.record(z.string(), z.string()).optional(),
    oauth: z.record(z.string(), z.unknown()).optional(),
    capability: z.string().optional(),
  })
  .passthrough()
  .superRefine((entry, ctx) => {
    const transport = entry.transport ?? 'stdio';
    if (transport === 'stdio' && !entry.command) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `stdio server "${entry.id}" requires "command".` });
    }
    if (transport !== 'stdio' && !entry.url) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${transport} server "${entry.id}" requires "url".` });
    }
  });

export type ManifestWriteEntry = z.infer<typeof manifestEntrySchema>;

export type ManifestWriteResult =
  | { ok: true; manifestPath: string; mode: 'added' | 'updated'; id: string }
  | { ok: false; manifestPath: string; error: string };

/**
 * Writes server entries into the live MCP manifest (config/mcp-servers.json).
 * Idempotent by id, validated at the boundary, atomic on disk (tmp + rename).
 * This is the last mile of chat-driven connector installation: the
 * marketplace tool records the install, this service makes it connectable,
 * and McpRuntimeService.reloadServer picks it up from disk.
 */
export class McpManifestWriterService {
  private readonly manifestPath: string;

  public constructor(manifestPath?: string) {
    this.manifestPath = manifestPath ?? config.mcpServersManifestPath;
  }

  public writeEntry(entry: unknown): ManifestWriteResult {
    const parsed = manifestEntrySchema.safeParse(entry);
    if (!parsed.success) {
      const issue = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return { ok: false, manifestPath: this.manifestPath, error: `Invalid manifest entry: ${issue}` };
    }

    let existing: unknown[];
    try {
      existing = this.readEntries();
    } catch (error: unknown) {
      return {
        ok: false,
        manifestPath: this.manifestPath,
        error: `Cannot read manifest "${this.manifestPath}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    const id = parsed.data.id;
    const current = existing as Array<Record<string, unknown>>;
    const index = current.findIndex((candidate) => candidate.id === id);
    const mode: 'added' | 'updated' = index >= 0 ? 'updated' : 'added';
    if (index >= 0) {
      current[index] = parsed.data;
    } else {
      current.push(parsed.data);
    }

    try {
      this.writeAtomically(current);
    } catch (error: unknown) {
      return {
        ok: false,
        manifestPath: this.manifestPath,
        error: `Cannot write manifest "${this.manifestPath}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    logger.info('[McpManifestWriter] Entry written.', { id, mode, manifestPath: this.manifestPath });
    return { ok: true, manifestPath: this.manifestPath, mode, id };
  }

  /** Disables an entry in place (safe removal: nothing is deleted). */
  public disableEntry(id: string): ManifestWriteResult {
    let existing: unknown[];
    try {
      existing = this.readEntries();
    } catch (error: unknown) {
      return { ok: false, manifestPath: this.manifestPath, error: error instanceof Error ? error.message : String(error) };
    }

    const current = existing as Array<Record<string, unknown>>;
    const entry = current.find((candidate) => candidate.id === id);
    if (!entry) {
      return { ok: false, manifestPath: this.manifestPath, error: `Server "${id}" is not present in the manifest.` };
    }
    entry.enabled = false;
    try {
      this.writeAtomically(current);
    } catch (error: unknown) {
      return { ok: false, manifestPath: this.manifestPath, error: error instanceof Error ? error.message : String(error) };
    }
    logger.info('[McpManifestWriter] Entry disabled.', { id, manifestPath: this.manifestPath });
    return { ok: true, manifestPath: this.manifestPath, mode: 'updated', id };
  }

  private readEntries(): unknown[] {
    const absolute = path.resolve(this.manifestPath);
    if (!fs.existsSync(absolute)) {
      return [];
    }
    const parsed: unknown = JSON.parse(fs.readFileSync(absolute, 'utf8'));
    if (!Array.isArray(parsed)) {
      throw new Error('manifest content must be a JSON array.');
    }
    return parsed;
  }

  private writeAtomically(entries: unknown[]): void {
    const absolute = path.resolve(this.manifestPath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const tmp = `${absolute}.tmp-${Date.now()}`;
    fs.writeFileSync(tmp, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, absolute);
  }
}
