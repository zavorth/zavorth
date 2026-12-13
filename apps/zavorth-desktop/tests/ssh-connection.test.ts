// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import {
  SshConnection,
  buildExecArgs,
  classifySshError,
  controlSocketPath,
  forwardSpec,
  redactSecrets,
  validateSshTarget,
  withRemoteTimeout,
  SSH_ERROR,
} from '../electron/bridge/gateway/SshConnection.js';

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  stdin = { end: vi.fn(() => undefined) };
  exitCode: number | null = null;
  signalCode: string | null = null;
  killed = false;
  kill = vi.fn(() => {
    queueMicrotask(() => {
      this.exitCode = 0;
      this.emit('exit', 0, null);
      this.emit('close', 0);
    });
    return true;
  });
  pid = 4242;
}

function fakeSpawnFactory() {
  const children: FakeChild[] = [];
  const spawnFn = vi.fn(() => {
    const child = new FakeChild();
    children.push(child);
    queueMicrotask(() => {
      child.stdout.emit('data', Buffer.from(''));
    });
    return child;
  });
  return { spawnFn, children };
}

function succeedRun(child: FakeChild, stdout = ''): void {
  child.stdout.emit('data', Buffer.from(stdout));
  child.exitCode = 0;
  child.emit('close', 0);
}

describe('validateSshTarget', () => {
  it('rejects dash-prefixed, whitespace, comma and credential-shaped hosts', () => {
    expect(() => validateSshTarget('-oProxyCommand=evil', '', 22)).toThrow('dash');
    expect(() => validateSshTarget('box example', '', 22)).toThrow('whitespace');
    expect(() => validateSshTarget('10,0,0,1', '', 22)).toThrow('commas');
    expect(() => validateSshTarget('box:secretpw', '', 22)).toThrow('password in the host field');
    expect(() => validateSshTarget('box', '-evil', 22)).toThrow('dash');
    expect(() => validateSshTarget('box', '', 0)).toThrow('port');
  });

  it('accepts plain hosts, user@host and bare IPv6', () => {
    expect(() => validateSshTarget('box.example.com', 'alice', 2222)).not.toThrow();
    expect(() => validateSshTarget('2001:db8::1', '', 22)).not.toThrow();
  });
});

describe('classifySshError precedence', () => {
  it('host-key change wins over generic auth text', () => {
    const stderr = 'REMOTE HOST IDENTIFICATION HAS CHANGED! Permission denied (publickey).';
    expect(classifySshError(stderr)).toBe(SSH_ERROR.HOST_KEY_CHANGED);
  });

  it('classifies auth, unreachable and unknown', () => {
    expect(classifySshError('Permission denied (publickey)')).toBe(SSH_ERROR.AUTH_FAILED);
    expect(classifySshError('ssh: Could not resolve hostname box: Name or service not known')).toBe(SSH_ERROR.UNREACHABLE);
    expect(classifySshError('something odd')).toBe(SSH_ERROR.UNKNOWN);
  });
});

describe('redactSecrets', () => {
  it('redacts dashboard tokens, bearer tokens and ticket params', () => {
    const out = redactSecrets(
      'ZAVORTH_DASHBOARD_SESSION_TOKEN=abc123 Authorization: Bearer tok9 https://gw/api/ws?ticket=zzz&token=yyy',
    );
    expect(out).not.toContain('abc123');
    expect(out).not.toContain('tok9');
    expect(out).not.toContain('zzz');
    expect(out).toContain('<redacted>');
  });
});

describe('arg builders', () => {
  const conn = { controlPath: '/tmp/zavorth-ssh/x.sock', user: 'alice', host: 'box.example.com', port: 2222, keyPath: '/home/a/.ssh/id' };

  it('exec args carry mux options, batch mode, accept-new and identity', () => {
    const args = buildExecArgs(conn, 'exit 0');
    expect(args).toContain('ControlMaster=auto');
    expect(args).toContain('BatchMode=yes');
    expect(args).toContain('StrictHostKeyChecking=accept-new');
    expect(args).toContain('-i');
    expect(args).toContain('alice@box.example.com');
    expect(args[args.length - 1]).toBe('exit 0');
  });

  it('no-mux exec args omit control options', () => {
    const args = buildExecArgs({ ...conn, controlPath: '' }, 'true');
    expect(args.join(' ')).not.toContain('ControlMaster');
  });

  it('forward spec binds loopback only', () => {
    expect(forwardSpec(19000, 9119)).toBe('127.0.0.1:19000:127.0.0.1:9119');
  });

  it('remote watchdog wraps a single command with detached sleeper', () => {
    const wrapped = withRemoteTimeout('zavorth --version', 15);
    expect(wrapped).toContain('(zavorth --version)');
    expect(wrapped).toContain('sleep 15');
    expect(wrapped).toContain('</dev/null >/dev/null 2>&1');
  });

  it('control socket path is short and stable per identity parts', () => {
    const a = controlSocketPath('alice', 'box.example.com', 22, '/tmp/ctl', { keyPath: '/k' });
    const b = controlSocketPath('alice', 'box.example.com', 22, '/tmp/ctl', { keyPath: '/k' });
    expect(a).toBe(b);
    expect(a.length).toBeLessThan(104);
  });
});

describe('SshConnection no-mux lifecycle', () => {
  it('open verifies with exit 0 exec; exec returns stdout; close is clean', async () => {
    const { spawnFn, children } = fakeSpawnFactory();
    const connection = new SshConnection(
      { host: 'box.example.com', user: 'alice' },
      { mux: false, spawnFn: spawnFn as never },
    );

    const opening = connection.open();
    await vi.waitFor(() => expect(children).toHaveLength(1));
    succeedRun(children[0]!);
    await opening;

    const executing = connection.exec('echo hello');
    await vi.waitFor(() => expect(children).toHaveLength(2));
    succeedRun(children[1]!, 'hello\n');
    await expect(executing).resolves.toBe('hello\n');

    await connection.close();
  });

  it('open surfaces classified auth failure', async () => {
    const { spawnFn, children } = fakeSpawnFactory();
    const connection = new SshConnection({ host: 'box.example.com' }, { mux: false, spawnFn: spawnFn as never });
    const opening = connection.open();
    // First child is the isAlive probe; fail it, then fail the dial itself.
    await vi.waitFor(() => expect(children).toHaveLength(1));
    children[0]!.exitCode = 255;
    children[0]!.emit('close', 255);
    await vi.waitFor(() => expect(children).toHaveLength(2));
    const dial = children[1]!;
    dial.stderr.emit('data', Buffer.from('Permission denied (publickey).'));
    dial.exitCode = 255;
    dial.emit('close', 255);
    await expect(opening).rejects.toMatchObject({ kind: SSH_ERROR.AUTH_FAILED });
  });

  it('forward spawns a tunnel child and resolves on the listening banner', async () => {
    const { spawnFn, children } = fakeSpawnFactory();
    const connection = new SshConnection({ host: 'box.example.com' }, { mux: false, spawnFn: spawnFn as never });
    const opening = connection.open();
    await vi.waitFor(() => expect(children).toHaveLength(1));
    succeedRun(children[0]!);
    await opening;

    const forwarding = connection.forward(19000, 9119);
    await vi.waitFor(() => expect(children).toHaveLength(2));
    const tunnel = children[1]!;
    tunnel.stderr.emit('data', Buffer.from('debug1: Local forwarding listening on 127.0.0.1 port 19000.\n'));
    await forwarding;
    await connection.close();
    expect(tunnel.kill).toHaveBeenCalled();
  });
});
