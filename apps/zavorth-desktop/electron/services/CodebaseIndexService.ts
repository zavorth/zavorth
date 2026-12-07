import fs from 'node:fs/promises';
import path from 'node:path';

export interface IndexedSymbol {
  readonly name: string;
  readonly kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'symbol';
  readonly filePath: string;
  readonly relativePath: string;
  readonly line: number;
}

export interface IndexedImportEdge {
  readonly fromRelativePath: string;
  readonly specifier: string;
}

export interface CodebaseIndexStats {
  readonly workspacePath: string;
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly edgeCount: number;
  readonly durationMs: number;
}

export interface CodebaseQueryResult {
  readonly symbols: readonly IndexedSymbol[];
  readonly files: readonly string[];
  readonly relatedEdges: readonly IndexedImportEdge[];
  readonly stats: CodebaseIndexStats;
}

interface WorkspaceIndexSnapshot {
  readonly stats: CodebaseIndexStats;
  readonly files: readonly string[];
  readonly symbols: readonly IndexedSymbol[];
  readonly edges: readonly IndexedImportEdge[];
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.turbo',
  '.zavorth',
  'coverage',
]);

const INDEXABLE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mts',
  '.mjs',
  '.py',
  '.rs',
  '.go',
  '.css',
  '.json',
]);

const MAX_INDEXED_FILES = 2500;
const MAX_FILE_BYTES = 256 * 1024;

function extractFileSymbolsAndImports(
  filePath: string,
  relativePath: string,
  content: string,
): { readonly symbols: readonly IndexedSymbol[]; readonly edges: readonly IndexedImportEdge[] } {
  const symbols: IndexedSymbol[] = [];
  const edges: IndexedImportEdge[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const lineNum = i + 1;

    const importMatch = /^\s*import\s+.*?\s+from\s+['"]([^'"]+)['"]/.exec(line);
    if (importMatch?.[1]) {
      edges.push({ fromRelativePath: relativePath, specifier: importMatch[1] });
      continue;
    }

    const declMatch =
      /^\s*(?:export\s+)?(?:async\s+)?(function|class|interface|type|const|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(
        line,
      ) ?? /^\s*(?:pub\s+)?(?:async\s+)?(fn|struct|enum|trait|def)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);

    if (declMatch?.[1] && declMatch[2]) {
      const rawKind = declMatch[1];
      const kind: IndexedSymbol['kind'] =
        rawKind === 'function' || rawKind === 'fn' || rawKind === 'def'
          ? 'function'
          : rawKind === 'class' || rawKind === 'struct'
          ? 'class'
          : rawKind === 'interface' || rawKind === 'trait'
          ? 'interface'
          : rawKind === 'type'
          ? 'type'
          : rawKind === 'const'
          ? 'const'
          : 'symbol';
      symbols.push({
        name: declMatch[2],
        kind,
        filePath,
        relativePath,
        line: lineNum,
      });
    }
  }

  return { symbols, edges };
}

export class CodebaseIndexService {
  private readonly cache = new Map<string, WorkspaceIndexSnapshot>();

  public async buildIndex(workspacePath: string): Promise<CodebaseIndexStats> {
    const started = Date.now();
    const root = path.resolve(workspacePath);
    const files: string[] = [];
    const symbols: IndexedSymbol[] = [];
    const edges: IndexedImportEdge[] = [];

    const walk = async (dir: string): Promise<void> => {
      if (files.length >= MAX_INDEXED_FILES) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (files.length >= MAX_INDEXED_FILES) break;
        if (entry.isDirectory()) {
          if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
            await walk(path.join(dir, entry.name));
          }
          continue;
        }
        const ext = path.extname(entry.name).toLowerCase();
        if (!INDEXABLE_EXTENSIONS.has(ext)) continue;

        const fullPath = path.join(dir, entry.name);
        const relativePath = path.relative(root, fullPath).replace(/\\/g, '/');
        files.push(relativePath);

        try {
          const stat = await fs.stat(fullPath);
          if (stat.size > MAX_FILE_BYTES) continue;
          const content = await fs.readFile(fullPath, 'utf8');
          const extracted = extractFileSymbolsAndImports(fullPath, relativePath, content);
          for (const sym of extracted.symbols) symbols.push(sym);
          for (const edge of extracted.edges) edges.push(edge);
        } catch {
          // skip unreadable file
        }
      }
    };

    await walk(root);

    const stats: CodebaseIndexStats = {
      workspacePath: root,
      fileCount: files.length,
      symbolCount: symbols.length,
      edgeCount: edges.length,
      durationMs: Math.max(1, Date.now() - started),
    };

    this.cache.set(root, { stats, files, symbols, edges });
    return stats;
  }

  public async query(workspacePath: string, rawQuery: string, limit = 25): Promise<CodebaseQueryResult> {
    const root = path.resolve(workspacePath);
    let snapshot = this.cache.get(root);
    if (!snapshot) {
      await this.buildIndex(root);
      snapshot = this.cache.get(root);
    }
    if (!snapshot) {
      return {
        symbols: [],
        files: [],
        relatedEdges: [],
        stats: { workspacePath: root, fileCount: 0, symbolCount: 0, edgeCount: 0, durationMs: 0 },
      };
    }

    const q = rawQuery.trim().toLowerCase();
    if (!q) {
      return {
        symbols: snapshot.symbols.slice(0, limit),
        files: snapshot.files.slice(0, limit),
        relatedEdges: snapshot.edges.slice(0, limit),
        stats: snapshot.stats,
      };
    }

    const matchedSymbols = snapshot.symbols
      .filter((s) => s.name.toLowerCase().includes(q) || s.relativePath.toLowerCase().includes(q))
      .sort((a, b) => {
        const aExact = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bExact = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return aExact - bExact;
      })
      .slice(0, limit);

    const matchedFiles = snapshot.files
      .filter((f) => f.toLowerCase().includes(q))
      .slice(0, limit);

    const relatedFiles = new Set<string>([
      ...matchedSymbols.map((s) => s.relativePath),
      ...matchedFiles,
    ]);
    const relatedStems = new Set<string>(
      [...relatedFiles].map((rel) => path.basename(rel, path.extname(rel)).toLowerCase()),
    );
    const relatedEdges = snapshot.edges
      .filter((e) => {
        if (relatedFiles.has(e.fromRelativePath) || e.specifier.toLowerCase().includes(q)) {
          return true;
        }
        const specStem = path.basename(e.specifier, path.extname(e.specifier)).toLowerCase();
        return relatedStems.has(specStem);
      })
      .slice(0, limit);

    return {
      symbols: matchedSymbols,
      files: matchedFiles,
      relatedEdges,
      stats: snapshot.stats,
    };
  }
}

export const codebaseIndexService = new CodebaseIndexService();
