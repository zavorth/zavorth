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
      
      // Replace .ts imports with .js in require and import statements
      newContent = newContent.replace(
        /require\(['"](\.[^"']+)\.ts['"]\)/g,
        "require('$1.js')"
      );
      
      newContent = newContent.replace(
        /require\(['"](\.\.[^"']+)\.ts['"]\)/g,
        "require('$1.js')"
      );
      
      newContent = newContent.replace(
        /require\(['"]([^"']+)\.ts['"]\)/g,
        (match, importPath) => {
          if (importPath.startsWith('.') || importPath.startsWith('/')) {
            return `require('${importPath}.js')`;
          }
          return match;
        }
      );
      
      // Replace import() calls
      newContent = newContent.replace(
        /import\(['"](\.[^"']+)\.ts['"]\)/g,
        "import('$1.js')"
      );
      
      newContent = newContent.replace(
        /import\(['"](\.\.[^"']+)\.ts['"]\)/g,
        "import('$1.js')"
      );
      
      newContent = newContent.replace(
        /import\(['"]([^"']+)\.ts['"]\)/g,
        (match, importPath) => {
          if (importPath.startsWith('.') || importPath.startsWith('/')) {
            return `import('${importPath}.js')`;
          }
          return match;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Fixed: ${fullPath}`);
      }
    }
  }
}

console.log('Rewriting .ts imports to .js in dist...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');
console.log('Done!');