// Esbuild plugin to transform dynamic requires to static imports at build time
// This runs before bundling and transforms the source files

export const dynamicRequireTransformPlugin = {
  name: 'dynamic-require-transform',
  setup(build) {
    // Transform ProviderRuntimeConfigPort.ts to replace dynamic requires with static imports
    build.onLoad({ filter: /ProviderRuntimeConfigPort\.ts$/ }, async (args) => {
      const fs = require('fs');
      const content = await fs.promises.readFile(args.path, 'utf8');
      
      // Replace dynamic requires with static imports
      let transformed = content
        .replace(
          /const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;/g,
          ''
        )
        .replace(
          /if \(typeof dynamicRequire !== 'function'\) \{\s*throw new ProviderRuntimeConfigUnavailableError\(\);\s*\}\s*cachedRoot = dynamicRequire\('(\.\.\/)+shared\/config\/index\.js'\) as ConfigRoot;/g,
          "import configRoot from '@zavorth/shared-config/index.js';\n  cachedRoot = configRoot;"
        )
        .replace(
          /if \(typeof dynamicRequire !== 'function'\) \{\s*throw new ProviderRuntimeConfigUnavailableError\(\);\s*\}\s*cachedProviderConfigSection = dynamicRequire\('(\.\.\/)+shared\/config\/sections\/providerConfig\.js'\) as ProviderConfigSectionModule;/g,
          "import providerConfigSection from '@zavorth/shared-config/sections/providerConfig.js';\n  cachedProviderConfigSection = providerConfigSection;"
        )
        .replace(
          /const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;/g,
          ''
        )
        .replace(
          /if \(typeof dynamicRequire !== 'function'\) \{\s*throw new ProviderRuntimeConfigUnavailableError\(\);\s*\}\s*cachedProviderConfigSection = dynamicRequire\('(\.\.\/)+shared\/config\/sections\/providerConfig\.js'\) as ProviderConfigSectionModule;/g,
          "import providerConfigSection from '@zavorth/shared-config/sections/providerConfig.js';\n  cachedProviderConfigSection = providerConfigSection;"
        );
      
      return { contents: transformed, loader: 'ts' };
    });
  },
};