#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');

function fixImports(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixImports(fullPath);
    } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      const filePath = path.join(dir, file.name);
      let content = fs.readFileSync(fullPath, 'utf8');
      
      // Calculate relative path from this file to src root
      const relPath = path.relative(projectRoot, fullPath);
      const depth = relPath.split(path.sep).length - 1; // number of directories from src root
      
      // Replace relative imports to gateways
      let newContent = content.replace(
        /from\s+['"](\.\.\/)+gateways\//g,
        (match, prefix) => {
          // Count the number of ../
          const levels = (match.match(/\.\.\//g) || []).length;
          // We need to go up to src root, then to gateways
          // Current file is at depth `depth` from src root
          // gateways is at depth 1 from src root (src/gateways/)
          // So we need to go up (depth - 1) levels
          const upLevels = Math.max(depth - 1, 0);
          const prefix = '../'.repeat(upLevels);
          return `from '${prefix}gateways/`;
        }
      );
      
      // Fix imports to domain/providers/catalog
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+domain\/providers\/catalog\//g,
        (match, prefix) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 2, 0); // domain is at depth 2 (src/domain/providers/catalog)
          const prefix2 = '../'.repeat(upLevels);
          return `from '${prefix2}domain/providers/catalog/`;
        }
      );
      
      // Fix imports to presentation/cli/commands
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+presentation\/cli\/commands\//g,
        (match, prefix) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 3, 0); // presentation/cli/commands is at depth 4
          const prefix2 = '../'.repeat(upLevels);
          return `from '${prefix2}presentation/cli/commands/`;
        }
      );
      
      // Fix imports to gateways (general)
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+gateways\//g,
        (match, prefix) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 1, 0);
          const prefix2 = '../'.repeat(upLevels);
          return `from '${prefix2}gateways/`;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${fullPath}`);
      }
    }
  }
}

console.log('Fixing imports...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');