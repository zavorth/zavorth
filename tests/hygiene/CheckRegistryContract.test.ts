/**
 * Registry contract: every check registered in scripts/registry/checks.json must
 * resolve to a script that exists on disk, stay inside scripts/ and carry a
 * description. This guards the failure mode that once left 172 checkers pointing
 * at renamed or deleted scripts without any gate noticing.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../');
const registryPath = path.join(root, 'scripts', 'registry', 'checks.json');
const SUPPORTED_EXTENSIONS = ['.ts', '.tsx', '.mjs', '.cjs', '.js'];

type CheckerEntry = {
  script?: string;
  description?: string;
};

type Registry = {
  checkers?: Record<string, CheckerEntry>;
};

const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as Registry;
const entries = Object.entries(registry.checkers ?? {});

describe('check registry contract', () => {
  it('registers at least one checker', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it('points every checker at an existing script inside scripts/', () => {
    const broken = entries
      .map(([id, entry]) => ({ id, script: String(entry.script ?? '').trim() }))
      .filter(({ script }) => {
        if (!script) return true;
        const normalized = script.replace(/\\/g, '/');
        if (!normalized.startsWith('scripts/')) return true;
        if (!SUPPORTED_EXTENSIONS.includes(path.extname(normalized))) return true;
        return !fs.existsSync(path.join(root, normalized));
      })
      .map(({ id, script }) => `${id} -> ${script || '(no script)'}`);

    expect(broken).toEqual([]);
  });

  it('describes every checker', () => {
    const undocumented = entries
      .filter(([, entry]) => String(entry.description ?? '').trim().length === 0)
      .map(([id]) => id);

    expect(undocumented).toEqual([]);
  });
});
