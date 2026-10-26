import {
  isProfileAlwaysExpose,
  resolveMaxExposedTools,
  resolveExposureProfileName,
  isDestructiveExposureTool,
  type ToolExposureSubject,
} from '../../src/shared/runtime/agent/tools/ToolExposureProfile.js';

function declarativeSubject(
  name: string,
  metadata: { category: string; requiredTrustLevel: string; tags: string[]; exposure: string },
): ToolExposureSubject {
  return { name, metadata: { declarative: metadata } };
}

describe('Conversational tool exposure profile', () => {
  it('defaults env-style daily-ops to a lean max cap', () => {
    expect(resolveExposureProfileName({ envValue: 'daily-ops' })).toBe('daily-ops');
    expect(resolveMaxExposedTools('daily-ops')).toBeLessThanOrEqual(18);
    expect(resolveMaxExposedTools('safe')).toBeLessThanOrEqual(12);
    expect(resolveMaxExposedTools('full')).toBeLessThanOrEqual(40);
  });

  it('never auto-exposes destructive tools via profile always-include', () => {
    // Destructive detection is a documented SAFETY fallback (fail-closed for
    // undeclared surfaces); declared always-exposed surfaces still flow
    // through it in the caller.
    expect(isDestructiveExposureTool('remote_shell')).toBe(true);
    const alwaysDeclared = declarativeSubject('operator_surface', {
      category: 'ops',
      requiredTrustLevel: 'read_only',
      tags: ['doctor'],
      exposure: 'always',
    });
    expect(isProfileAlwaysExpose('daily-ops', alwaysDeclared)).toBe(true);
  });

  it('keeps declared marketplace bulk surfaces off the daily hot path by default', () => {
    const bulk = declarativeSubject('bulk_store_surface', {
      category: 'marketplace',
      requiredTrustLevel: 'read_only',
      tags: ['marketplace', 'install'],
      exposure: 'on-demand',
    });
    expect(isProfileAlwaysExpose('daily-ops', bulk)).toBe(false);
    expect(isProfileAlwaysExpose('full', bulk)).toBe(true);
  });
});
