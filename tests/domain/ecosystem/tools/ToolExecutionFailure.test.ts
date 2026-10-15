import {
  buildToolExecutionFailure,
  classifyToolFailureCode,
  isToolExecutionFailure,
  parseSerializedToolFailure,
  serializeToolFailure,
  TOOL_FAILURE_CODES,
  toolExecutionFailureSchema,
  type ToolExecutionFailure,
} from '../../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';

describe('ToolExecutionFailure contract', () => {
  it('builds a valid, self-describing failure payload from an Error', () => {
    const failure = buildToolExecutionFailure({
      error: new Error('spawn docker ENOENT'),
      operation: 'process execution failed',
    });

    expect(toolExecutionFailureSchema.safeParse(failure).success).toBe(true);
    expect(failure.success).toBe(false);
    expect(failure.error).toContain('ENOENT');
    expect(failure.code).toBe('PROCESS_ERROR');
    expect(failure.recoverable).toBe(true);
    expect(failure.suggestedAction).toBeTruthy();
  });

  it('prefers permission and not-found signals from the message over the operation tag', () => {
    expect(classifyToolFailureCode('process execution failed', 'EACCES: permission denied')).toBe('PROCESS_ERROR');
    expect(classifyToolFailureCode(undefined, 'EACCES: permission denied, open /etc/shadow')).toBe('PERMISSION_DENIED');
    expect(classifyToolFailureCode(undefined, 'ENOENT: no such file or directory')).toBe('NOT_FOUND');
    expect(classifyToolFailureCode(undefined, 'request timed out after 30000ms')).toBe('TIMEOUT');
    expect(classifyToolFailureCode('validation failed', 'whatever')).toBe('VALIDATION_ERROR');
    expect(classifyToolFailureCode(undefined, 'something odd happened')).toBe('UNKNOWN');
  });

  it('marks non-recoverable codes as not recoverable by default', () => {
    const failure = buildToolExecutionFailure({ error: new Error('bad input'), code: 'VALIDATION_ERROR' });
    expect(failure.recoverable).toBe(false);
  });

  it('survives non-Error throwables without leaking types', () => {
    const failure = buildToolExecutionFailure({ error: 'string failure', code: 'NETWORK_ERROR' });
    expect(failure.error).toBe('string failure');
    expect(isToolExecutionFailure(failure)).toBe(true);
  });

  it('falls back to a safe message for empty errors', () => {
    const failure = buildToolExecutionFailure({ error: '' });
    expect(failure.error.length).toBeGreaterThan(0);
    expect(failure.code).toBe('UNKNOWN');
  });

  it('serializes to JSON and parses back through the boundary schema', () => {
    const failure: ToolExecutionFailure = buildToolExecutionFailure({
      error: new Error('disk full'),
      operation: 'filesystem operation failed',
      details: { path: '/tmp/x' },
    });
    const serialized = serializeToolFailure(failure);
    const roundTrip = parseSerializedToolFailure(serialized);
    expect(roundTrip).not.toBeNull();
    expect(roundTrip?.code).toBe('FILESYSTEM_ERROR');
    expect(roundTrip?.details).toEqual({ path: '/tmp/x' });
  });

  it('rejects malformed payloads at the boundary', () => {
    expect(isToolExecutionFailure(null)).toBe(false);
    expect(isToolExecutionFailure({})).toBe(false);
    expect(isToolExecutionFailure({ success: true, error: 'x', code: 'UNKNOWN', recoverable: true })).toBe(false);
    expect(isToolExecutionFailure({ success: false, error: '', code: 'UNKNOWN', recoverable: true })).toBe(false);
    expect(isToolExecutionFailure({ success: false, error: 'x', code: 'MADE_UP', recoverable: true })).toBe(false);
    expect(parseSerializedToolFailure('not json')).toBeNull();
    expect(parseSerializedToolFailure('{"success":true}')).toBeNull();
  });

  it('covers every exported code in the enum', () => {
    for (const code of TOOL_FAILURE_CODES) {
      const failure = buildToolExecutionFailure({ error: new Error('probe'), code });
      expect(failure.code).toBe(code);
      expect(toolExecutionFailureSchema.safeParse(failure).success).toBe(true);
    }
  });
});
