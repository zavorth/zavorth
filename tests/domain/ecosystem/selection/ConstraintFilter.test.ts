import { filterByConstraints, type ConstrainedCandidate } from '../../../../src/domain/ecosystem/selection/ConstraintFilter.js';
import {
  type DeclarativeCapabilityMetadata,
  parseDeclarativeCapabilityMetadata,
} from '../../../../src/domain/ecosystem/selection/DeclarativeCapabilityMetadata.js';

const BASE: Record<string, unknown> = {
  capabilityId: 'fixture.alpha',
  category: 'fixture',
  tags: ['fixture'],
  exposure: 'on-demand',
  requiredTrustLevel: 'read_only',
  supportedEnvironments: ['local'],
};

function meta(over: Record<string, unknown> = {}): DeclarativeCapabilityMetadata {
  const parsed = parseDeclarativeCapabilityMetadata({ ...BASE, ...over });
  if (!parsed) {
    throw new Error('test fixture failed to parse');
  }
  return parsed;
}

function candidate(capabilityId: string, metadata: DeclarativeCapabilityMetadata | null): ConstrainedCandidate {
  return { capabilityId, metadata };
}

describe('ConstraintFilter (SelectionPlane P0)', () => {
  const alpha = candidate('fixture.alpha', meta({ tags: ['fixture', 'transport'], supportedEnvironments: ['local', 'container'] }));
  const silent = candidate('fixture.silent', null);
  const elevated = candidate('fixture.elevated', meta({ requiredTrustLevel: 'system_admin' }));
  const missingTag = candidate('fixture.missing-tag', meta());
  const excluded = candidate('fixture.excluded', meta({ tags: ['fixture', 'transport', 'deprecated'] }));
  const noEnv = candidate('fixture.no-env', meta({ supportedEnvironments: [] }));

  it('keeps only candidates whose declarations satisfy every requirement', () => {
    const result = filterByConstraints([alpha, silent, elevated, missingTag, excluded, noEnv], {
      trustLevel: 'workspace_write',
      requiredTags: ['transport'],
      excludedTags: ['deprecated'],
      environment: 'container',
    });
    expect(result.survivors).toEqual([alpha]);
    expect(result.eliminated.map((entry) => entry.capabilityId)).toEqual([
      'fixture.silent',
      'fixture.elevated',
      'fixture.missing-tag',
      'fixture.excluded',
      'fixture.no-env',
    ]);
  });

  it('is fail-closed: absent metadata eliminates even with no requirements', () => {
    const result = filterByConstraints([alpha, silent], {});
    expect(result.survivors).toEqual([alpha]);
    expect(result.eliminated).toHaveLength(1);
    expect(result.eliminated[0]?.reason).toContain('fail-closed');
  });

  it('produces one-sentence audit reasons that identify the candidate', () => {
    const result = filterByConstraints([elevated], { trustLevel: 'read_only' });
    const reason = result.eliminated[0]?.reason ?? '';
    expect(reason).toContain('fixture.elevated');
    expect(reason).toContain("requires trust 'system_admin'");
    expect(reason.endsWith('.')).toBe(true);
    expect(reason.split('. ').length).toBeLessThanOrEqual(2);
  });

  it('eliminates candidates missing required tags or carrying excluded tags', () => {
    const result = filterByConstraints([missingTag, excluded], {
      requiredTags: ['transport'],
      excludedTags: ['deprecated'],
    });
    expect(result.eliminated).toHaveLength(2);
    expect(result.eliminated[0]?.reason).toContain("does not declare required tag 'transport'");
    expect(result.eliminated[1]?.reason).toContain("declares excluded tag 'deprecated'");
  });

  it('eliminates undeclared environments fail-closed', () => {
    const result = filterByConstraints([noEnv], { environment: 'container' });
    expect(result.survivors).toHaveLength(0);
    expect(result.eliminated[0]?.reason).toContain("environment 'container'");
    expect(result.eliminated[0]?.reason).toContain('fail-closed');
  });
});
