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
      
      // Fix gateways imports - use @zavorth/gateways/*
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?gateways\//g,
        "from '@zavorth/gateways/"
      );
      
      // Fix gateways/core
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?gateways\/core\//g,
        "from '@zavorth/gateways/core/"
      );
      
      // Fix gateways/events
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?gateways\/events\//g,
        "from '@zavorth/gateways/events/"
      );
      
      // Fix gateways/session-routing
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?gateways\/session-routing\//g,
        "from '@zavorth/gateways/session-routing/"
      );
      
      // Fix domain/providers/catalog - use @zavorth/domain/providers/catalog/*
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\/catalog\//g,
        "from '@zavorth/domain/providers/catalog/"
      );
      
      // Fix domain/providers/application
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\/application\//g,
        "from '@zavorth/domain/providers/application/"
      );
      
      // Fix domain/providers/infrastructure
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\/infrastructure\//g,
        "from '@zavorth/domain/providers/infrastructure/"
      );
      
      // Fix domain/providers/domain
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/providers\/domain\//g,
        "from '@zavorth/domain/providers/domain/"
      );
      
      // Fix presentation/cli/commands
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\/commands\//g,
        "from '@zavorth/presentation/cli/commands/"
      );
      
      // Fix presentation/cli/launcher
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\/launcher\//g,
        "from '@zavorth/presentation/cli/launcher/"
      );
      
      // Fix presentation/cli (general)
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?presentation\/cli\//g,
        "from '@zavorth/presentation/cli/"
      );
      
      // Fix providers/catalog (top-level providers)
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?providers\/catalog\//g,
        "from '@zavorth/providers/catalog/"
      );
      
      // Fix providers/adapters
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?providers\/adapters\//g,
        "from '@zavorth/providers/adapters/"
      );
      
      // Fix providers/infrastructure
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?providers\/infrastructure\//g,
        "from '@zavorth/providers/infrastructure/"
      );
      
      // Fix adapters/channels
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?adapters\/channels\//g,
        "from '@zavorth/adapters/channels/"
      );
      
      // Fix shared/config
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/config\//g,
        "from '@zavorth/shared/config/"
      );
      
      // Fix shared/infrastructure
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/infrastructure\//g,
        "from '@zavorth/shared/infrastructure/"
      );
      
      // Fix shared/runtime
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?shared\/runtime\//g,
        "from '@zavorth/shared/runtime/"
      );
      
      // Fix i18n
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?i18n\//g,
        "from '@zavorth/i18n/"
      );
      
      // Fix providers/index
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?providers['"]/g,
        "from '@zavorth/providers/index"
      );
      
      // Fix domain/execution
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/execution\//g,
        "from '@zavorth/domain/execution/"
      );
      
      // Fix domain/channels
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/channels\//g,
        "from '@zavorth/domain/channels/"
      );
      
      // Fix domain/surface
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/surface\//g,
        "from '@zavorth/domain/surface/"
      );
      
      // Fix domain/governance
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/governance\//g,
        "from '@zavorth/domain/governance/"
      );
      
      // Fix domain/ecosystem
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/ecosystem\//g,
        "from '@zavorth/domain/ecosystem/"
      );
      
      // Fix domain/value-hub
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?domain\/value-hub\//g,
        "from '@zavorth/domain/value-hub/"
      );
      
      // Fix execution/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?execution\//g,
        "from '@zavorth/execution/"
      );
      
      // Fix orchestration/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?orchestrator\//g,
        "from '@zavorth/orchestrator/"
      );
      
      // Fix services/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?services\//g,
        "from '@zavorth/services/"
      );
      
      // Fix bootstrap/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?bootstrap\//g,
        "from '@zavorth/bootstrap/"
      );
      
      // Fix config/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?config\//g,
        "from '@zavorth/config/"
      );
      
      // Fix cli/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?cli\//g,
        "from '@zavorth/cli/"
      );
      
      // Fix nodes/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?nodes\//g,
        "from '@zavorth/nodes/"
      );
      
      // Fix loop/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?loop\//g,
        "from '@zavorth/loop/"
      );
      
      // Fix hardware/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?hardware\//g,
        "from '@zavorth/hardware/"
      );
      
      // Fix autonomy/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?autonomy\//g,
        "from '@zavorth/autonomy/"
      );
      
      // Fix composition/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?composition\//g,
        "from '@zavorth/composition/"
      );
      
      // Fix sdk/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?sdk\//g,
        "from '@zavorth/sdk/"
      );
      
      // Fix project-workspace/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?project-workspace\//g,
        "from '@zavorth/project-workspace/"
      );
      
      // Fix storage/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?storage\//g,
        "from '@zavorth/storage/"
      );
      
      // Fix acp/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?acp\//g,
        "from '@zavorth/acp/"
      );
      
      // Fix ai-gateway/
      newContent = newContent.replace(
        /from\s+['"](\.?\.)?\.?\/?ai-gateway\//g,
        "from '@zavorth/ai-gateway/"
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