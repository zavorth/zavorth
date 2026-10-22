import { describe, expect, it } from '@jest/globals';
import {
  ModeErrorCode,
  assertKnownCapability,
  toolsForCapabilities,
  toolsForCapability,
} from '../../../src/domain/modes/index.js';

describe('capability catalog', () => {
  it('maps the stable capability language onto concrete tools', () => {
    expect(toolsForCapability('read_files')).toEqual(['read']);
    expect(toolsForCapability('write_files')).toEqual(
      expect.arrayContaining(['write', 'edit', 'multiedit', 'apply_patch']),
    );
    expect(toolsForCapability('execute_commands')).toEqual(['bash']);
    expect(toolsForCapability('delegate')).toEqual(['task', 'actor']);
  });

  it('throws CAPABILITY_MISSING for unknown capabilities — a typo never grants silently', () => {
    expect(() => assertKnownCapability('read_files ')).toThrow(ModeErrorCode.CapabilityMissing);
    expect(() => assertKnownCapability('write_filez')).toThrow(ModeErrorCode.CapabilityMissing);
    expect(() => toolsForCapability('execute_all_things')).toThrow(ModeErrorCode.CapabilityMissing);
  });

  it('unions tools across a capability set, de-duplicated and stable', () => {
    const tools = toolsForCapabilities(['read_files', 'search_files', 'read_files']);
    expect(tools).toEqual(expect.arrayContaining(['read', 'grep', 'glob']));
    expect(new Set(tools).size).toBe(tools.length);
  });

  it('maps tier-gated capabilities to no tool (gateway-enforced)', () => {
    expect(toolsForCapability('network')).toEqual([]);
    expect(toolsForCapability('delete')).toEqual([]);
  });
});
