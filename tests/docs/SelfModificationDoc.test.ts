import fs from 'fs';
import path from 'path';


describe('Self-modification docs', () => {
  it('documents preview as the default mode and approvals as the only chat apply path', () => {
    const docPath = path.resolve(__dirname, '../../docs', 'self-modification.md');
    const content = fs.readFileSync(docPath, 'utf8');

    expect(content).toContain('/selfmod <relative_file> -- <instruction>');
    expect(content).toContain('/selfmod goal -- <goal>');
    expect(content).toContain('/selfmod rollback <change_id>');
    expect(content).toContain('preview` is the default mode and never writes to the file:');
    expect(content).toContain('`apply` is not a chat subcommand');
    expect(content).toContain('/approve <permission_id>');
    expect(content).toContain('zavorth selfmod apply <previewId> --yes');
    expect(content).toContain('Chat `rollback` is restricted to `owner` or `trusted` users');
    expect(content).toContain('private chat and requires `BUILD` mode.');
    // Chat surfaces no apply subcommand: the slash apply syntax is gone.
    expect(content).not.toContain('/selfmod apply <preview_id>');
  });

  it('documents every selfmod surface honestly: alias, CLI, gateway socket and LLM tools', () => {
    const docPath = path.resolve(__dirname, '../../docs', 'self-modification.md');
    const content = fs.readFileSync(docPath, 'utf8');

    expect(content).toContain('/selfmodify');
    expect(content).toContain('zavorth selfmod');
    expect(content).toContain('--yes');
    expect(content).toContain('command.exec');
    expect(content).toContain('selfmod.preview');
    expect(content).toContain('selfmod.apply');
    expect(content).toContain('selfmod.rollback');
    expect(content).toContain('approval-driven');
  });

  it('documents the read-only preview mechanism and the docs tier', () => {
    const docPath = path.resolve(__dirname, '../../docs', 'self-modification.md');
    const content = fs.readFileSync(docPath, 'utf8');

    expect(content).toContain('Preview is read-only');
    expect(content).toContain('tmp/selfmod-validation');
    expect(content).toContain('tmp/selfmod-shadow-workspaces/');
    expect(content).toContain('`.md`');
    expect(content).toContain('`.yml`, `.yaml`');
    expect(content).toContain('In-memory YAML parse');
  });

  it('documents receipts, journal and history semantics', () => {
    const docPath = path.resolve(__dirname, '../../docs', 'self-modification.md');
    const content = fs.readFileSync(docPath, 'utf8');

    expect(content).toContain('data/runtime/selfmod-history/<change_id>.json');
    expect(content).toContain('data/runtime/selfmod-history/rollback-<change_id>.json');
    expect(content).toContain('kind: "rollback"');
    expect(content).toContain('skippedConflicts');
    expect(content).toContain('data/runtime/selfmod-journal/journal-YYYY-MM-DD.jsonl');
    expect(content).toContain('ZAVORTH_SELFMOD_JOURNAL_DIR');
    expect(content).toContain('fail-closed');
  });

  it('links the README to the dedicated self-modification guide', () => {
    const readmePath = path.resolve(__dirname, '../../README.md');
    const content = fs.readFileSync(readmePath, 'utf8');

    expect(content).toContain('docs/self-modification.md');
    expect(content).toContain('/selfmod <relative_file> -- <instruction>');
    expect(content).toContain('/selfmod goal -- <goal>');
    expect(content).toContain('/selfmod rollback <change_id>');
    expect(content).not.toContain('/selfmod apply <preview_id>');
  });
});
