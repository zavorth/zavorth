#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');

function getAliasForPath(relPath) {
  // Convert relative import path to @zavorth alias
  // relPath is like '../../domain/providers/catalog/Something.ts'
  
  // Remove leading ../ or ./
  let cleanPath = relPath.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '');
  
  // Map to appropriate @zavorth alias
  if (cleanPath.startsWith('gateways/')) {
    return `@zavorth/gateways/${cleanPath.slice('gateways/'.length)}`;
  }
  if (cleanPath.startsWith('domain/providers/catalog/')) {
    return `@zavorth/domain/providers/catalog/${cleanPath.slice('domain/providers/catalog/'.length)}`;
  }
  if (cleanPath.startsWith('domain/providers/application/')) {
    return `@zavorth/domain/providers/application/${cleanPath.slice('domain/providers/application/'.length)}`;
  }
  if (cleanPath.startsWith('domain/providers/infrastructure/')) {
    return `@zavorth/domain/providers/infrastructure/${cleanPath.slice('domain/providers/infrastructure/'.length)}`;
  }
  if (cleanPath.startsWith('domain/providers/domain/')) {
    return `@zavorth/domain/providers/domain/${cleanPath.slice('domain/providers/domain/'.length)}`;
  }
  if (cleanPath.startsWith('domain/providers/')) {
    return `@zavorth/domain/providers/${cleanPath.slice('domain/providers/'.length)}`;
  }
  if (cleanPath.startsWith('domain/execution/infrastructure/commands/')) {
    return `@zavorth/domain/execution/infrastructure/commands/${cleanPath.slice('domain/execution/infrastructure/commands/'.length)}`;
  }
  if (cleanPath.startsWith('domain/execution/infrastructure/')) {
    return `@zavorth/domain/execution/infrastructure/${cleanPath.slice('domain/execution/infrastructure/'.length)}`;
  }
  if (cleanPath.startsWith('domain/execution/')) {
    return `@zavorth/domain/execution/${cleanPath.slice('domain/execution/'.length)}`;
  }
  if (cleanPath.startsWith('domain/channels/')) {
    return `@zavorth/domain/channels/${cleanPath.slice('domain/channels/'.length)}`;
  }
  if (cleanPath.startsWith('domain/surface/')) {
    return `@zavorth/domain/surface/${cleanPath.slice('domain/surface/'.length)}`;
  }
  if (cleanPath.startsWith('domain/governance/')) {
    return `@zavorth/domain/governance/${cleanPath.slice('domain/governance/'.length)}`;
  }
  if (cleanPath.startsWith('domain/ecosystem/')) {
    return `@zavorth/domain/ecosystem/${cleanPath.slice('domain/ecosystem/'.length)}`;
  }
  if (cleanPath.startsWith('domain/value-hub/')) {
    return `@zavorth/domain/value-hub/${cleanPath.slice('domain/value-hub/'.length)}`;
  }
  if (cleanPath.startsWith('domain/progress/')) {
    return `@zavorth/domain/progress/${cleanPath.slice('domain/progress/'.length)}`;
  }
  if (cleanPath.startsWith('domain/')) {
    return `@zavorth/domain/${cleanPath.slice('domain/'.length)}`;
  }
  if (cleanPath.startsWith('presentation/cli/commands/')) {
    return `@zavorth/presentation/cli/commands/${cleanPath.slice('presentation/cli/commands/'.length)}`;
  }
  if (cleanPath.startsWith('presentation/cli/launcher/')) {
    return `@zavorth/presentation/cli/launcher/${cleanPath.slice('presentation/cli/launcher/'.length)}`;
  }
  if (cleanPath.startsWith('presentation/cli/')) {
    return `@zavorth/presentation/cli/${cleanPath.slice('presentation/cli/'.length)}`;
  }
  if (cleanPath.startsWith('presentation/')) {
    return `@zavorth/presentation/${cleanPath.slice('presentation/'.length)}`;
  }
  if (cleanPath.startsWith('providers/catalog/')) {
    return `@zavorth/providers/catalog/${cleanPath.slice('providers/catalog/'.length)}`;
  }
  if (cleanPath.startsWith('providers/adapters/')) {
    return `@zavorth/providers/adapters/${cleanPath.slice('providers/adapters/'.length)}`;
  }
  if (cleanPath.startsWith('providers/infrastructure/')) {
    return `@zavorth/providers/infrastructure/${cleanPath.slice('providers/infrastructure/'.length)}`;
  }
  if (cleanPath.startsWith('providers/')) {
    return `@zavorth/providers/${cleanPath.slice('providers/'.length)}`;
  }
  if (cleanPath.startsWith('adapters/channels/')) {
    return `@zavorth/adapters/channels/${cleanPath.slice('adapters/channels/'.length)}`;
  }
  if (cleanPath.startsWith('adapters/')) {
    return `@zavorth/adapters/${cleanPath.slice('adapters/'.length)}`;
  }
  if (cleanPath.startsWith('shared/config/')) {
    return `@zavorth/shared/config/${cleanPath.slice('shared/config/'.length)}`;
  }
  if (cleanPath.startsWith('shared/infrastructure/')) {
    return `@zavorth/shared/infrastructure/${cleanPath.slice('shared/infrastructure/'.length)}`;
  }
  if (cleanPath.startsWith('shared/runtime/')) {
    return `@zavorth/shared/runtime/${cleanPath.slice('shared/runtime/'.length)}`;
  }
  if (cleanPath.startsWith('shared/')) {
    return `@zavorth/shared/${cleanPath.slice('shared/'.length)}`;
  }
  if (cleanPath.startsWith('execution/')) {
    return `@zavorth/execution/${cleanPath.slice('execution/'.length)}`;
  }
  if (cleanPath.startsWith('orchestrator/')) {
    return `@zavorth/orchestrator/${cleanPath.slice('orchestrator/'.length)}`;
  }
  if (cleanPath.startsWith('services/')) {
    return `@zavorth/services/${cleanPath.slice('services/'.length)}`;
  }
  if (cleanPath.startsWith('bootstrap/')) {
    return `@zavorth/bootstrap/${cleanPath.slice('bootstrap/'.length)}`;
  }
  if (cleanPath.startsWith('config/')) {
    return `@zavorth/config/${cleanPath.slice('config/'.length)}`;
  }
  if (cleanPath.startsWith('cli/')) {
    return `@zavorth/cli/${cleanPath.slice('cli/'.length)}`;
  }
  if (cleanPath.startsWith('nodes/')) {
    return `@zavorth/nodes/${cleanPath.slice('nodes/'.length)}`;
  }
  if (cleanPath.startsWith('loop/')) {
    return `@zavorth/loop/${cleanPath.slice('loop/'.length)}`;
  }
  if (cleanPath.startsWith('hardware/')) {
    return `@zavorth/hardware/${cleanPath.slice('hardware/'.length)}`;
  }
  if (cleanPath.startsWith('autonomy/')) {
    return `@zavorth/autonomy/${cleanPath.slice('autonomy/'.length)}`;
  }
  if (cleanPath.startsWith('composition/')) {
    return `@zavorth/composition/${cleanPath.slice('composition/'.length)}`;
  }
  if (cleanPath.startsWith('sdk/')) {
    return `@zavorth/sdk/${cleanPath.slice('sdk/'.length)}`;
  }
  if (cleanPath.startsWith('project-workspace/')) {
    return `@zavorth/project-workspace/${cleanPath.slice('project-workspace/'.length)}`;
  }
  if (cleanPath.startsWith('storage/')) {
    return `@zavorth/storage/${cleanPath.slice('storage/'.length)}`;
  }
  if (cleanPath.startsWith('acp/')) {
    return `@zavorth/acp/${cleanPath.slice('acp/'.length)}`;
  }
  if (cleanPath.startsWith('ai-gateway/')) {
    return `@zavorth/ai-gateway/${cleanPath.slice('ai-gateway/'.length)}`;
  }
  if (cleanPath.startsWith('mcp/')) {
    return `@zavorth/mcp/${cleanPath.slice('mcp/'.length)}`;
  }
  if (cleanPath.startsWith('monitoring/')) {
    return `@zavorth/monitoring/${cleanPath.slice('monitoring/'.length)}`;
  }
  if (cleanPath.startsWith('observability/')) {
    return `@zavorth/observability/${cleanPath.slice('observability/'.length)}`;
  }
  if (cleanPath.startsWith('patch/')) {
    return `@zavorth/patch/${cleanPath.slice('patch/'.length)}`;
  }
  if (cleanPath.startsWith('policy/')) {
    return `@zavorth/policy/${cleanPath.slice('policy/'.length)}`;
  }
  if (cleanPath.startsWith('identity/')) {
    return `@zavorth/identity/${cleanPath.slice('identity/'.length)}`;
  }
  if (cleanPath.startsWith('isolation/')) {
    return `@zavorth/isolation/${cleanPath.slice('isolation/'.length)}`;
  }
  if (cleanPath.startsWith('voice/')) {
    return `@zavorth/voice/${cleanPath.slice('voice/'.length)}`;
  }
  if (cleanPath.startsWith('skills/')) {
    return `@zavorth/skills/${cleanPath.slice('skills/'.length)}`;
  }
  if (cleanPath.startsWith('core/')) {
    return `@zavorth/core/${cleanPath.slice('core/'.length)}`;
  }
  if (cleanPath.startsWith('agent/')) {
    return `@zavorth/agent/${cleanPath.slice('agent/'.length)}`;
  }
  if (cleanPath.startsWith('agents/')) {
    return `@zavorth/agents/${cleanPath.slice('agents/'.length)}`;
  }
  if (cleanPath.startsWith('mesh/')) {
    return `@zavorth/mesh/${cleanPath.slice('mesh/'.length)}`;
  }
  if (cleanPath.startsWith('canvas/')) {
    return `@zavorth/canvas/${cleanPath.slice('canvas/'.length)}`;
  }
  if (cleanPath.startsWith('runtime/')) {
    return `@zavorth/runtime/${cleanPath.slice('runtime/'.length)}`;
  }
  if (cleanPath.startsWith('i18n/')) {
    return `@zavorth/i18n/${cleanPath.slice('i18n/'.length)}`;
  }
  
  // Default: use catch-all @zavorth/*
  return `@zavorth/${cleanPath}`;
}

function fixImports(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixImports(fullPath);
    } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Find all import/export statements with relative paths
      // Match: from './xxx' or from '../xxx' or import('./xxx') or require('./xxx')
      const importRegex = /(from\s+['"]|import\(['"]|require\(['"])(\.?\.[\/\\])([^'"\)]+)['"]/g;
      
      newContent = newContent.replace(importRegex, (match, prefix, dots, rest) => {
        // Get the full relative path
        const relPath = dots + rest;
        // Remove trailing .ts or .js extension
        const cleanRelPath = relPath.replace(/\.(ts|js)$/, '');
        const alias = getAliasForPath(cleanRelPath);
        return `${prefix}${alias}`;
      });
      
      // Also handle export * from '...'
      const exportRegex = /(export\s+\*\s+from\s+['"])(\.?\.[\/\\])([^'"\)]+)['"]/g;
      newContent = newContent.replace(exportRegex, (match, prefix, dots, rest) => {
        const relPath = dots + rest;
        const cleanRelPath = relPath.replace(/\.(ts|js)$/, '');
        const alias = getAliasForPath(cleanRelPath);
        return `${prefix}${alias}`;
      });
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${fullPath}`);
      }
    }
  }
}

console.log('Rewriting ALL relative imports to @zavorth path aliases...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');