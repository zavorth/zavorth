import {
  EXECUTION_OUTCOME_KINDS,
  isExecutionOutcomeKind,
  parseReliabilityOutcomeRecord,
} from '../../../../src/domain/execution/health/ExecutionOutcomeKind.js';

const VALID_RECORD: Record<string, unknown> = {
  agentId: 'discovery-demo-cli',
  kind: 'transient-failure',
  at: 1_780_000_000_000,
  summary: 'socket hung up while the agent answered the health probe',
};

describe('ExecutionOutcomeKind contract (P7.a.1 lean health)', () => {
  it('accepts exactly the four canonical outcome kinds', () => {
    expect(EXECUTION_OUTCOME_KINDS).toEqual([
      'succeeded',
      'transient-failure',
      'deterministic-failure',
      'governed-refusal',
    ]);
    for (const kind of EXECUTION_OUTCOME_KINDS) {
      expect(isExecutionOutcomeKind(kind)).toBe(true);
    }
  });

  it('rejects malformed kind labels fail-closed', () => {
    expect(isExecutionOutcomeKind('failed')).toBe(false);
    expect(isExecutionOutcomeKind('sentinel-block')).toBe(false);
    expect(isExecutionOutcomeKind('')).toBe(false);
    expect(isExecutionOutcomeKind(null)).toBe(false);
    expect(isExecutionOutcomeKind(123)).toBe(false);
  });

  it('parses a valid outcome record', () => {
    const record = parseReliabilityOutcomeRecord(VALID_RECORD);
    expect(record).not.toBeNull();
    expect(record?.agentId).toBe('discovery-demo-cli');
    expect(record?.kind).toBe('transient-failure');
    expect(record?.source).toBeUndefined();
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseReliabilityOutcomeRecord({ ...VALID_RECORD, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"agentId":"demo","kind":"succeeded","at":1,"summary":"ok","__proto__":{"polluted":true}}`,
    );
    expect(parseReliabilityOutcomeRecord(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects malformed records', () => {
    expect(parseReliabilityOutcomeRecord({ ...VALID_RECORD, agentId: '  ' })).toBeNull();
    expect(parseReliabilityOutcomeRecord({ ...VALID_RECORD, summary: '' })).toBeNull();
    expect(parseReliabilityOutcomeRecord({ ...VALID_RECORD, at: -1 })).toBeNull();
    expect(parseReliabilityOutcomeRecord({ ...VALID_RECORD, kind: 'maybe' })).toBeNull();
    expect(parseReliabilityOutcomeRecord('text')).toBeNull();
    expect(parseReliabilityOutcomeRecord(null)).toBeNull();
  });
});
