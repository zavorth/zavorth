import {
  parseChannelMeshApprovalCommand,
  parseChannelMeshApprovalToken,
} from '../../../../../src/domain/channels/application/commands/ChannelMeshCommandParser.js';

describe('ChannelMeshCommandParser', () => {
  describe('explicit commands', () => {
    it('parses approve with all scopes and verb aliases', () => {
      expect(parseChannelMeshApprovalCommand('/approve abc123')).toEqual({
        action: 'approve',
        ref: 'abc123',
        choice: 'once',
      });
      expect(parseChannelMeshApprovalCommand('/approve abc123 session')).toMatchObject({ choice: 'session' });
      expect(parseChannelMeshApprovalCommand('/accept abc123 always')).toMatchObject({ action: 'approve' });
    });

    it('parses deny and reject as the same deny action', () => {
      expect(parseChannelMeshApprovalCommand('/deny abc123')).toEqual({
        action: 'deny',
        ref: 'abc123',
        choice: 'always',
      });
      expect(parseChannelMeshApprovalCommand('/reject abc123')).toMatchObject({ action: 'deny' });
    });

    it('rejects malformed commands instead of guessing', () => {
      expect(parseChannelMeshApprovalCommand('/approve')).toBeNull();
      expect(parseChannelMeshApprovalCommand('approve abc123')).toBeNull();
      expect(parseChannelMeshApprovalCommand('/approve abc 123 extra')).toBeNull();
    });

    it('parses the bulk all reference as a plain explicit command', () => {
      expect(parseChannelMeshApprovalCommand('/approve all')).toEqual({
        action: 'approve',
        ref: 'all',
        choice: 'once',
      });
      expect(parseChannelMeshApprovalCommand('/reject all')).toEqual({
        action: 'deny',
        ref: 'all',
        choice: 'always',
      });
    });

    it('parses numeric references with an explicit scope', () => {
      expect(parseChannelMeshApprovalCommand('/approve 1 always')).toEqual({
        action: 'approve',
        ref: '1',
        choice: 'always',
      });
      expect(parseChannelMeshApprovalCommand('/approve 1 session')).toMatchObject({ choice: 'session' });
    });
  });

  describe('fast-path tokens', () => {
    it('maps menu ordinals', () => {
      expect(parseChannelMeshApprovalToken('1')).toEqual({ kind: 'ordinal', ordinal: 1 });
      expect(parseChannelMeshApprovalToken('9')).toEqual({ kind: 'ordinal', ordinal: 9 });
      expect(parseChannelMeshApprovalToken('0')).toBeNull();
      expect(parseChannelMeshApprovalToken('12')).toBeNull();
    });

    it('maps every bare ordinal from 1 through 9', () => {
      for (let ordinal = 1; ordinal <= 9; ordinal += 1) {
        expect(parseChannelMeshApprovalToken(String(ordinal))).toEqual({ kind: 'ordinal', ordinal });
      }
    });

    it('rejects purged bare decision words instead of keyword matching', () => {
      expect(parseChannelMeshApprovalToken('y')).toBeNull();
      expect(parseChannelMeshApprovalToken('OK')).toBeNull();
      expect(parseChannelMeshApprovalToken('always')).toBeNull();
      expect(parseChannelMeshApprovalToken('no')).toBeNull();
      expect(parseChannelMeshApprovalToken('cancel')).toBeNull();
    });

    it('never matches natural language prose', () => {
      expect(parseChannelMeshApprovalToken('yes please go ahead and do it')).toBeNull();
      expect(parseChannelMeshApprovalToken('aprova isso por favor')).toBeNull();
      expect(parseChannelMeshApprovalToken('can you approve this?')).toBeNull();
    });
  });
});
