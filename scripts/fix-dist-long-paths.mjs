#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');

function fixImports(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixImports(fullPath);
    } else if (file.name.endsWith('.js') || file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Fix long relative paths to shared/config
      newContent = newContent.replace(
        /require\(['"](\.\.\/)+shared\/config\/index\.js['"]\)/g,
        (match) => {
          // Count the number of ../
          const levels = (match.match(/\.\.\//g) || []).length;
          // shared/config is at depth 2 from src root (src/shared/config)
          // We need to go up to src root then down to shared/config
          const upLevels = Math.max(levels - 2, 0);
          const prefix = '../'.repeat(upLevels);
          return `require('${prefix}shared/config/index.js')`;
        }
      );
      
      // Fix long relative paths to logger
      newContent = newContent.replace(
        /require\(['"](\.\.\/)+logger\.js['"]\)/g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          // logger is at depth 1 from src root (src/logger.js)
          const upLevels = Math.max(levels - 1, 0);
          const prefix = '../'.repeat(upLevels);
          return `require('${prefix}logger.js')`;
        }
      );
      
      // Fix import() calls
      newContent = newContent.replace(
        /import\(['"](\.\.\/)+shared\/config\/index\.js['"]\)/g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(levels - 2, 0);
          const prefix = '../'.repeat(upLevels);
          return `import('${prefix}shared/config/index.js')`;
        }
      );
      
      newContent = newContent.replace(
        /import\(['"](\.\.\/)+logger\.js['"]\)/g,
        (match) => {
          const levels = (match.match(/\.\.\//g) || []).length;
          const upLevels = Math.max(levels - 1, 0);
          const prefix = '../'.repeat(upLevels);
          return `import('${prefix}logger.js')`;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Fixed: ${fullPath}`);
      }
    }
  }
}

console.log('Fixing long relative paths in dist...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');
console.log('Done!');