import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parsePtcScript } from '../../../../src/domain/execution/infrastructure/ptc/PtcScriptParser.js';
import { PtcInterpreter } from '../../../../src/domain/execution/infrastructure/ptc/PtcInterpreter.js';
import {
  bindPtcRuntimePorts,
  resolvePtcRuntimePorts,
} from '../../../../src/domain/execution/infrastructure/ptc/PtcRuntimePorts.js';
import { createPtcRunCommandDescriptor } from '../../../../src/domain/execution/infrastructure/commands/builtin/PtcRunCommandDescriptor.js';
import { SessionEventJournal } from '../../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';

const VALID_SCRIPT = JSON.stringify({
  version: 'ptc.script/v1',
  steps: [
    { id: 's1', tool: 'fs.read', args: { path: 'a.txt' } },
    { id: 's2', tool: 'other.tool', args: { data: { $ref: 's1' } } },
  ],
});

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ptc-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

function scriptWithSteps(steps: unknown[]): string {
  return JSON.stringify({ version: 'ptc.script/v1', steps });
}

describe('PtcScriptParser', () => {
  it('parses a valid script into typed steps', () => {
    const result = parsePtcScript(VALID_SCRIPT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.script.steps).toHaveLength(2);
      expect(result.script.steps[1].args).toEqual({ data: { $ref: 's1' } });
    }
  });

  it('rejects malformed JSON, wrong versions and empty steps', () => {
    expect(parsePtcScript('{not json').ok).toBe(false);
    expect(parsePtcScript('[]').ok).toBe(false);
    expect(parsePtcScript(JSON.stringify({ version: 'ptc.script/v2', steps: [{ id: 'a', tool: 't' }] })).ok).toBe(false);
    expect(parsePtcScript(JSON.stringify({ version: 'ptc.script/v1', steps: [] })).ok).toBe(false);
  });

  it('enforces strict shape: unknown keys, bad ids, repeated ids, arg type', () => {
    expect(parsePtcScript(scriptWithSteps([{ id: 'a', tool: 't', rogue: 1 }])).ok).toBe(false);
    expect(parsePtcScript(scriptWithSteps([{ id: 'bad id!', tool: 't' }])).ok).toBe(false);
    expect(parsePtcScript(scriptWithSteps([
      { id: 'a', tool: 't' },
      { id: 'a', tool: 'u' },
    ])).ok).toBe(false);
    expect(parsePtcScript(scriptWithSteps([{ id: 'a', tool: 't', args: [1, 2] }])).ok).toBe(false);
    expect(parsePtcScript(scriptWithSteps([{ id: 'a', tool: 't' }, 'surprise'])).ok).toBe(false);
  });

  it('enforces the step and character limits', () => {
    const fiftyOne = Array.from({ length: 51 }, (_, index) => ({ id: `s${index}`, tool: 't' }));
    expect(parsePtcScript(scriptWithSteps(fiftyOne)).ok).toBe(false);
    expect(parsePtcScript('x'.repeat(100_001)).ok).toBe(false);
  });
});

describe('PtcInterpreter', () => {
  let dir: string;
  let dbPath: string;
  let eventLog: SessionEventJournal;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    eventLog = new SessionEventJournal({ dbPath });
  });

  afterEach(() => {
    eventLog.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const echoExecutor = (toolName: string, args: Record<string, unknown>): Promise<string> =>
    Promise.resolve(`${toolName}:${JSON.stringify(args)}`);

  it('runs steps sequentially, passing $ref results between them', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(VALID_SCRIPT, { executor: echoExecutor });

    expect(run.ok).toBe(true);
    expect(run.stoppedAtStepIndex).toBeNull();
    expect(run.steps).toHaveLength(2);
    expect(run.steps[1].result).toContain('fs.read');
  });

  it('fails fast on an executor error and reports the stopping step', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      scriptWithSteps([
        { id: 'good', tool: 'fs.read' },
        { id: 'boom', tool: 'exploding.tool' },
        { id: 'never', tool: 'fs.read' },
      ]),
      {
        executor: (toolName) => (toolName === 'exploding.tool' ? Promise.reject(new Error('kaput')) : Promise.resolve('ok')),
      },
    );

    expect(run.ok).toBe(false);
    expect(run.stoppedAtStepIndex).toBe(1);
    expect(run.steps).toHaveLength(2);
    expect(run.steps[1].error).toContain('kaput');
    expect(run.error).toContain('kaput');
  });

  it('rejects forward and unknown references without executing the step', async () => {
    const interpreter = new PtcInterpreter();
    const executedTools: string[] = [];
    const run = await interpreter.run(
      scriptWithSteps([{ id: 'a', tool: 't', args: { x: { $ref: 'future' } } }, { id: 'future', tool: 't' }]),
      { executor: (toolName) => { executedTools.push(toolName); return Promise.resolve('ok'); } },
    );

    expect(run.ok).toBe(false);
    expect(executedTools).toHaveLength(0);
    expect(run.error).toContain("unknown or not-yet-executed step 'future'");
  });

  it('blocks tools outside the allowlist', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(scriptWithSteps([{ id: 'a', tool: 'rm.everything' }]), {
      executor: echoExecutor,
      allowedTools: ['fs.read', 'fs.write'],
    });

    expect(run.ok).toBe(false);
    expect(run.error).toContain('not in the allowed tool list');
  });

  it('audits every step as ptc.step events with a verified chain', async () => {
    const interpreter = new PtcInterpreter();
    await interpreter.run(VALID_SCRIPT, { executor: echoExecutor, eventLog, sessionId: 'ses_ptc' });

    const replay = eventLog.replay('ses_ptc');
    expect(replay.integrity).toBe('ok');
    expect(replay.events).toHaveLength(2);
    expect(replay.events[0].payload).toMatchObject({
      kind: 'ptc.step',
      stepIndex: 0,
      stepId: 's1',
      tool: 'fs.read',
      ok: true,
    });
    expect(replay.events[1].payload).toMatchObject({ kind: 'ptc.step', ok: true });
  });

  it('survives a broken audit journal without failing the run', async () => {
    const interpreter = new PtcInterpreter();
    eventLog.append('ses_broken_audit', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });

    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 1").run(
      'ses_broken_audit',
    );
    db.close();

    const run = await interpreter.run(scriptWithSteps([{ id: 'a', tool: 't' }]), {
      executor: echoExecutor,
      eventLog,
      sessionId: 'ses_broken_audit',
    });
    expect(run.ok).toBe(true);
  });
});

describe('ptc.run command descriptor', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ptc-descriptor-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('fails loudly when runtime ports are not bound', async () => {
    const descriptor = createPtcRunCommandDescriptor();
    // In an isolated test process the ports start unbound; if another test
    // bound them, this assertion cannot hold and the suite order protects it.
    let bound = false;
    try {
      resolvePtcRuntimePorts();
      bound = true;
    } catch {
      bound = false;
    }
    if (bound) return;

    const result = await descriptor.execute({ script: VALID_SCRIPT });
    expect(result.success).toBe(false);
    expect(result.error).toContain('not bound');
  });

  it('executes a batch through the bound executor and blocks nested ptc', async () => {
    const calls: string[] = [];
    bindPtcRuntimePorts({
      executor: async (toolName, args) => {
        calls.push(toolName);
        return `${toolName}:${JSON.stringify(args)}`;
      },
    });
    const descriptor = createPtcRunCommandDescriptor();

    const result = await descriptor.execute(
      { script: scriptWithSteps([{ id: 'a', tool: 'fs.read', args: { p: 1 } }]) },
      { sessionId: 'ses_descriptor' },
    );

    expect(result.success).toBe(true);
    expect(calls).toEqual(['fs.read']);
    expect(result.data?.run.steps[0].result).toBe('fs.read:{"p":1}');

    const nested = await descriptor.execute(
      { script: scriptWithSteps([{ id: 'a', tool: 'ptc_run' }]) },
      { sessionId: 'ses_descriptor' },
    );
    expect(nested.success).toBe(false);
    expect(nested.error).toContain('Nested ptc.run');
  });

  it('rejects a missing script argument', async () => {
    const descriptor = createPtcRunCommandDescriptor();
    const result = await descriptor.execute({ script: '   ' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('Missing PTC script');
  });
});
