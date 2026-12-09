import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadZavorthYaml } from '../../../src/shared/config/zavorthYaml.js';

describe('Worktree sharedPaths configuration in zavorth.yaml', () => {
  it('parses worktree.sharedPaths entries cleanly', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-yaml-wt-'));
    try {
      fs.writeFileSync(
        path.join(tempDir, 'zavorth.yml'),
        'worktree:\n  sharedPaths:\n    - node_modules\n    - .next/cache\n',
        'utf8',
      );
      const parsed = loadZavorthYaml(tempDir);
      expect(parsed.worktree?.sharedPaths).toEqual(['node_modules', '.next/cache']);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
