import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionModeCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/CompanionModeCommandDescriptor.js';

const tempRoots: string[] = [];

function makeDescriptor(): { descriptor: CompanionModeCommandDescriptor; storageRoot: string } {
  const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-command-'));
  tempRoots.push(storageRoot);
  return { descriptor: new CompanionModeCommandDescriptor({ storageRoot }), storageRoot };
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompanionModeCommandDescriptor (U0)', () => {
  test('missing and unknown actions resolve to status', async () => {
    const { descriptor } = makeDescriptor();

    const missing = await descriptor.execute({});
    expect(missing.success).toBe(true);
    expect(missing.formattedOutput).toContain('Thea companion mode: OFF');

    const unknown = await descriptor.execute({ _: ['warp'] });
    expect(unknown.success).toBe(true);
    expect(unknown.formattedOutput).toContain('Thea companion mode: OFF');
  });

  test('status output contains Thea and the current state', async () => {
    const { descriptor } = makeDescriptor();

    const result = await descriptor.execute({ action: 'status' });

    expect(result.success).toBe(true);
    expect(result.message).toContain('Thea');
    expect(result.message).toContain('off');
    expect(result.formattedOutput).toContain('Thea companion mode: OFF');
  });

  test('positional verbs and on/off aliases drive every action', async () => {
    const { descriptor } = makeDescriptor();

    const activated = await descriptor.execute({ _: ['on'] });
    expect(activated.success).toBe(true);
    expect(activated.formattedOutput).toContain('Thea companion mode: ACTIVE');

    const paused = await descriptor.execute({ _: ['pause'] });
    expect(paused.success).toBe(true);
    expect(paused.message).toContain('paused');

    const resumed = await descriptor.execute({ _: ['resume'] });
    expect(resumed.success).toBe(true);
    expect(resumed.message).toContain('active');

    const exited = await descriptor.execute({ _: ['exit'] });
    expect(exited.success).toBe(true);
    expect(exited.message).toContain('off');
  });

  test('/companion off exits an active mode', async () => {
    const { descriptor } = makeDescriptor();

    await descriptor.execute({ _: ['activate'] });
    const exited = await descriptor.execute({ _: ['off'] });

    expect(exited.success).toBe(true);
    expect(exited.message).toContain('off');
    expect(exited.data?.state).toBe('off');
  });

  test('activate prints the envelope card derived from the actual envelope', async () => {
    const { descriptor } = makeDescriptor();

    const result = await descriptor.execute({ _: ['activate'] });

    expect(result.success).toBe(true);
    expect(result.formattedOutput).toContain('Thea companion mode: ACTIVE');
    expect(result.formattedOutput).toContain('Auto: local writes, local execution');
    expect(result.formattedOutput).toContain('Drafts only: external messages');
    expect(result.formattedOutput).toContain('Asks first: money, anything irreversible');
    expect(result.formattedOutput).toContain('Vigilance and the daily brief keep running in every mode.');
  });

  test('exit works end to end and persists the off state', async () => {
    const { descriptor, storageRoot } = makeDescriptor();

    await descriptor.execute({ action: 'activate' });
    const result = await descriptor.execute({ action: 'exit' });

    expect(result.success).toBe(true);
    expect(result.message).toContain('off');
    const persisted = JSON.parse(fs.readFileSync(path.join(storageRoot, 'mode.json'), 'utf8'));
    expect(persisted.state).toBe('off');
  });

  test('illegal transition surfaces the typed error message in the result', async () => {
    const { descriptor } = makeDescriptor();

    const result = await descriptor.execute({ action: 'pause' });

    expect(result.success).toBe(false);
    expect(result.error).toBe('ILLEGAL_TRANSITION');
    expect(result.message).toContain('off');
    expect(result.message).toContain('paused');
  });
});
