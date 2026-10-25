import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: vendor-specific external agent executors must never return.
 * All external agents route through the ExternalAgentGateway; profiles in
 * DefaultExternalAgentProfiles.ts are the only place a vendor can appear.
 *
 * If this test fails, someone recreated a privileged executor class.
 * The fix is to register the agent as a profile instead.
 */
const DELETED_EXECUTORS = [
  'src/execution/ExternalExecutor.ts',
  'src/execution/GeminiCliExecutor.ts',
  'src/execution/CodexExecutor.ts',
  'src/execution/AiStudioExecutor.ts',
  'src/execution/JulesExecutor.ts',
  'src/execution/StitchExecutor.ts',
  'src/execution/GeminiManagedAgentExecutor.ts',
  'src/domain/execution/infrastructure/executors/GeminiCliExecutor.ts',
  'src/domain/execution/infrastructure/executors/CodexExecutor.ts',
  'src/domain/execution/infrastructure/executors/AiStudioExecutor.ts',
  'src/domain/execution/infrastructure/executors/JulesExecutor.ts',
  'src/domain/execution/infrastructure/executors/StitchExecutor.ts',
  'src/domain/execution/infrastructure/executors/GeminiManagedAgentExecutor.ts',
] as const;

describe('Repository hygiene: no vendor-specific executor classes', () => {
  it('never recreates privileged executor classes', () => {
    const violations: string[] = [];
    for (const file of DELETED_EXECUTORS) {
      const tracked = execSync(
        `git ls-files -- "${file}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length > 0) {
        violations.push(`${file} is tracked in git`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('routes all external agent execution through the gateway adapter', () => {
    const imports = execSync(
      'git grep -l "ExternalAgentGatewayExecutorAdapter" -- src/',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    expect(imports.length).toBeGreaterThan(0);
  });

  it('registers at least 8 external agent profiles', () => {
    const content = execSync(
      'git show HEAD:src/application/external-agents/DefaultExternalAgentProfiles.ts',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    );
    const profileCount = (content.match(/id: '/g) || []).length;
    expect(profileCount).toBeGreaterThanOrEqual(8);
  });
});
