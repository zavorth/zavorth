#!/usr/bin/env node
/**
 * Static CI guard (C5): Channel Binders Boundary Check.
 *
 * Enforces pure binder architecture in channel gateways (src/gateways/channels/**):
 * 1. Channel controllers/binders must NOT calculate surface profiles or instantiate affordances locally.
 *    Only authorized response senders (*SurfaceResponseSender.ts) may import SurfaceProfileRegistry
 *    or resolveSurfaceProfileForChannel.
 * 2. Channel controllers must NOT fabricate SurfaceResponse instances locally; they must consume
 *    responses from the central runtime, agent executors, or authorized presentation formatters.
 *
 * Strictly typed (Zero any), English-First, auditable CI guard.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CHANNELS_DIR = path.join(ROOT, 'src', 'gateways', 'channels');

if (!fs.existsSync(CHANNELS_DIR)) {
  console.error(`[check-channel-binder-boundary] ERROR: Channels directory not found at ${CHANNELS_DIR}`);
  process.exit(1);
}

// Authorized senders permitted to resolve channel surface profiles
const AUTHORIZED_PROFILE_SENDERS = new Set([
  'TelegramSurfaceResponseSender.ts',
  'DiscordSurfaceResponseSender.ts',
]);

// Grandfathered presentation services / senders permitted to create SurfaceResponse
const AUTHORIZED_SURFACE_RESPONSE_CREATORS = new Set([
  'TelegramSurfaceResponseSender.ts',
  'DiscordSurfaceResponseSender.ts',
  'TelegramPermissionPresentationService.ts',
  'TelegramOpsInsightPresentationService.ts',
  'TelegramCodexRemotePermissionApprovalService.ts',
  'TelegramToolRuntimeApprovalController.ts',
  'TelegramMenuController.ts',
  'TelegramCommandBindings.ts',
]);

const violations = [];

function scanDirectory(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') {
        scanDirectory(fullPath);
      }
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      checkFile(fullPath, entry.name);
    }
  }
}

function checkFile(filePath, fileName) {
  const content = fs.readFileSync(filePath, 'utf8');
  const relativePath = path.relative(ROOT, filePath);
  const lines = content.split('\n');

  lines.forEach((line, index) => {
    const lineNum = index + 1;

    // Check 1: SurfaceProfileRegistry or resolveSurfaceProfileForChannel import
    if (
      (line.includes('resolveSurfaceProfileForChannel') || line.includes('SurfaceProfileRegistry')) &&
      !AUTHORIZED_PROFILE_SENDERS.has(fileName)
    ) {
      violations.push({
        file: relativePath,
        line: lineNum,
        rule: 'PROFILE_AFFORDANCE_LEAK',
        message: `Channel file "${fileName}" directly imports profile resolution instead of delegating to authorized response senders.`,
      });
    }

    // Check 2: createSurfaceResponse import in unauthorized binders/controllers
    if (
      line.includes('createSurfaceResponse') &&
      !AUTHORIZED_SURFACE_RESPONSE_CREATORS.has(fileName)
    ) {
      violations.push({
        file: relativePath,
        line: lineNum,
        rule: 'LOCAL_SURFACE_RESPONSE_FABRICATION',
        message: `Channel controller/binder "${fileName}" imports createSurfaceResponse locally instead of receiving responses from runtime.`,
      });
    }
  });
}

scanDirectory(CHANNELS_DIR);

if (violations.length > 0) {
  console.error(`[check-channel-binder-boundary] FAILED with ${violations.length} boundary violation(s):`);
  for (const v of violations) {
    console.error(`  - [${v.rule}] ${v.file}:${v.line} -> ${v.message}`);
  }
  process.exit(1);
}

console.log('[check-channel-binder-boundary] OK — all channel binders adhere to boundary invariants (pure binders).');
process.exit(0);
