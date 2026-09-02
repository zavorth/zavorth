import { describe, it, expect } from 'vitest';
import {
  TRANSPORT_KINDS,
  TRANSPORT_RICHNESS,
  isTransportKind,
  parseTransportKind,
} from '../../../src/domain/external-agents/TransportKind.js';

describe('TransportKind', () => {
  it('declares exactly the four known transport kinds', () => {
    expect([...TRANSPORT_KINDS].sort()).toEqual(['acp', 'cli', 'http', 'mcp']);
  });

  it('richness is strictly ordered acp > mcp > http > cli', () => {
    expect(TRANSPORT_RICHNESS.acp).toBeGreaterThan(TRANSPORT_RICHNESS.mcp);
    expect(TRANSPORT_RICHNESS.mcp).toBeGreaterThan(TRANSPORT_RICHNESS.http);
    expect(TRANSPORT_RICHNESS.http).toBeGreaterThan(TRANSPORT_RICHNESS.cli);
  });

  describe('isTransportKind', () => {
    it('accepts known kinds', () => {
      for (const kind of TRANSPORT_KINDS) {
        expect(isTransportKind(kind)).toBe(true);
      }
    });

    it('rejects unknown values', () => {
      expect(isTransportKind('grpc')).toBe(false);
      expect(isTransportKind('')).toBe(false);
      expect(isTransportKind(42)).toBe(false);
      expect(isTransportKind(null)).toBe(false);
      expect(isTransportKind(undefined)).toBe(false);
      expect(isTransportKind({ kind: 'acp' })).toBe(false);
    });
  });

  describe('parseTransportKind', () => {
    it('returns the kind when valid', () => {
      expect(parseTransportKind('acp')).toBe('acp');
      expect(parseTransportKind('cli')).toBe('cli');
    });

    it('returns null when invalid', () => {
      expect(parseTransportKind('websocket')).toBeNull();
      expect(parseTransportKind(1)).toBeNull();
    });
  });
});
