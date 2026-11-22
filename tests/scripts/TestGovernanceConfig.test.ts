import fs from 'node:fs';
import path from 'node:path';
import { findGroupOwners } from '../../scripts/audit-jest-group-coverage.mjs';
import { GROUPS } from '../../scripts/run-jest-ci-groups.mjs';

const config = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../config/test-groups.json'), 'utf8'),
);

describe('canonical Jest groups', () => {
  it('uses the same group definitions in the runner and ownership audit', () => {
    expect(GROUPS).toEqual(config.groups);
    expect(findGroupOwners('tests/runtime/agent/AgentRuntime.test.ts', config.groups)).toEqual(['runtime-agent']);
    expect(findGroupOwners('tests/apps/zavorth-desktop/WorkspaceTrustControl.test.ts', config.groups)).toEqual([]);
  });

  it('keeps identifiers unique and preserves explicit lanes', () => {
    expect(new Set(GROUPS.map((group: { id: string; lane: string }) => group.id)).size).toBe(GROUPS.length);
    expect(GROUPS.filter((group: { id: string; lane: string }) => group.lane === 'slow').map((group: { id: string; lane: string }) => group.id)).toEqual([
      'zavorth-control',
      'domain-services',
      'memory-bench',
      'runtime-agent',
      'e2e',
      'platform',
    ]);
  });
});
