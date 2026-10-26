import {
  isDiscoveryTriageAssessment,
  parseDiscoveryTriageResponse,
} from '../../../src/domain/external-agents/discovery/DiscoveryTriage.js';

const RESPONSE: Record<string, unknown> = {
  assessments: [
    {
      fingerprint: 'a'.repeat(64),
      verdict: 'agent',
      preferredTransport: 'cli',
      capabilities: ['tool.search', 'tool.patch'],
      operationalConstraints: ['requires terminal'],
      rationale: 'declares an agent identity with structured tools',
    },
  ],
};

describe('DiscoveryTriage contract (discovery P1.b.3)', () => {
  it('parses a valid triage response', () => {
    const assessments = parseDiscoveryTriageResponse(RESPONSE);
    expect(assessments).not.toBeNull();
    expect(assessments).toHaveLength(1);
    expect(assessments?.[0]?.verdict).toBe('agent');
    expect(assessments?.[0]?.preferredTransport).toBe('cli');
    expect(assessments?.[0]?.capabilities).toEqual(['tool.search', 'tool.patch']);
    expect(assessments?.[0]?.rationale).toContain('agent identity');
  });

  it('applies array defaults so discard verdicts stay valid without mappings', () => {
    const assessments = parseDiscoveryTriageResponse({
      assessments: [{ fingerprint: 'b'.repeat(64), verdict: 'os-utility', rationale: 'a version control utility' }],
    });
    expect(assessments?.[0]?.capabilities).toEqual([]);
    expect(assessments?.[0]?.operationalConstraints).toEqual([]);
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseDiscoveryTriageResponse({ ...RESPONSE, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"assessments":[{"fingerprint":"${'a'.repeat(64)}","verdict":"agent","rationale":"x"}],"__proto__":{"polluted":true}}`,
    );
    expect(parseDiscoveryTriageResponse(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects malformed verdicts and fingerprint formats (anti-hallucination)', () => {
    expect(
      parseDiscoveryTriageResponse({
        assessments: [{ fingerprint: 'a'.repeat(64), verdict: 'maybe', rationale: 'x' }],
      }),
    ).toBeNull();
    expect(
      parseDiscoveryTriageResponse({
        assessments: [{ fingerprint: 'not-hex', verdict: 'agent', rationale: 'x' }],
      }),
    ).toBeNull();
    expect(
      parseDiscoveryTriageResponse({
        assessments: [{ fingerprint: 'a'.repeat(64), verdict: 'agent' }],
      }),
    ).toBeNull();
  });

  it('rejects an empty assessment list and non-object payloads', () => {
    expect(parseDiscoveryTriageResponse({ assessments: [] })).toBeNull();
    expect(parseDiscoveryTriageResponse('text')).toBeNull();
    expect(parseDiscoveryTriageResponse([RESPONSE])).toBeNull();
  });

  it('type guard matches schema validation', () => {
    const valid = (RESPONSE.assessments as Array<Record<string, unknown>>)[0];
    expect(isDiscoveryTriageAssessment(valid)).toBe(true);
    expect(isDiscoveryTriageAssessment({ ...valid, verdict: 'maybe' })).toBe(false);
  });
});
