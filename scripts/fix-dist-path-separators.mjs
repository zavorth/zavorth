#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');

function fixSeparators(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixSeparators(fullPath);
    } else if (file.name.endsWith('.js') || file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Replace backslashes in require/import paths with forward slashes
      // Match require('...') or import('...') with backslashes
      newContent = newContent.replace(
        /require\(['"]([^'"\)]*\\[^'"\)]*)['"]\)/g,
        (match, importPath) => {
          const normalized = importPath.replace(/\\/g, '/');
          return `require('${normalized}')`;
        }
      );
      
      newContent = newContent.replace(
        /import\(['"]([^'"\)]*\\[^'"\)]*)['"]\)/g,
        (match, importPath) => {
          const normalized = importPath.replace(/\\/g, '/');
          return `import('${normalized}')`;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Fixed: ${fullPath}`);
      }
    }
  }
}

console.log('Fixing path separators in dist...');
fixSeparators('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');
console.log('Done!');