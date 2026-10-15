import fs from 'fs';
import path from 'path';
import { NODE_HOST_SUPPORTED_CAPABILITY_IDS } from '../../../src/domain/nodes/infrastructure/node-host-capability/NodeHostCapabilityCatalog';

import {
  BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST,
  findMissingExplicitNativeToolSecurityDefinitions,
  listExplicitNativeToolSecurityNames,
  NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS,
} from '../../../src/domain/security/AgentToolSecurityCatalog';
import {
  buildAgentSecurityInventory,
  NODE_HOST_CAPABILITY_SECURITY_INVENTORY,
  validateAgentSecurityInventory,
} from '../../../src/domain/security/AgentSecurityInventory';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function readBootstrapToolRuntime(): string {
  const dir = path.join(ROOT, 'src/bootstrap');
  const files = fs
    .readdirSync(dir)
    .filter((file) => file.startsWith('bootstrapToolRuntime') && file.endsWith('.ts'));
  return files.map((file) => fs.readFileSync(path.join(dir, file), 'utf8')).join('\n');
}

const TOOL_ADAPTER_CONSTRUCTOR_NAME = 'ZavorthToolAdapter';

/**
 * Resolves the concrete tool class behind a bootstrap registration. The
 * ZavorthToolAdapter is a transport-only shell, so when a registration wraps
 * the real tool we must unwrap the target class instead of crediting the
 * adapter itself:
 * - `new ZavorthToolAdapter(new InnerToolClass(...))` resolves to `InnerToolClass`
 * - `new ZavorthToolAdapter(tools.innerTool)` resolves to `InnerTool`
 *   (the native control trio is built by `createNativeControlTools`, whose
 *   property names are the camelCase spelling of the tool classes).
 * Anything that cannot be unwrapped falls back to the captured constructor so
 * the inventory gate fails loudly instead of silently passing.
 */
function unwrapRegisteredToolConstructor(constructorName: string, constructorArgs: string): string {
  if (constructorName !== TOOL_ADAPTER_CONSTRUCTOR_NAME) {
    return constructorName;
  }
  const directConstruction = /^new\s+([A-Za-z0-9_]+)/.exec(constructorArgs);
  if (directConstruction) {
    return directConstruction[1];
  }
  const memberAccess = /^[A-Za-z0-9_]+\.([A-Za-z0-9_]+)/.exec(constructorArgs);
  if (memberAccess) {
    const propertyName = memberAccess[1];
    return propertyName.charAt(0).toUpperCase() + propertyName.slice(1);
  }
  return constructorName;
}

function parseBootstrapRegisteredConstructors(source: string): string[] {
  return Array.from(
    source.matchAll(/toolRegistry\.register\(new\s+([A-Za-z0-9_]+)(?:\s*\(([^)]*)\))?/g),
  )
    .map((match) => unwrapRegisteredToolConstructor(match[1], match[2] ?? ''))
    .sort();
}

describe('Agent security inventory gate', () => {
  it('keeps the central inventory complete and explicit', () => {
    const inventory = buildAgentSecurityInventory();
    const findings = validateAgentSecurityInventory(inventory);

    expect(findings).toEqual([]);
    expect(inventory.map((entry) => entry.id)).toEqual(expect.arrayContaining([
      'web_search',
      'remote_shell',
      'desktop_automation',
      'mcp.dynamic_tools',
      'skills.imported_library',
      'webhooks.dispatch',
      'admin.api',
      'mitm.zavorthBridge',
      'system.run',
      'browser.proxy',
    ]));
    expect(inventory.find((entry) => entry.id === 'remote_shell')).toEqual(expect.objectContaining({
      canExecuteCode: true,
      canMutateHost: true,
      defaultRisk: 'dangerous',
      requiresConfirmation: true,
    }));
    expect(inventory.find((entry) => entry.id === 'webhooks.dispatch')).toEqual(expect.objectContaining({
      canExfiltrateData: true,
      defaultRisk: 'dangerous',
    }));
  });

  it('requires every bootstrap native tool constructor to have an explicit catalog entry', () => {
    const registeredConstructors = parseBootstrapRegisteredConstructors(readBootstrapToolRuntime());
    const manifestByClass = new Map(
      BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST.map((entry) => [entry.className, entry.toolName]),
    );
    const missingManifest = registeredConstructors.filter((className) => !manifestByClass.has(className));
    const toolNames = registeredConstructors.map((className) => manifestByClass.get(className) || '');

    expect(missingManifest).toEqual([]);
    expect(findMissingExplicitNativeToolSecurityDefinitions(toolNames)).toEqual([]);
  });

  it('keeps native tool definitions unique and non-fallback', () => {
    const names = NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS.map((definition) => definition.toolName.toLowerCase());
    expect(names).toHaveLength(new Set(names).size);
    expect(listExplicitNativeToolSecurityNames()).toEqual([...new Set(names)].sort());
    expect(NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS.map((definition) => definition.source || 'explicit'))
      .not.toContain('fallback');
  });

  it('requires every supported node-host capability to be classified', () => {
    const classified = new Set(NODE_HOST_CAPABILITY_SECURITY_INVENTORY.map((entry) => entry.id));
    const missing = NODE_HOST_SUPPORTED_CAPABILITY_IDS.filter((capabilityId) => !classified.has(capabilityId));

    expect(missing).toEqual([]);
    for (const entry of NODE_HOST_CAPABILITY_SECURITY_INVENTORY) {
      expect(entry.source).toBe('explicit');
      expect(entry.capabilities.length).toBeGreaterThan(0);
      expect(entry.description).toEqual(expect.any(String));
      if (entry.defaultRisk !== 'safe') {
        expect(entry.requiresConfirmation).toBe(true);
      }
    }
  });
});
