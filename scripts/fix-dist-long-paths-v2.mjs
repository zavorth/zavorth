#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\dist\\src');

function getRelativePath(fromFile, toPath) {
  const fromDir = path.dirname(fromFile);
  const relPath = path.relative(fromDir, toPath);
  return relPath.startsWith('.') ? relPath : './' + relPath;
}

function fixImports(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixImports(fullPath);
    } else if (file.name.endsWith('.js') || file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Calculate the correct relative path from this file to shared/config/index.js
      const sharedConfigPath = path.resolve(projectRoot, 'shared', 'config', 'index.js');
      const loggerPath = path.resolve(projectRoot, 'logger.js');
      
      const relSharedConfig = getRelativePath(fullPath, sharedConfigPath);
      const relLogger = getRelativePath(fullPath, loggerPath);
      
      // Fix long relative paths to shared/config
      newContent = newContent.replace(
        /require\(['"](\.\.\/)*shared\/config\/index\.js['"]\)/g,
        `require('${relSharedConfig}')`
      );
      
      // Fix bare shared/config/index.js
      newContent = newContent.replace(
        /require\(['"]shared\/config\/index\.js['"]\)/g,
        `require('${relSharedConfig}')`
      );
      
      // Fix long relative paths to logger
      newContent = newContent.replace(
        /require\(['"](\.\.\/)*logger\.js['"]\)/g,
        `require('${relLogger}')`
      );
      
      // Fix bare logger.js
      newContent = newContent.replace(
        /require\(['"]logger\.js['"]\)/g,
        `require('${relLogger}')`
      );
      
      // Fix import() calls
      newContent = newContent.replace(
        /import\(['"](\.\.\/)*shared\/config\/index\.js['"]\)/g,
        `import('${relSharedConfig}')`
      );
      
      newContent = newContent.replace(
        /import\(['"]shared\/config\/index\.js['"]\)/g,
        `import('${relSharedConfig}')`
      );
      
      newContent = newContent.replace(
        /import\(['"](\.\.\/)*logger\.js['"]\)/g,
        `import('${relLogger}')`
      );
      
      newContent = newContent.replace(
        /import\(['"]logger\.js['"]\)/g,
        `import('${relLogger}')`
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