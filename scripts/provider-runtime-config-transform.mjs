// Build-time transform for ProviderRuntimeConfigPort.ts and ToolSearchToolDescriptor.ts
// Replaces dynamic requires with static imports at build time

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

export const providerRuntimeConfigTransformPlugin = {
  name: 'provider-runtime-config-transform',
  setup(build) {
    // Transform ProviderRuntimeConfigPort.ts to replace dynamic requires with static imports
    build.onLoad({ filter: /ProviderRuntimeConfigPort\.ts$/ }, async (args) => {
      const content = await fs.promises.readFile(args.path, 'utf8');
      
      // Replace dynamic requires to static imports
      let transformed = content;
      
      // Replace the dynamic require pattern
      transformed = transformed.replace(
        /const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;/g,
        ''
      );
      
      // Replace loadConfigRoot
      transformed = transformed.replace(
        /function loadConfigRoot\(\): ConfigRoot \{\s*if \(cachedRoot\) \{\s*return cachedRoot;\s*\}\s*const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;\s*if \(typeof dynamicRequire !== 'function'\) \{\s*throw new ProviderRuntimeConfigUnavailableError\(\);\s*\}\s*cachedRoot = dynamicRequire\('(\.\.\/)+shared\/config\/index\.js'\) as ConfigRoot;\s*return cachedRoot;\s*\}/g,
        `import configRoot from '@zavorth/shared-config/index.js';\n  cachedRoot = configRoot;\n  return cachedRoot;`
      );
      
      // Replace loadProviderConfigSection
      transformed = transformed.replace(
        /function loadProviderConfigSection\(\): ProviderConfigSectionModule \{\s*if \(cachedProviderConfigSection\) \{\s*return cachedProviderConfigSection;\s*\}\s*const dynamicRequire: NodeRequire \| undefined = typeof require !== 'undefined'\s*\? require\s*:\s*\(globalThis as \{ require\?: NodeRequire \}\)\.require;\s*if \(typeof dynamicRequire !== 'function'\) \{\s*throw new ProviderRuntimeConfigUnavailableError\(\);\s*\}\s*cachedProviderConfigSection = dynamicRequire\('(\.\.\/)+shared\/config\/sections\/providerConfig\.js'\) as ProviderConfigSectionModule;\s*return cachedProviderConfigSection;\s*\}/g,
        `import providerConfigSection from '@zavorth/shared-config/sections/providerConfig.js';\n  cachedProviderConfigSection = providerConfigSection;\n  return cachedProviderConfigSection;`
      );
      
      return { contents: transformed, loader: 'ts' };
    });

    // Transform ToolSearchToolDescriptor to replace dynamic require (both .ts and .js files)
    build.onLoad({ filter: /ToolSearchToolDescriptor\.(ts|js)$/ }, async (args) => {
      const content = await fs.promises.readFile(args.path, 'utf8');
      
      let transformed = content;
      
      // Add import at the top if not already present (named import)
      if (!transformed.includes("from '@zavorth/runtime-agent-tools/UnifiedToolSearchEngine'")) {
        transformed = `import { UnifiedToolSearchEngine } from '@zavorth/runtime-agent-tools/UnifiedToolSearchEngine';\n${transformed}`;
      }
      
      // Replace the require call with the imported variable
      transformed = transformed.replace(
        /require\(['\"]\.\.\/\.\.\/\.\.\/runtime\/agent\/tools\/UnifiedToolSearchEngine\.js['\"]\)/g,
        'UnifiedToolSearchEngine'
      );
      
      return { contents: transformed, loader: args.path.endsWith('.ts') ? 'ts' : 'js' };
    });
    
    // Resolve the @zavorth/runtime-agent-tools alias
    build.onResolve({ filter: /^@zavorth\/runtime-agent-tools\/UnifiedToolSearchEngine$/ }, () => {
      return {
        path: path.join(projectRoot, 'src', 'runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.ts'),
        external: false,
      };
    });
  },
};