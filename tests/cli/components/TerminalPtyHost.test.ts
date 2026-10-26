import { SpawnPtyBackend, TerminalPtyHost } from '../../../src/presentation/cli/pty/TerminalPtyHost.js';

function waitFor(predicate: () => boolean, timeoutMs = 8000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for PTY condition.'));
      }
    }, 25);
  });
}

describe('TerminalPtyHost', () => {
  it('captures process output into the transcript', async () => {
    const host = new TerminalPtyHost();
    host.open(process.execPath, ['-e', "console.log('pty-hello')"], process.cwd());
    await waitFor(() => host.readTranscript().includes('pty-hello'));
    expect(host.readTailLines(5).join('\n')).toContain('pty-hello');
    host.close();
  });

  it('reports exit records through the backend', async () => {
    const backend = new SpawnPtyBackend();
    const exits: Array<{ code: number | null }> = [];
    backend.onExit((exit) => exits.push({ code: exit.code }));
    backend.start(process.execPath, ['-e', 'process.exit(3)'], process.cwd());
    await waitFor(() => exits.length > 0);
    expect(exits[0]?.code).toBe(3);
  });

  it('rejects writes when nothing runs', () => {
    const host = new TerminalPtyHost();
    expect(host.write('hello').accepted).toBe(false);
    expect(host.running).toBe(false);
    expect(host.backendKind).toBe('spawn');
  });

  it('bounds the transcript buffer', async () => {
    const host = new TerminalPtyHost({ transcriptLimit: 10 });
    host.open(process.execPath, ['-e', "for (let i = 0; i < 50; i++) console.log('line-' + i)"], process.cwd());
    await waitFor(() => host.readTranscript().includes('line-49'));
    expect(host.readTailLines(100).length).toBeLessThanOrEqual(11);
    host.close();
  });
});
