// Builds the Electron main and preload bundles.
//
// The main process consumes the shared Gateway client as source, so the main
// bundle crosses the desktop's own directory. A bundler is the only tool that
// can follow that import without turning the type checker into an emitter.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(appDir, 'dist-electron');
const tsconfig = path.join(appDir, 'tsconfig.electron.json');
const { version } = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));

// The optional native accelerators of `ws` stay external: the library loads
// them in a try/catch and works without them. `get-windows` (HUD window
// enumeration) also stays external: its NAPI binding is loaded at runtime
// from beside the app (see package-desktop.mjs), never bundled.
const external = ['electron', 'bufferutil', 'utf-8-validate', 'get-windows'];

const define = { __DESKTOP_VERSION__: JSON.stringify(version) };
const nodeRequireBanner = [
  "import { createRequire as __zavorthCreateRequire } from 'node:module';",
  'const require = __zavorthCreateRequire(import.meta.url);',
].join('\n');

fs.rmSync(outDir, { recursive: true, force: true });

await build({
  entryPoints: {
    main: path.join(appDir, 'electron/main.ts'),
    'profile-backend': path.join(appDir, 'electron/bridge/gateway/ProfileBackendWorker.ts'),
  },
  // The voice-dictation runtime (loaded by literal require from the
  // repository `src/`) imports `@zavorth/config/*`, which the root
  // tsconfig maps to `src/shared/config/*`. Mirror that one alias here
  // so the bundle closes without dragging the runtime graph into the
  // desktop typecheck.
  alias: {
    '@zavorth/config': path.join(appDir, '..', '..', 'src', 'shared', 'config'),
  },
  outdir: outDir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  tsconfig,
  define,
  external,
  banner: { js: nodeRequireBanner },
  logLevel: 'warning',
});

// Electron loads a sandboxed preload as CommonJS.
await build({
  entryPoints: { preload: path.join(appDir, 'electron/preload.ts') },
  outfile: path.join(outDir, 'preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  tsconfig,
  define,
  external,
  logLevel: 'warning',
});
