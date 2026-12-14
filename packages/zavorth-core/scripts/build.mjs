#!/usr/bin/env node
/**
 * Dual CJS + ESM + .d.ts builder for `@zavorth/core` (ADR-063).
 *
 * Emits zero-dependency `.cjs`, `.mjs`, and `.d.ts` entrypoints under
 * `packages/zavorth-core/dist/` so Node >= 20 CJS, ESM, Vite, Vitest, Jest,
 * `dist-standalone`, and `npm pack` tarballs all resolve `@zavorth/core`
 * without warnings or format collisions.
 *
 * Passing `--dist-package-types` writes `{ "type": "module" }` to
 * `dist/packages/code/shared/package.json` when compiled by `tsconfig.core.json`,
 * preventing `[MODULE_TYPELESS_PACKAGE_JSON]` warnings on Node >= 20.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pkgDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(pkgDir, '..', '..');

const ENTRYPOINTS = [
  { entry: 'src/index.ts', outBase: 'index' },
  { entry: 'src/contracts/index.ts', outBase: 'contracts/index' },
  { entry: 'src/domain/effort/index.ts', outBase: 'domain/effort/index' },
  { entry: 'src/domain/approval/index.ts', outBase: 'domain/approval/index' },
  { entry: 'src/domain/agents/index.ts', outBase: 'domain/agents/index' },
  { entry: 'src/domain/marketplace/index.ts', outBase: 'domain/marketplace/index' },
  { entry: 'src/domain/failure/index.ts', outBase: 'domain/failure/index' },
  { entry: 'src/domain/actions/index.ts', outBase: 'domain/actions/index' },
  { entry: 'src/domain/keybinds/index.ts', outBase: 'domain/keybinds/index' },
  { entry: 'src/domain/system-prompt/index.ts', outBase: 'domain/system-prompt/index' },
  { entry: 'src/domain/execution-contracts/index.ts', outBase: 'domain/execution-contracts/index' },
  { entry: 'src/infrastructure/gateway/index.ts', outBase: 'infrastructure/gateway/index' },
];

function ensureDistPackageTypes() {
  const targetDir = path.join(repoRoot, 'dist', 'packages', 'code', 'shared');
  if (!fs.existsSync(targetDir)) {
    return;
  }
  const targetPkg = path.join(targetDir, 'package.json');
  const desired = `${JSON.stringify({ type: 'module' }, null, 2)}\n`;
  if (!fs.existsSync(targetPkg) || fs.readFileSync(targetPkg, 'utf8') !== desired) {
    fs.writeFileSync(targetPkg, desired, 'utf8');
  }
}

async function buildCorePackage() {
  const require = createRequire(import.meta.url);
  const esbuild = require(path.join(repoRoot, 'node_modules', 'esbuild'));
  const distDir = path.join(pkgDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });

  await Promise.all(
    ENTRYPOINTS.flatMap(({ entry, outBase }) => {
      const absEntry = path.join(pkgDir, entry);
      const outCjs = path.join(distDir, `${outBase}.cjs`);
      const outMjs = path.join(distDir, `${outBase}.mjs`);
      fs.mkdirSync(path.dirname(outCjs), { recursive: true });
      return [
        esbuild.build({
          entryPoints: [absEntry],
          outfile: outCjs,
          bundle: true,
          platform: 'neutral',
          mainFields: ['module', 'main'],
          format: 'cjs',
          target: 'node20',
          sourcemap: false,
        }),
        esbuild.build({
          entryPoints: [absEntry],
          outfile: outMjs,
          bundle: true,
          platform: 'neutral',
          mainFields: ['module', 'main'],
          format: 'esm',
          target: 'es2022',
          sourcemap: false,
        }),
      ];
    }),
  );

  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  const tscResult = spawnSync(
    process.execPath,
    [tscBin, '-p', path.join(pkgDir, 'tsconfig.build.json')],
    { cwd: pkgDir, stdio: 'inherit' },
  );
  if (tscResult.status !== 0) {
    process.exit(tscResult.status ?? 1);
  }
}

if (process.argv.includes('--dist-package-types')) {
  ensureDistPackageTypes();
} else {
  await buildCorePackage();
}
