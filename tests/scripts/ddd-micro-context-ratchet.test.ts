import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: micro bounded contexts that were merged into larger domains
 * must never reappear as top-level directories. Each merged context found
 * here has a documented destination in the domain consolidation plan.
 *
 * If this test fails, someone recreated a micro-context. The fix is to
 * place the file in the correct parent context instead.
 */
const MERGED_MICRO_CONTEXTS: Record<string, string> = {
  'src/domain/sparks/': 'src/domain/ecosystem/sparks/',
  'src/domain/resources/': 'src/domain/workspace/',
  'src/domain/tokens/': 'src/domain/security/',
  'src/domain/progress/': 'src/domain/sessions/',
  'src/domain/artifacts/': 'src/domain/workspace/artifacts/',
  'src/domain/ai-routing/': 'src/domain/providers/ai-routing/',
  'src/domain/transports/': 'src/domain/channels/transports/',
  'src/domain/validation/': 'src/contracts/',
  'src/domain/skills/': 'src/domain/ecosystem/skills/',
  'src/domain/interaction/': 'src/domain/surface/interaction/',
  'src/domain/companion/': 'src/domain/channels/companion/',
  'src/domain/discovery/': 'src/domain/external-agents/discovery/',
  'src/domain/platform/': 'src/domain/platform-ecosystem/platform/',
};

describe('DDD consolidation: no orphaned micro-contexts', () => {
  it('never recreates micro bounded contexts merged into larger domains', () => {
    const violations: string[] = [];
    for (const [oldPath, newPath] of Object.entries(MERGED_MICRO_CONTEXTS)) {
      const tracked = execSync(
        `git ls-files -- "${oldPath}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length > 0) {
        violations.push(`${oldPath} should be ${newPath} (found ${tracked.split('\n').length} files)`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps the merged files in their new parent contexts', () => {
    const expectedFiles = [
      'src/domain/ecosystem/sparks/contracts/SparkContracts.ts',
      'src/domain/workspace/ResourceDimensionDescriptor.ts',
      'src/domain/security/TokenEconomyContracts.ts',
      'src/domain/sessions/DurableProgressCard.ts',
      'src/domain/providers/ai-routing/PromptCachePrefixOptimizerService.ts',
      'src/domain/channels/TransportsFacade.ts',
      'src/contracts/controlSchemas.ts',
      'src/domain/ecosystem/skills/application/PromoteSkillUseCase.ts',
      'src/domain/surface/interaction/InquirySurfaceDecisionPort.ts',
      'src/domain/channels/companion/contracts/CompanionBoardContracts.ts',
      'src/domain/external-agents/discovery/CandidateDiscoveryBatch.ts',
      'src/domain/platform-ecosystem/platform/PlatformFacade.ts',
    ];
    const violations: string[] = [];
    for (const file of expectedFiles) {
      const tracked = execSync(
        `git ls-files -- "${file}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length === 0) {
        violations.push(`Expected ${file} to be tracked`);
      }
    }
    expect(violations).toEqual([]);
  });
});
