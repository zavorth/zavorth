import { parseSelfmodArgs } from '../../src/presentation/cli/ZavorthCliRegistrySelfmod';

describe('parseSelfmodArgs (zavorth selfmod CLI)', () => {
  it('parses preview with --file and --instruction', () => {
    expect(parseSelfmodArgs('preview --file docs/note.md --instruction "fix heading"')).toEqual({
      action: 'preview',
      filePath: 'docs/note.md',
      instruction: 'fix heading',
    });
  });

  it('parses the legacy "<file> -- <instruction>" form', () => {
    expect(parseSelfmodArgs('preview docs/note.md -- fix heading')).toEqual({
      action: 'preview',
      filePath: 'docs/note.md',
      instruction: 'fix heading',
    });
  });

  it('parses goal previews', () => {
    expect(parseSelfmodArgs('preview --goal "harden the gateway"')).toEqual({
      action: 'goal',
      goal: 'harden the gateway',
    });
  });

  it('parses apply and rollback with --yes', () => {
    expect(parseSelfmodArgs('apply abc-123 --yes')).toEqual({ action: 'apply', previewId: 'abc-123', yes: true });
    expect(parseSelfmodArgs('rollback chg-9')).toEqual({ action: 'rollback', changeId: 'chg-9', yes: false });
  });

  it('parses history with a default and explicit limit', () => {
    expect(parseSelfmodArgs('history')).toEqual({ action: 'history', last: 20 });
    expect(parseSelfmodArgs('history --last 5')).toEqual({ action: 'history', last: 5 });
  });

  it('rejects empty or malformed input', () => {
    expect(parseSelfmodArgs('')).toBeNull();
    expect(parseSelfmodArgs('preview')).toBeNull();
  });
});
