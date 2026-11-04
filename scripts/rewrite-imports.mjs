#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');

function rewriteImports(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      rewriteImports(fullPath);
    } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      const filePath = path.join(dir, file.name);
      let content = fs.readFileSync(fullPath, 'utf8');
      
      // Replace .js" or .js' with .ts" or .ts' in import/export statements
      // Match: from './something.js' or import ... from './file.js'
      let newContent = content.replace(
        /from\s+['"](\.[^"']+)\.js['"]/g,
        'from \'$1.ts\''
      );
      
      // Also handle import('...') dynamic imports
      newContent = newContent.replace(
        /import\(['"](\.[^"']+)\.js['"]\)/g,
        "import('$1.ts')"
      );
      
      // Handle require('.js') 
      newContent = newContent.replace(
        /require\(['"](\.[^"']+)\.js['"]\)/g,
        "require('$1.ts')"
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${filePath}`);
      }
    }
  }
}

console.log('Rewriting .js imports to .ts...');
rewriteImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');