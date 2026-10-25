import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: service directories that were dissolved into their correct
 * domain contexts must never reappear under src/services/. Each dissolved
 * directory had a coherent business concern that belongs in the domain
 * layer, not in a generic "services" grab-bag.
 */
const DISSOLVED_SERVICE_DIRS: Record<string, string> = {
  'src/services/plugins/': 'dissolved into 10+ domain contexts',
  'src/services/design/': 'src/domain/surface/design/',
  'src/services/voice/': 'src/domain/channels/voice/',
  'src/services/experience/': 'src/domain/surface/experience/',
  'src/services/media/': 'src/domain/channels/media/infrastructure/',
};

describe('DDD: dissolved service directories never reappear', () => {
  it('never recreates a dissolved service directory', () => {
    const violations: string[] = [];
    for (const [oldPath, newPath] of Object.entries(DISSOLVED_SERVICE_DIRS)) {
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

  it('keeps the moved services in their domain contexts', () => {
    const expectedFiles = [
      'src/domain/surface/design/DesignGenerationService.ts',
      'src/domain/channels/voice/VoiceTtsSynthesizeService.ts',
      'src/domain/surface/experience/ExperienceCoreService.ts',
      'src/domain/channels/media/infrastructure/video-handler/VideoTranscriptionPipeline.ts',
      'src/domain/memory/infrastructure/stores/MemoryQdrantService.ts',
      'src/domain/providers/infrastructure/adapters/LLMRouterService.ts',
      'src/domain/ecosystem/plugins/PluginCatalogService.ts',
      'src/domain/observability/DiagnosticsOtelService.ts',
      'src/domain/security/RoleBasedAccessService.ts',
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

  it('keeps src/services/ shrinking (ratchet: max 1250 files)', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const count = tracked.split('\n').filter(Boolean).length;
    expect(count).toBeLessThanOrEqual(1250);
  });
});
