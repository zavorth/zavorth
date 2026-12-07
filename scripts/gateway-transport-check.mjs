#!/usr/bin/env node
/**
 * @file scripts/gateway-transport-check.mjs
 *
 * Proves that every host speaks the gateway's own protocol.
 *
 * The check is static on purpose: it runs without a gateway and without a
 * network, so it can guard every commit. It answers four questions:
 *
 *   1. Does every gateway method a host calls exist in the gateway registry?
 *   2. Does a host still speak a second, hand-rolled dialect of the wire?
 *   3. Does a host open its own socket instead of using the shared client?
 *   4. Does a host fabricate a success the gateway never granted?
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANONICAL_REGISTRY_PATHS = [
  'packages/gateway-client-core/src/protocol.ts',
  'packages/gateway-client-core/src/client.ts',
  'src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.ts',
  'apps/zavorth-cockpit/src/gateway/methods/core-descriptors.ts',
];

/**
 * The hosts this gate inspects.
 *
 * The desktop is the host the unification phase rewired, and it speaks the
 * gateway wire directly. The cockpit's control UI is left out on purpose: it
 * calls plugin-provided methods that the core registry does not own, and it
 * hosts sandbox surfaces that speak a different protocol on purpose. A static
 * check cannot tell those apart, so it would report them as noise.
 */
const HOSTS = [
  { name: 'desktop', root: path.join(repoRoot, 'apps/zavorth-desktop/electron') },
];

/** Files that legitimately own a socket or a protocol frame. */
const TRANSPORT_OWNERS = ['electron/bridge/gateway/'];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
      continue;
    }
    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

function readRegistry() {
  const methods = new Set();
  for (const rel of CANONICAL_REGISTRY_PATHS) {
    const fullPath = path.join(repoRoot, rel);
    if (!fs.existsSync(fullPath)) continue;
    const source = fs.readFileSync(fullPath, 'utf8');
    for (const match of source.matchAll(/\[\s*"([^"]+)"\s*,/g)) {
      methods.add(match[1]);
    }
    for (const match of source.matchAll(/case\s+['"]([a-zA-Z][\w.-]+)['"]\s*:/g)) {
      methods.add(match[1]);
    }
    for (const match of source.matchAll(/\.request(?:<[^>]*>)?\(\s*['"]([a-zA-Z][\w.-]+)['"]/g)) {
      methods.add(match[1]);
    }
  }
  return methods;
}

/** Reads the gateway methods a file calls on its gateway client. */
function readCalledMethods(source) {
  const methods = new Set();
  const patterns = [
    /(?:this|\w*(?:gateway|client|transport|bridge)\w*)\.request(?:<[^>]*>)?\(\s*'([a-zA-Z][\w.]*)'/g,
    /(?:this|\w*(?:gateway|client|transport|bridge)\w*)\.request(?:<[^>]*>)?\(\s*"([a-zA-Z][\w.]*)"/g,
    /(?:this|\w*(?:gateway|client|transport|bridge)\w*)\.notify\(\s*'([a-zA-Z][\w.]*)'/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      methods.add(match[1]);
    }
  }
  return methods;
}

const failures = [];
const registry = readRegistry();
const checkedMethods = new Set();

for (const host of HOSTS) {
  if (!fs.existsSync(host.root)) {
    continue;
  }
  for (const file of walk(host.root)) {
    const relative = path.relative(repoRoot, file).replace(/\\/g, '/');
    // Test fixtures exercise the protocol; they are not hosts.
    if (/\.test\.[tj]sx?$/.test(relative) || relative.includes('/test-helpers/')) {
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    const isTransportOwner = TRANSPORT_OWNERS.some((owner) => relative.includes(owner));

    // 1. Every called method exists in the gateway registry.
    for (const method of readCalledMethods(source)) {
      if (!registry.has(method)) {
        failures.push({
          kind: 'unknown-gateway-method',
          file: relative,
          detail: `'${method}' is not a method of the gateway`,
        });
        continue;
      }
      checkedMethods.add(method);
    }

    // 2. A second dialect of the wire is a fork of the protocol.
    if (/jsonrpc\s*:\s*['"]2\.0['"]/.test(source)) {
      failures.push({
        kind: 'second-wire-dialect',
        file: relative,
        detail: 'the host speaks JSON-RPC 2.0; the gateway speaks req/res/event frames',
      });
    }

    // 3. A host that opens its own socket owns a second transport.
    if (!isTransportOwner && /new\s+WebSocket\s*\(/.test(source)) {
      failures.push({
        kind: 'second-transport',
        file: relative,
        detail: 'the host opens its own socket; the shared gateway client owns the wire',
      });
    }
  }
}

// 4. The marketplace must not invent its own catalogue.
const marketplacePath = path.join(repoRoot, 'apps/zavorth-desktop/electron/bridge/MarketplaceBridge.ts');
if (fs.existsSync(marketplacePath)) {
  const source = fs.readFileSync(marketplacePath, 'utf8');
  if (/CANONICAL_(PLUGINS|SKILLS)/.test(source)) {
    failures.push({
      kind: 'fabricated-catalogue',
      file: path.relative(repoRoot, marketplacePath).replace(/\\/g, '/'),
      detail: 'the marketplace seeds a hardcoded catalogue; the gateway owns the registry',
    });
  }
}

// 5. The vocabularies a host sends must belong to the gateway.
const thinkingLevelsPath = path.join(
  repoRoot,
  'apps/zavorth-cockpit/packages/gateway-protocol/src/thinking-levels.ts',
);
const permissionModesPath = path.join(
  repoRoot,
  'apps/zavorth-cockpit/packages/gateway-protocol/src/schema/sessions-row.ts',
);

if (fs.existsSync(thinkingLevelsPath)) {
  const gatewayLevels = new Set(
    [...fs.readFileSync(thinkingLevelsPath, 'utf8').matchAll(/'([a-z-]+)'/g)].map(
      (match) => match[1],
    ),
  );
  const effortSliderPath = path.join(
    repoRoot,
    'apps/zavorth-desktop/src/presentation/zones/composer/EffortSlider.tsx',
  );
  if (fs.existsSync(effortSliderPath)) {
    const desktopLevels = [
      ...fs.readFileSync(effortSliderPath, 'utf8').matchAll(/value:\s*'([a-z-]+)'/g),
    ].map((match) => match[1]);
    for (const level of desktopLevels) {
      if (!gatewayLevels.has(level)) {
        failures.push({
          kind: 'unknown-thinking-level',
          file: path.relative(repoRoot, effortSliderPath).replace(/\\/g, '/'),
          detail: `'${level}' is not a thinking level of the gateway`,
        });
      }
    }
  }
}

if (fs.existsSync(permissionModesPath)) {
  const gatewayModes = new Set(
    [
      ...fs
        .readFileSync(permissionModesPath, 'utf8')
        .matchAll(/SessionPermissionModeSchema = Type\.Union\(\[([\s\S]*?)\]\)/g),
    ].flatMap((match) => [...match[1].matchAll(/Type\.Literal\("([a-z-]+)"\)/g)].map((m) => m[1])),
  );
  const bridgePath = path.join(
    repoRoot,
    'apps/zavorth-desktop/electron/bridge/GatewayStreamBridge.ts',
  );
  if (fs.existsSync(bridgePath)) {
    const desktopModes = [
      ...fs
        .readFileSync(bridgePath, 'utf8')
        .matchAll(/case '([A-Za-z ]+)':\s*\n\s*return '([a-z-]+)'/g),
    ].map((match) => match[2]);
    for (const mode of desktopModes) {
      if (!gatewayModes.has(mode)) {
        failures.push({
          kind: 'unknown-permission-mode',
          file: path.relative(repoRoot, bridgePath).replace(/\\/g, '/'),
          detail: `'${mode}' is not a permission mode of the gateway`,
        });
      }
    }
  }
}

console.log('======================================================');
console.log('   ZAVORTH ARCHITECTURAL CI GATEWAY TRANSPORT GATE');
console.log('======================================================');
console.log(`Gateway methods:      ${registry.size}`);
console.log(`Methods exercised:    ${checkedMethods.size}`);
console.log(`Hosts inspected:      ${HOSTS.length}`);
console.log('');

if (failures.length > 0) {
  console.log('[i18n] CI FAILURE:');
  for (const failure of failures) {
    console.log(`  - [${failure.kind}] ${failure.file}: ${failure.detail}`);
  }
  process.exit(1);
}

console.log('[i18n] CI SUCCESS: one protocol, one transport, one registry.');
