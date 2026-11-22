import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { governanceRoot } from './schemas.mjs';

export function resolveJestBinary(root = governanceRoot) {
  const local = path.join(root, 'node_modules', 'jest', 'bin', 'jest.js');
  if (fs.existsSync(local)) {
    return local;
  }
  const require = createRequire(import.meta.url);
  const packagePath = require.resolve('jest/package.json');
  return path.join(path.dirname(packagePath), 'bin', 'jest.js');
}
