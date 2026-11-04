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
      
      let newContent = content;
      
      // Replace relative imports to gateways
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+gateways\//g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 1, 0);
          const prefix = '../'.repeat(upLevels);
          return `from '${prefix}gateways/`;
        }
      );
      
      // Fix imports to domain/providers/catalog
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+domain\/providers\/catalog\//g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 2, 0);
          const prefix = '../'.repeat(upLevels);
          return `from '${prefix}domain/providers/catalog/`;
        }
      );
      
      // Fix imports to presentation/cli/commands
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+presentation\/cli\/commands\//g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 3, 0);
          const prefix = '../'.repeat(upLevels);
          return `from '${prefix}presentation/cli/commands/`;
        }
      );
      
      // Fix imports to gateways (general)
      newContent = newContent.replace(
        /from\s+['"](\.\.\/)+gateways\//g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(depth - 1, 0);
          const prefix = '../'.repeat(upLevels);
          return `from '${prefix}gateways/`;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${fullPath}`);
      }
    }
  }
}

console.log('Rewriting imports...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');