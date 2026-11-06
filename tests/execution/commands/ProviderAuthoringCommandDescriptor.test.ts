/**
 * Contract of the provider authoring universal command.
 *
 * The descriptor is what makes the capability reachable from every surface
 * and channel (slash command) and visible to the LLM (tool), so this suite
 * asserts the exposure contract, not the authoring internals.
 */

import { describe, expect, it } from '@jest/globals';
import { globalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import { initializeBuiltinCommands, resetBuiltinCommandsForTests } from '../../../src/domain/execution/infrastructure/commands/index.js';
import { CommandToToolAdapter } from '../../../src/domain/execution/infrastructure/commands/CommandToToolAdapter.js';
import { defaultProviderAuthoringCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/ProviderAuthoringCommandDescriptor.js';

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

  it('declares the lifecycle actions and the arguments each of them needs', () => {
    const properties = defaultProviderAuthoringCommandDescriptor.parameters?.properties ?? {};
    // The requirements depend on the action, so they are enforced at runtime;
    // the schema declares the action vocabulary and the arguments.
    expect(properties.action?.enum).toEqual(['draft', 'list', 'approve', 'rollback']);
    expect(Object.keys(properties)).toEqual(expect.arrayContaining([
      'providerId',
      'baseUrl',
      'docs',
      'approvalId',
      'apiKeyEnv',
    ]));
  });

  it('rejects an incomplete request instead of authoring with missing inputs', async () => {
    const result = await defaultProviderAuthoringCommandDescriptor.execute({ providerId: '' }, { sessionId: 'test' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_ARGUMENTS');
  });

  it('lists the providers that wait for a decision', async () => {
    const result = await defaultProviderAuthoringCommandDescriptor.execute({ action: 'list' }, { sessionId: 'test' });
    expect(result.success).toBe(true);
    expect(Array.isArray((result.data as { candidates: unknown[] }).candidates)).toBe(true);
  });

  it('refuses to publish without an approval decision', async () => {
    const result = await defaultProviderAuthoringCommandDescriptor.execute(
      { action: 'approve', providerId: 'my-api' },
      { sessionId: 'test' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe('MISSING_ARGUMENTS');
  });

  it('refuses to publish when the approval was not granted', async () => {
    const result = await defaultProviderAuthoringCommandDescriptor.execute(
      { action: 'approve', providerId: 'my-api', approvalId: 'approval-never-granted' },
      { sessionId: 'test' },
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe('ACTIVATION_FAILED');
  });

  it('keeps the registry clean for the test process', () => {
    resetBuiltinCommandsForTests();
    expect(globalCommandRegistry.getById('provider.author')).toBeUndefined();
  });
});
