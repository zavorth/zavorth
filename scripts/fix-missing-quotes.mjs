#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');

function fixQuotes(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      fixQuotes(fullPath);
    } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Fix missing closing quote and .ts in imports like:
      // import ... from '@zavorth/path/to/file);
      // import ... from '@zavorth/path/to/file';
      // export * from '@zavorth/path/to/file);
      
      // Pattern: '@zavorth/...' without closing quote or .ts
      newContent = newContent.replace(
        /(['"])@zavorth\/([^'"\)]+)(?:\.ts)?(['"])\)/g,
        (match, quote1, path, quote2) => {
          // Already has proper closing quote
          return match;
        }
      );
      
      // Fix: '@zavorth/path/to/file); -> '@zavorth/path/to/file.ts');
      newContent = newContent.replace(
        /(['"])@zavorth\/([^'"\)]+)\)/g,
        (match, quote, path) => {
          return `${quote}@zavorth/${path}.ts${quote})`;
        }
      );
      
      // Fix: '@zavorth/path/to/file'; -> '@zavorth/path/to/file.ts';
      newContent = newContent.replace(
        /(['"])@zavorth\/([^'"\)]+);/g,
        (match, quote, path) => {
          // Check if it already ends with .ts
          if (path.endsWith('.ts')) {
            return match;
          }
          return `${quote}@zavorth/${path}.ts${quote};`;
        }
      );
      
      // Fix export * from '@zavorth/path/to/file);
      newContent = newContent.replace(
        /export\s+\*\s+from\s+(['"])@zavorth\/([^'"\)]+)\)/g,
        (match, quote, path) => {
          return `export * from ${quote}@zavorth/${path}.ts${quote}`;
        }
      );
      
      // Fix: from '@zavorth/path/to/file);
      newContent = newContent.replace(
        /from\s+(['"])@zavorth\/([^'"\)]+)\)/g,
        (match, quote, path) => {
          return `from ${quote}@zavorth/${path}.ts${quote}`;
        }
      );
      
      // Fix: import('@zavorth/path/to/file);
      newContent = newContent.replace(
        /import\((['"])@zavorth\/([^'"\)]+)\)/g,
        (match, quote, path) => {
          return `import(${quote}@zavorth/${path}.ts${quote})`;
        }
      );
      
      // Fix: require('@zavorth/path/to/file);
      newContent = newContent.replace(
        /require\((['"])@zavorth\/([^'"\)]+)\)/g,
        (match, quote, path) => {
          return `require(${quote}@zavorth/${path}.ts${quote})`;
        }
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Fixed quotes: ${fullPath}`);
      }
    }
  }
}

console.log('Fixing missing quotes in imports...');
fixQuotes('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');