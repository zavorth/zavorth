// Esbuild plugin to handle dynamic requires in ProviderRuntimeConfigPort and other files
// Resolves dynamic requires at build time so they're included in the bundle

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

export const dynamicRequirePlugin = {
  name: 'dynamic-require',
  setup(build) {
    // Handle all dynamic requires for shared/config/*
    build.onResolve({ filter: /^(\.\.\/){3,}shared\/config\// }, (args) => {
      // Extract the relative path from the shared/config directory
      const match = args.path.match(/(?:shared\/config\/)(.*)/);
      if (!match) return null;
      
      const configPath = match[1]; // e.g., "index.js", "sections/providerConfig.js", "zavorthYaml.js"
      const absolutePath = path.join(projectRoot, 'src', 'shared', 'config', configPath.replace(/\.js$/, '.ts'));
      
      return {
        path: absolutePath,
        external: false,
      };
    });

    // Handle shared/config/index specifically
    build.onResolve({ filter: /^(\.\.\/){3,}shared\/config\/index$/ }, () => {
      return {
        path: path.join(projectRoot, 'src', 'shared', 'config', 'index.ts'),
        external: false,
      };
    });

    // Handle shared/config/sections/providerConfig
    build.onResolve({ filter: /^(\.\.\/){3,}shared\/config\/sections\/providerConfig$/ }, () => {
      return {
        path: path.join(projectRoot, 'src', 'shared', 'config', 'sections', 'providerConfig.ts'),
        external: false,
      };
    });

    // Handle runtime/agent/tools/UnifiedToolSearchEngine
    build.onResolve({ filter: /^(\.\.\/){3,}runtime\/agent\/tools\/UnifiedToolSearchEngine(\.js)?$/ }, () => {
      return {
        path: path.join(projectRoot, 'src', 'runtime', 'agent', 'tools', 'UnifiedToolSearchEngine.ts'),
        external: false,
      };
    });

    // Handle infrastructure/providers/ProviderControlPlaneOpsBridge
    build.onResolve({ filter: /^(\.\.\/){3,}infrastructure\/providers\/ProviderControlPlaneOpsBridge(\.js)?$/ }, () => {
      return {
        path: path.join(projectRoot, 'src', 'domain', 'execution', 'infrastructure', 'providers', 'ProviderControlPlaneOpsBridge.ts'),
        external: false,
      };
    });
  },
};