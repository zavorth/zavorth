/**
 * ControlToolsBootstrap tests — validates the production wiring of the
 * native agent-control trio into the canonical ToolRegistry:
 *
 * - Registration: process.control / terminal.session / action.audit are
 *   registered through ZavorthToolAdapter with EXPLICIT security metadata
 *   resolved from the native tool security catalog (no fallback definitions).
 * - Metadata mapping: process/terminal carry requiresConfirmation true with
 *   dangerous risk; the read-only audit tool is safe with no confirmation
 *   (the manifest-level requiresPermission mapping).
 * - Singleton chain: repeated registrations share one agent-control chain.
 * - Smoke: the audit tool reads an empty trail and the process inventory
 *   lists an empty set through the registered BaseTool adapter path
 *   (sessionId supplied as a parameter, the adapter-safe channel).
 */

import { beforeEach, describe, expect, it } from '@jest/globals';
import { ToolRegistry } from '../../../src/domain/ecosystem/tools/ToolRegistry.js';
import {
  getCoreControlToolChain,
  registerCoreControlTools,
  resetCoreControlToolChainForTests,
} from '../../../src/bootstrap/bootstrapToolRuntime.Core.Control.js';
import { assertExplicitNativeToolSecurityDefinitions } from '../../../src/domain/security/AgentToolSecurityCatalog.js';

describe('ControlToolsBootstrap — native trio registration', () => {
  let toolRegistry: ToolRegistry;

  beforeEach(() => {
    resetCoreControlToolChainForTests();
    toolRegistry = new ToolRegistry();
    registerCoreControlTools(toolRegistry);
  });

  it('registers the native trio in the canonical registry', () => {
    expect(toolRegistry.getTool('process.control')).toBeDefined();
    expect(toolRegistry.getTool('terminal.session')).toBeDefined();
    expect(toolRegistry.getTool('action.audit')).toBeDefined();
  });

  it('resolves explicit security metadata with the requiresPermission mapping', () => {
    const processSecurity = toolRegistry.getToolSecurityDefinition('process.control');
    const terminalSecurity = toolRegistry.getToolSecurityDefinition('terminal.session');
    const auditSecurity = toolRegistry.getToolSecurityDefinition('action.audit');

    expect(processSecurity?.source).toBe('explicit');
    expect(processSecurity?.defaultRisk).toBe('dangerous');
    expect(processSecurity?.requiresConfirmation).toBe(true);

    expect(terminalSecurity?.source).toBe('explicit');
    expect(terminalSecurity?.defaultRisk).toBe('dangerous');
    expect(terminalSecurity?.requiresConfirmation).toBe(true);

    expect(auditSecurity?.source).toBe('explicit');
    expect(auditSecurity?.defaultRisk).toBe('safe');
    expect(auditSecurity?.requiresConfirmation).toBe(false);
  });

  it('covers the trio in the native tool security catalog contract', () => {
    expect(() =>
      assertExplicitNativeToolSecurityDefinitions(['process.control', 'terminal.session', 'action.audit']),
    ).not.toThrow();
  });

  it('keeps a single control chain across repeated registrations', () => {
    const secondRegistry = new ToolRegistry();
    registerCoreControlTools(secondRegistry);

    expect(getCoreControlToolChain()).toBe(getCoreControlToolChain());
    expect(secondRegistry.getTool('process.control')).toBeDefined();
    expect(secondRegistry.getTool('terminal.session')).toBeDefined();
    expect(secondRegistry.getTool('action.audit')).toBeDefined();
    expect(secondRegistry.size).toBe(3);
  });
});

describe('ControlToolsBootstrap — registered-path smoke runs', () => {
  let toolRegistry: ToolRegistry;

  beforeEach(() => {
    resetCoreControlToolChainForTests();
    toolRegistry = new ToolRegistry();
    registerCoreControlTools(toolRegistry);
  });

  it('smoke: the registered audit tool reads an empty trail', async () => {
    const audit = toolRegistry.getTool('action.audit');
    expect(audit).toBeDefined();
    // The BaseTool adapter formats results as '<message>\n<json data>'.
    const raw = String(await audit?.execute({ sessionId: 's-smoke-audit' }));
    expect(raw.startsWith('Tool executed successfully')).toBe(true);
    const data = JSON.parse(raw.split('\n').pop() ?? '{}') as { count: number };
    expect(data.count).toBe(0);
  });

  it('smoke: the registered process control tool lists an empty inventory', async () => {
    const processControl = toolRegistry.getTool('process.control');
    expect(processControl).toBeDefined();
    const raw = String(await processControl?.execute({ action: 'list', sessionId: 's-smoke-process' }));
    expect(raw.startsWith('Tool executed successfully')).toBe(true);
    const data = JSON.parse(raw.split('\n').pop() ?? '{}') as { processes: number[]; dangerLevel: string };
    expect(data.processes).toEqual([]);
    expect(data.dangerLevel).toBe('moderate');
  });
});
