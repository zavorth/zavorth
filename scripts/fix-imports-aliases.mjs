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
      let content = fs.readFileSync(fullPath, 'utf8');
      let newContent = content;
      
      // Replace relative imports to use @zavorth path aliases
      // Fix gateways imports
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?gateways\//g,
        "from '@zavorth/gateways/"
      );
      
      // Fix imports to domain/providers/catalog
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\/catalog\//g,
        "from '@zavorth/providers/catalog/"
      );
      
      // Fix imports to presentation/cli/commands
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\/commands\//g,
        "from '@zavorth/presentation/cli/commands/"
      );
      
      // Fix imports to presentation/cli/launcher
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\/launcher\//g,
        "from '@zavorth/presentation/cli/launcher/"
      );
      
      // Fix imports to presentation/cli
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\//g,
        "from '@zavorth/presentation/cli/"
      );
      
      // Fix imports to domain/providers
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\//g,
        "from '@zavorth/providers/"
      );
      
      // Fix imports to domain/execution
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/execution\//g,
        "from '@zavorth/domain/execution/"
      );
      
      // Fix imports to shared/infrastructure
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/infrastructure\//g,
        "from '@zavorth/shared/infrastructure/"
      );
      
      // Fix imports to shared/config
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/config\//g,
        "from '@zavorth/shared/config/"
      );
      
      // Fix imports to shared/runtime
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/runtime\//g,
        "from '@zavorth/shared/runtime/"
      );
      
      // Fix imports to i18n
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?i18n\//g,
        "from '@zavorth/i18n/"
      );
      
      // Fix imports to adapters/channels
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?adapters\/channels\//g,
        "from '@zavorth/adapters/channels/"
      );
      
      if (content !== newContent) {
        fs.writeFileSync(fullPath, newContent, 'utf8');
        console.log(`Updated: ${fullPath}`);
      }
    }
  }
}

console.log('Rewriting imports to use @zavorth path aliases...');
fixImports('C:\\DEV WORKSPACE\\Projetos\\Zavorth\\src');
console.log('Done!');