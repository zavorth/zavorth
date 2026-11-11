// Build-time transform for ProviderRuntimeConfigPort and ToolSearchToolDescriptor.
// Replaces dynamic requires with static imports at build time, and resolves
// @zavorth/* aliases so esbuild can bundle them instead of externalising.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

// Resolve @zavorth/shared-config/* to dist/src/shared/config/ (or src/ fallback)
function resolveSharedConfig(specifier) {
  const subpath = specifier.replace(/^@zavorth\/shared-config\//, '');
  const candidates = [
    path.join(projectRoot, 'dist', 'src', 'shared', 'config', `${subpath}.js`),
    path.join(projectRoot, 'dist', 'src', 'shared', 'config', `${subpath}.ts`),
    path.join(projectRoot, 'src', 'shared', 'config', `${subpath}.ts`),
    path.join(projectRoot, 'src', 'shared', 'config', `${subpath}.js`),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return { path: c, external: false };
    }
  }
  return null;
}

// Resolve @zavorth/config/* to dist/src/shared/config/ (back-compat alias)
function resolveConfig(specifier) {
  const subpath = specifier.replace(/^@zavorth\/config\//, '');
  const candidates = [
    path.join(projectRoot, 'dist', 'src', 'shared', 'config', `${subpath}.js`),
    path.join(projectRoot, 'dist', 'src', 'shared', 'config', `${subpath}.ts`),
    path.join(projectRoot, 'src', 'shared', 'config', `${subpath}.ts`),
    path.join(projectRoot, 'src', 'shared', 'config', `${subpath}.js`),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return { path: c, external: false };
    }
  }
  return null;
}

export const providerRuntimeConfigTransformPlugin = {
  name: 'provider-runtime-config-transform',
  setup(build) {
    // --- Resolve @zavorth/shared-config/* aliases ---
    build.onResolve({ filter: /^@zavorth\/shared-config\// }, (args) => {
      return resolveSharedConfig(args.path);
    });

    // --- Resolve @zavorth/config/* aliases ---
    build.onResolve({ filter: /^@zavorth\/config\// }, (args) => {
      return resolveConfig(args.path);
    });

    // --- Resolve @zavorth/runtime-agent-tools alias ---
    build.onResolve({ filter: /^@zavorth\/runtime-agent-tools\/UnifiedToolSearchEngine$/ }, () => {
      const candidate = path.join(projectRoot, 'src', 'runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.ts');
      if (fs.existsSync(candidate)) {
        return { path: candidate, external: false };
      }
      return null;
    });

    // --- Transform dynamic requires in .ts and .js files ---
    build.onLoad({ filter: /\.(ts|js)$/ }, async (args) => {
      // Skip node_modules to avoid unnecessary work
      if (args.path.includes('node_modules')) {
        return null;
      }

      const content = await fs.promises.readFile(args.path, 'utf8');

      // Only process files that use dynamicRequire or reference shared/config
      if (
        !content.includes('dynamicRequire') &&
        !content.includes('shared/config') &&
        !content.includes('ProviderRuntimeConfig')
      ) {
        return null;
      }

      let transformed = content;

      // Remove the dynamicRequire declaration line
      transformed = transformed.replace(
        /const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;/g,
        ''
      );

      // Replace require('../../../../shared/config/index.js') with static alias
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/index\.js['"]\)/g,
        "require('@zavorth/shared-config/index.js')"
      );

      // Replace require('../../../../shared/config/sections/providerConfig.js')
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/sections\/providerConfig\.js['"]\)/g,
        "require('@zavorth/shared-config/sections/providerConfig.js')"
      );

      // Replace require('../../../../shared/config/sections/modelsConfig.js')
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/sections\/modelsConfig\.js['"]\)/g,
        "require('@zavorth/shared-config/sections/modelsConfig.js')"
      );

      // Replace require('../../../../shared/config/sections/runtimeEnv.js')
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/sections\/runtimeEnv\.js['"]\)/g,
        "require('@zavorth/shared-config/sections/runtimeEnv.js')"
      );

      // Replace require('../../../../shared/config/sections/channelConfig.js')
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/sections\/channelConfig\.js['"]\)/g,
        "require('@zavorth/shared-config/sections/channelConfig.js')"
      );

      // Replace require('../../../../shared/config/sections/instanceConfig.js')
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+shared\/config\/sections\/instanceConfig\.js['"]\)/g,
        "require('@zavorth/shared-config/sections/instanceConfig.js')"
      );

      // Replace ToolSearchToolDescriptor dynamic require
      if (!transformed.includes("from '@zavorth/runtime-agent-tools/UnifiedToolSearchEngine'")) {
        transformed = `import { UnifiedToolSearchEngine } from '@zavorth/runtime-agent-tools/UnifiedToolSearchEngine';\n${transformed}`;
      }
      transformed = transformed.replace(
        /require\(['"](\.\.\/)+runtime\/agent\/tools\/UnifiedToolSearchEngine\.js['"]\)/g,
        'UnifiedToolSearchEngine'
      );

      return {
        contents: transformed,
        loader: args.path.endsWith('.ts') ? 'ts' : 'js',
      };
    });
  },
};
