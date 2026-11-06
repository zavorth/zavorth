/**
 * Memory evidence — the facts the system gathers before deciding where a
 * memory belongs.
 *
 * Two of them are structural and therefore true:
 *
 * - A path of the project mentioned in the text binds the write to the
 *   project.
 * - A file the project graph knows and that lives inside the project tree
 *   binds the write to the project, even when the text only names the file.
 *
 * The third is accumulated use: a key the operator already wrote in other
 * anchors is a fact about the operator, not about one project.
 *
 * Every answer here is optional. When the project root is unknown or the
 * graph is empty, the service answers "no evidence" instead of guessing.
 */

import fs from 'node:fs';
import path from 'node:path';

import { normalizeAbsolutePath } from '../../domain/scope/MemoryScope.js';
import type {
  MemoryBoundEntity,
  MemoryEvidencePort,
} from '../../application/scope/MemoryWriteScopeResolver.js';

const PATH_TOKEN_SEPARATORS = /[\s"'`<>()[\]{},;=|]+/;

const WINDOWS_ABSOLUTE = /^[a-zA-Z]:[\\/]/;
const POSIX_ABSOLUTE = /^\//;

const isAbsolutePath = (token: string): boolean =>
  WINDOWS_ABSOLUTE.test(token) || POSIX_ABSOLUTE.test(token);

/**
 * The path-like tokens of a text, absolute and relative alike.
 *
 * Both separators are accepted, because the same project is written with
 * backslashes on Windows and with slashes everywhere else. The token is
 * returned in the canonical form (slashes), so the graph and the disk can be
 * asked about it without guessing the platform again.
 */
export const extractPathTokens = (text: string): string[] => {
  const tokens = String(text ?? '')
    .split(PATH_TOKEN_SEPARATORS)
    .map((token) => token.trim().replace(/\\/g, '/'))
    .filter((token) => token.length > 1 && token.includes('/'));
  return Array.from(new Set(tokens));
};

/**
 * Whether an absolute path lies inside a root. The comparison follows the
 * platform: Windows paths are case-insensitive, POSIX paths are not.
 */
export const isPathInside = (root: string, candidate: string): boolean => {
  let normalizedRoot: string;
  let normalizedCandidate: string;
  try {
    normalizedRoot = normalizeAbsolutePath(root);
    normalizedCandidate = normalizeAbsolutePath(candidate);
  } catch {
    return false;
  }

  const caseInsensitive = WINDOWS_ABSOLUTE.test(normalizedRoot);
  const left = caseInsensitive ? normalizedRoot.toLowerCase() : normalizedRoot;
  const right = caseInsensitive ? normalizedCandidate.toLowerCase() : normalizedCandidate;
  return right === left || right.startsWith(`${left}/`);
};

export type MemoryEvidenceServiceOptions = {
  /** Whether an absolute path exists on disk. Injected for tests. */
  fileExists?: (absolutePath: string) => boolean;
};

/**
 * The database the evidence is read from.
 *
 * Only two queries are asked of it, so only those two are part of the
 * contract: the runtime answers with the shared database, a test with the
 * private handle it owns, and the evidence service knows neither.
 */
export type MemoryEvidenceDatabase = () => Promise<{
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
}>;

export class MemoryEvidenceService implements MemoryEvidencePort {
  private readonly fileExists: (absolutePath: string) => boolean;

  constructor(
    private readonly database: MemoryEvidenceDatabase,
    options: MemoryEvidenceServiceOptions = {},
  ) {
    this.fileExists = options.fileExists ?? ((absolutePath) => fs.existsSync(absolutePath));
  }

  /**
   * The entities the text is bound to. Without a project root nothing can be
   * proven, so the answer is empty: the write stays in the anchor.
   */
  public async boundEntitiesFor(input: {
    scopeId: string;
    projectRoot: string | null;
    text: string;
  }): Promise<readonly MemoryBoundEntity[]> {
    const root = input.projectRoot?.trim();
    if (!root) {
      return [];
    }

    const tokens = extractPathTokens(input.text);
    const entities: MemoryBoundEntity[] = [];

    for (const token of tokens) {
      if (isAbsolutePath(token)) {
        if (isPathInside(root, token)) {
          entities.push({ id: token, kind: 'structural' });
        }
        continue;
      }

      const relativeId = token.replace(/^\.\//, '');
      if (!(await this.isKnownFile(relativeId))) {
        continue;
      }
      const absolute = path.join(root, relativeId);
      if (this.fileExists(absolute)) {
        entities.push({ id: relativeId, kind: 'graph' });
      }
    }

    return entities;
  }

  /** Distinct anchors where this key was already written for this user. */
  public async distinctAnchorsFor(input: { userId: string; key: string }): Promise<number> {
    const userId = String(input.userId ?? '').trim();
    const key = String(input.key ?? '').trim().toLowerCase();
    if (!userId || !key) {
      return 0;
    }

    const db = await this.database();
    const row = db.get<{ total: number }>(
      'SELECT COUNT(DISTINCT scope_id) AS total FROM user_memory WHERE user_id = ? AND key = ?',
      [userId, key],
    );
    return Number(row?.total ?? 0);
  }

  /** Whether the project graph knows a file with that relative id. */
  private async isKnownFile(relativeId: string): Promise<boolean> {
    const db = await this.database();
    const row = db.get<{ id: string }>(
      "SELECT id FROM mcc_nodes WHERE id = ? AND type = 'file'",
      [relativeId],
    );
    return Boolean(row?.id);
  }
}
