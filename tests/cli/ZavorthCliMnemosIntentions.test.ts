import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMnemos } from '../../src/presentation/cli/live/ZavorthCliStateAndMemoryNamespace.js';

describe('mnemos intention CLI surface (F21.3)', () => {
  let dir: string;
  let db: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-int-'));
    db = path.join(dir, 'intentions.db');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('add then list shows the pending intention', async () => {
    const added = await runMnemos(process.cwd(), [
      'intention', 'add', '--text', 'Rotate staging certificates', '--at', '2026-07-01T00:00:00.000Z', '--db', db,
    ]);
    expect(added.output).toContain('created:');

    const listed = await runMnemos(process.cwd(), ['intention', 'list', '--db', db]);
    expect(listed.output).toContain('count: 1');
    expect(listed.output).toContain('Rotate staging certificates');
    expect(listed.output).toContain('[pending]');
  });

  it('trigger fires time-based intentions whose deadline passed', async () => {
    await runMnemos(process.cwd(), [
      'intention', 'add', '--text', 'Ping the on-call rota', '--at', '2020-01-01T00:00:00.000Z', '--db', db,
    ]);
    const triggered = await runMnemos(process.cwd(), ['intention', 'trigger', '--db', db]);
    expect(triggered.output).toContain('due: 1');
    expect(triggered.output).toContain('Ping the on-call rota');
  });

  it('complete marks the intention and removes it from the pending list', async () => {
    const added = await runMnemos(process.cwd(), [
      'intention', 'add', '--text', 'Review the weekly digest', '--at', '2026-07-01T00:00:00.000Z', '--db', db,
    ]);
    const match = /created: (\S+)/.exec(added.output);
    expect(match).not.toBeNull();
    const id = match?.[1] ?? '';

    const completed = await runMnemos(process.cwd(), ['intention', 'complete', id, '--db', db]);
    expect(completed.output).toContain('complete: applied');

    const pending = await runMnemos(process.cwd(), ['intention', 'list', '--db', db]);
    expect(pending.output).toContain('count: 0');
  });

  it('cancel marks the intention as cancelled instead of pending', async () => {
    const added = await runMnemos(process.cwd(), [
      'intention', 'add', '--text', 'Clean the sandbox cache', '--at', '2026-07-01T00:00:00.000Z', '--db', db,
    ]);
    const id = /created: (\S+)/.exec(added.output)?.[1] ?? '';
    const cancelled = await runMnemos(process.cwd(), ['intention', 'cancel', id, '--db', db]);
    expect(cancelled.output).toContain('cancel: applied');

    const cancelledList = await runMnemos(process.cwd(), ['intention', 'list', '--cancelled', '--db', db]);
    expect(cancelledList.output).toContain('count: 1');
    expect(cancelledList.output).toContain('[cancelled]');
  });

  it('renders help for unknown intention subcommands', async () => {
    const result = await runMnemos(process.cwd(), ['intention', 'bogus', '--db', db]);
    expect(result.output).toContain('Subcommands');
  });
});
