/**
 * Contract of the provider authoring universal command.
 *
 * The descriptor is what makes the capability reachable from every surface
 * and channel (slash command) and visible to the LLM (tool), so this suite
 * asserts the exposure contract, not the authoring internals.
 */

import { describe, expect, it } from '@jest/globals';
import { globalCommandRegistry, initializeBuiltinCommands, resetBuiltinCommandsForTests } from '../../../src/domain/commands/index.js';
import { CommandToToolAdapter } from '../../../src/domain/commands/CommandToToolAdapter.js';
import { defaultProviderAuthoringCommandDescriptor } from '../../../src/domain/commands/index.js';

describe('provider authoring universal command', () => {
  it('is registered in the universal command registry with a slash alias', () => {
    initializeBuiltinCommands();
    const descriptor = globalCommandRegistry.getById('provider.author');
    expect(descriptor).toBeDefined();
    expect(globalCommandRegistry.hasAlias('provider-author')).toBe(true);
    expect(globalCommandRegistry.hasAlias('provider_author')).toBe(true);
  });

  it('is exposed to the LLM as the provider_author tool', () => {
    initializeBuiltinCommands();
    const toolName = defaultProviderAuthoringCommandDescriptor.toolName;
    expect(toolName).toBe('provider_author');
    expect(globalCommandRegistry.getByToolName(toolName)).toBeDefined();
  });

  it('carries the approval requirement of an activation-class command', () => {
    expect(defaultProviderAuthoringCommandDescriptor.requiresApproval).toBe(true);
    expect(defaultProviderAuthoringCommandDescriptor.riskLevel).toBe('sensitive_approval_required');
  });

  it('maps to a danger-risk tool catalog entry that requires approval', () => {
    const entry = CommandToToolAdapter.toToolGroupCatalogEntry(defaultProviderAuthoringCommandDescriptor);
    expect(entry.id).toBe('provider_author');
    expect(entry.risk).toBe('danger');
    expect(entry.requiresApproval).toBe(true);
    expect(entry.policyTags).toContain('approval-required');
  });

  it('declares the arguments the authoring loop needs', () => {
    const required = defaultProviderAuthoringCommandDescriptor.parameters?.required ?? [];
    expect(required).toEqual(expect.arrayContaining(['providerId', 'baseUrl', 'docs']));
  });

  it('rejects an incomplete request instead of authoring with missing inputs', async () => {
    const result = await defaultProviderAuthoringCommandDescriptor.execute({ providerId: '' }, { sessionId: 'test' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_ARGUMENTS');
  });

  it('keeps the registry clean for the test process', () => {
    resetBuiltinCommandsForTests();
    expect(globalCommandRegistry.getById('provider.author')).toBeUndefined();
  });
});
