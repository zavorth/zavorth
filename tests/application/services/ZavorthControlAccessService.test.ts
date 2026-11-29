import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthControlAccessService, parseZavorthControlAccessAction } from '../../../src/application/services/ZavorthControlAccessService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


const queryTokenMarker = `?${new URLSearchParams({ token: '' }).toString()}`;

/**
 * The access service ignores weak environment tokens (anything shorter than
 * 32 characters, or a known placeholder) and falls back to the runtime file,
 * so the environment fixtures below must be strong enough to be honored.
 */
const STRONG_ENV_TOKEN = 'env-token-for-test-with-enough-length-0001';

describe('ZavorthControlAccessService', () => {
  it('opens the ZavorthControl without putting a reusable token in the URL', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-access-'));
    const tokenFile = path.join(tmp, 'web-api-token.txt');
    const spawn = asPartial(jest.fn(() => ({ unref: jest.fn() })));

    const service = new ZavorthControlAccessService({
      env: {},
      spawn,
      config: {
        host: '0.0.0.0',
        port: 3000,
        token: '',
        tokenFile,
        projectRoot: tmp,
      },
    });

    const snapshot = await service.run('open');

    expect(snapshot.opened).toBe(true);
    expect(snapshot.publicUrl).toBe('http://127.0.0.1:3000/control');
    expect(snapshot.url).toBe('http://127.0.0.1:3000/control');
    expect(snapshot.url).not.toContain(queryTokenMarker);
    expect(snapshot.url).not.toContain('#token=');
    expect(snapshot.tokenSource).toBe('generated-runtime-file');
    expect(snapshot.token).toMatch(/^bsk_cc_[A-Za-z0-9_-]{40,}$/);
    expect(snapshot.token).not.toContain('zavorth-access');
    expect(fs.readFileSync(tokenFile, 'utf8').trim()).toBe(snapshot.token);
    expect(spawn).toHaveBeenCalled();
  });

  it('prefers ZAVORTH_WEB_AUTH_TOKEN and only prints token when explicitly requested', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-env-'));
    const service = new ZavorthControlAccessService({
      env: { ZAVORTH_WEB_AUTH_TOKEN: STRONG_ENV_TOKEN },
      spawn: asPartial(jest.fn(() => ({ unref: jest.fn() }))),
      config: {
        host: '127.0.0.1',
        port: 3100,
        token: '',
        tokenFile: path.join(tmp, 'web-api-token.txt'),
        projectRoot: tmp,
      },
    });

    const snapshot = await service.run('token');

    expect(snapshot.token).toBe(STRONG_ENV_TOKEN);
    expect(snapshot.tokenSource).toBe('env');
    expect(snapshot.url).toBe('http://127.0.0.1:3100/control');
  });

  it('ignores placeholder env tokens and generates a strong runtime token instead', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-weak-env-'));
    const tokenFile = path.join(tmp, 'web-api-token.txt');
    const service = new ZavorthControlAccessService({
      env: { ZAVORTH_WEB_AUTH_TOKEN: 'zavorth-access-2026' },
      spawn: asPartial(jest.fn(() => ({ unref: jest.fn() }))),
      config: {
        host: '127.0.0.1',
        port: 3100,
        token: '',
        tokenFile,
        projectRoot: tmp,
      },
    });

    const snapshot = await service.run('token');

    expect(snapshot.tokenSource).toBe('generated-runtime-file');
    expect(snapshot.token).toMatch(/^bsk_cc_[A-Za-z0-9_-]{40,}$/);
    expect(snapshot.token).not.toBe('zavorth-access-2026');
    expect(fs.readFileSync(tokenFile, 'utf8').trim()).toBe(snapshot.token);
  });

  it('parses human zavorthControl actions', () => {
    expect(parseZavorthControlAccessAction('')).toBe('open');
    expect(parseZavorthControlAccessAction('abrir')).toBe('open');
    expect(parseZavorthControlAccessAction('url')).toBe('url');
    expect(parseZavorthControlAccessAction('copiar')).toBe('url');
    expect(parseZavorthControlAccessAction('token')).toBe('token');
    expect(parseZavorthControlAccessAction('status')).toBe('status');
    expect(parseZavorthControlAccessAction('doctor')).toBe('doctor');
    expect(parseZavorthControlAccessAction('repair')).toBe('repair');
    expect(parseZavorthControlAccessAction('generate-token')).toBe('generate-token');
  });

  it('diagnoses and repairs a missing runtime-file token without exposing it by default', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-repair-'));
    const tokenFile = path.join(tmp, 'runtime', 'web-api-token.txt');
    const service = new ZavorthControlAccessService({
      env: {},
      config: {
        host: '127.0.0.1',
        port: 3000,
        token: '',
        tokenFile,
        projectRoot: tmp,
      },
    });

    const before = service.doctor();
    expect(before.status).toBe('repairable');
    expect(before.tokenSource).toBe('missing');
    expect(before.problems).toContain('Local token missing.');

    const repaired = service.repair();
    expect(repaired.status).toBe('repaired');
    expect(repaired.repaired).toBe(true);
    expect(repaired.generated).toBe(true);
    expect(fs.existsSync(tokenFile)).toBe(true);

    const after = service.doctor();
    expect(after.status).toBe('ready');
    expect(after.tokenSource).toBe('runtime-file');
    expect(after.problems).toEqual([]);
  });

  it('does not rotate runtime-file token when env token is active', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-env-locked-'));
    const tokenFile = path.join(tmp, 'web-api-token.txt');
    fs.writeFileSync(tokenFile, 'file-token', 'utf8');
    const service = new ZavorthControlAccessService({
      env: { ZAVORTH_WEB_AUTH_TOKEN: STRONG_ENV_TOKEN },
      config: {
        host: '127.0.0.1',
        port: 3000,
        token: '',
        tokenFile,
        projectRoot: tmp,
      },
    });

    const result = service.generateToken();
    expect(result.status).toBe('env-locked');
    expect(result.generated).toBe(false);
    expect(result.notes.join('\n')).toContain('ZAVORTH_WEB_AUTH_TOKEN');
    expect(fs.readFileSync(tokenFile, 'utf8')).toBe('file-token');
  });
});
