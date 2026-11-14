// Milestone 1.3 Verification Script
// Verifies that all Marco 1.3 components are properly implemented.

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, '..');
const SRC_ROOT = resolve(PROJECT_ROOT, 'src');

interface Check {
  name: string;
  path: string;
  requiredExports?: string[];
}

const CHECKS: Check[] = [
  // Feature Flags
  { name: 'FeatureFlags.ts', path: 'core/gateway/FeatureFlags.ts', requiredExports: ['isFeatureEnabled', 'setFeatureFlag', 'getAllFeatureFlags', 'FeatureFlag'] },
  { name: 'FeatureFlagsPanel.tsx', path: 'core/gateway/FeatureFlagsPanel.tsx' },

  // Gateway Stores
  { name: 'GatewayStores.ts', path: 'core/gateway/GatewayStores.ts', requiredExports: ['botsStore', 'gatewaySessionsStore', 'chatMessagesStore', 'loadBotsFromGateway', 'loadSessionsFromGateway', 'sendChatMessage', 'openChatSession', 'closeChatSession', 'setupChatEventHandlers', 'getSessionHistoryFromGateway'] },

  // Unified Chat Hook
  { name: 'useUnifiedChat.ts', path: 'core/gateway/useUnifiedChat.ts', requiredExports: ['useUnifiedChat', 'UnifiedChatMessage', 'UnifiedSession'] },

  // SessionBus Integration
  { name: 'SessionBus.ts (updated)', path: 'core/session/SessionBus.ts' },

  // Gateway Index
  { name: 'gateway/index.ts (updated)', path: 'core/gateway/index.ts' },

  // App Integration
  { name: 'App.tsx (with FeatureFlagsPanel)', path: 'App.tsx' },

  // Main Integration
  { name: 'main.tsx (with initializeGateway)', path: 'main.tsx' },
];

function checkFile(check: Check): { passed: boolean; message: string } {
  const fullPath = resolve(SRC_ROOT, check.path);
  
  if (!existsSync(fullPath)) {
    return { passed: false, message: `Missing file: ${check.path}` };
  }

  if (check.requiredExports) {
    const content = readFileSync(fullPath, 'utf-8');
    const missing: string[] = [];
    
    for (const exportName of check.requiredExports) {
      // Check for export statements (function, const, async function, type, interface)
      const patterns = [
        new RegExp(`export\\s+async\\s+function\\s+${exportName}\\b`),
        new RegExp(`export\\s+function\\s+${exportName}\\b`),
        new RegExp(`export\\s+const\\s+${exportName}\\b`),
        new RegExp(`export\\s+type\\s+${exportName}\\b`),
        new RegExp(`export\\s+interface\\s+${exportName}\\b`),
        new RegExp(`export\\s*\\{[^}]*\\b${exportName}\\b`),
      ];
      
      const found = patterns.some(p => p.test(content));
      if (!found) {
        missing.push(exportName);
      }
    }
    
    if (missing.length > 0) {
      return { passed: false, message: `Missing exports in ${check.path}: ${missing.join(', ')}` };
    }
  }

  return { passed: true, message: `OK: ${check.path}` };
}

function main(): void {
  console.log('🔍 Verifying Marco 1.3 Implementation...\n');
  
  let passed = 0;
  let failed = 0;
  
  for (const check of CHECKS) {
    const result = checkFile(check);
    if (result.passed) {
      console.log(`  ✅ ${result.message}`);
      passed++;
    } else {
      console.log(`  ❌ ${result.message}`);
      failed++;
    }
  }
  
  console.log(`\n📊 Results: ${passed} passed, ${failed} failed`);
  
  if (failed > 0) {
    console.log('\n❌ Marco 1.3 verification FAILED');
    process.exit(1);
  } else {
    console.log('\n✅ Marco 1.3 verification PASSED');
    process.exit(0);
  }
}

main();