import { describe, expect, it } from 'vitest';
import { resolveToolStatus } from '../src/thread/toolStatus';

describe('resolveToolStatus', () => {
  it('defaults to success', () => {
    expect(resolveToolStatus('all done')).toBe('success');
    expect(resolveToolStatus('')).toBe('success');
    expect(resolveToolStatus(undefined)).toBe('success');
  });

  it('flags explicit failure signals case-insensitively', () => {
    expect(resolveToolStatus('Task failed with code 1')).toBe('error');
    expect(resolveToolStatus('ERROR: file not found')).toBe('error');
    expect(resolveToolStatus('a failure occurred')).toBe('error');
  });
});
