import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { UniversalConfigParser, type ConfigFormat } from './UniversalConfigParser.js';
import { logger } from '../../../../logger.js';

export interface DiscoveredConfigDomain {
  readonly id: string;
  readonly name: string;
  readonly filePath: string;
  readonly format: ConfigFormat;
  readonly lastModifiedMs: number;
  readonly sampleData: Record<string, unknown>;
}

export interface DynamicDomainScannerOptions {
  readonly roots?: readonly string[];
  readonly maxDepth?: number;
  readonly cacheTtlMs?: number;
  readonly enabled?: boolean;
}

export class DynamicDomainScanner {
  private readonly roots: readonly string[];
  private readonly maxDepth: number;
  private readonly cacheTtlMs: number;
  private readonly enabled: boolean;

  private cachedDomains: DiscoveredConfigDomain[] = [];
  private lastScanMs = 0;

  constructor(options?: DynamicDomainScannerOptions) {
    this.enabled = options?.enabled ?? false;

    // Scoped strictly to canonical configuration locations (never crawling entire repo root)
    const defaultRoots = [
      path.resolve(os.homedir(), '.zavorth', 'sparks'),
      path.resolve(os.homedir(), '.zavorth', 'bots'),
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig'),
      path.resolve(process.cwd(), 'config'),
    ];

    this.roots = options?.roots ?? defaultRoots;
    this.maxDepth = options?.maxDepth ?? 2;
    this.cacheTtlMs = options?.cacheTtlMs ?? 5000;
  }

  public scan(force = false): readonly DiscoveredConfigDomain[] {
    if (!this.enabled) {
      return [];
    }

    const now = Date.now();
    if (!force && this.cachedDomains.length > 0 && now - this.lastScanMs < this.cacheTtlMs) {
      return this.cachedDomains;
    }

    const results: DiscoveredConfigDomain[] = [];
    const seenPaths = new Set<string>();

    for (const root of this.roots) {
      if (!fs.existsSync(root)) continue;
      this.scanDirectoryRecursive(root, 0, results, seenPaths);
    }

    this.cachedDomains = results;
    this.lastScanMs = now;
    return results;
  }

  public getDomainById(id: string): DiscoveredConfigDomain | null {
    if (!this.enabled) return null;
    const domains = this.scan();
    const cleanId = id.trim().toLowerCase();
    return domains.find((d) => d.id.toLowerCase() === cleanId) ?? null;
  }

  private scanDirectoryRecursive(
    currentDir: string,
    currentDepth: number,
    accumulator: DiscoveredConfigDomain[],
    seen: Set<string>,
  ): void {
    if (currentDepth > this.maxDepth) return;

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === 'dist' ||
          entry.name === 'build' ||
          entry.name === '.turbo'
        ) {
          continue;
        }
        this.scanDirectoryRecursive(fullPath, currentDepth + 1, accumulator, seen);
        continue;
      }

      if (!entry.isFile() || seen.has(fullPath)) continue;

      const isKnownConfigFile = this.isConfigFile(entry.name);
      if (!isKnownConfigFile) continue;

      try {
        const stats = fs.statSync(fullPath);
        if (stats.size > 1024 * 512) continue; // Skip files > 512KB for security/perf

        const content = fs.readFileSync(fullPath, 'utf8');
        const parsed = UniversalConfigParser.parse(content, fullPath);

        if (parsed.format !== 'raw' && Object.keys(parsed.data).length > 0) {
          seen.add(fullPath);
          const domainId = this.deriveDomainId(fullPath);
          accumulator.push({
            id: domainId,
            name: path.basename(fullPath),
            filePath: fullPath,
            format: parsed.format,
            lastModifiedMs: stats.mtimeMs,
            sampleData: parsed.data,
          });
        }
      } catch (error) { logger.debug('Safe degrade on unreadable or locked file', error); }
    }
  }

  private isConfigFile(fileName: string): boolean {
    const lower = fileName.toLowerCase();
    if (lower.startsWith('.env')) return true;
    if (lower.endsWith('.json') || lower.endsWith('.yaml') || lower.endsWith('.yml')) return true;
    if (lower.endsWith('.toml') || lower.endsWith('.ini')) return true;
    if (lower === 'spark.json' || lower === 'soul.md' || lower === 'routines.json') return true;
    return false;
  }

  private deriveDomainId(filePath: string): string {
    const base = path.basename(filePath, path.extname(filePath));
    const parentDir = path.basename(path.dirname(filePath));

    if (base === 'spark' || base === 'soul' || base === 'routines') {
      return `spark:${parentDir}:${base}`;
    }
    if (filePath.includes('.zavorth')) {
      return `dot_zavorth:${parentDir}_${base}`;
    }
    return `${parentDir}:${base}`.replace(/[^a-zA-Z0-9_:-]/g, '_');
  }
}
