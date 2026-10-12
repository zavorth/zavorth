import fs from 'fs';
import os from 'os';
import path from 'path';
import { NonInteractiveSetupService } from '../../../../src/services/plugins/NonInteractiveSetupService';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'non-interactive-'));

describe('NonInteractiveSetupService', () => {
  let svc: NonInteractiveSetupService;
  let dir: string;
  beforeEach(() => { dir = tmpDir(); svc = new NonInteractiveSetupService({ storageDir: dir }); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('creates instance', () => { expect(svc).toBeDefined(); });

  it('parses non-interactive args', () => {
    const config = svc.parseArgs(['--non-interactive', '--provider', 'openai', '--key', 'sk-test']);
    expect(config).toBeTruthy();
    expect(config!.provider).toBe('openai');
    expect(config!.apiKey).toBe('sk-test');
  });

  it('returns null without --non-interactive', () => {
    expect(svc.parseArgs(['--provider', 'openai'])).toBeNull();
  });

  it('parses skip-conversational flag', () => {
    const config = svc.parseArgs(['--non-interactive', '--skip-conversational']);
    expect(config!.skipConversational).toBe(true);
  });

  it('parses channels', () => {
    const config = svc.parseArgs(['--non-interactive', '--channels', 'telegram,discord']);
    expect(config!.channels).toEqual(['telegram', 'discord']);
  });

  it('executes setup', async () => {
    const result = await svc.execute({ provider: 'openai', apiKey: 'sk-test' });
    expect(result.success).toBe(true);
    expect(result.steps.length).toBeGreaterThan(0);
  });

  it('validates provider', async () => {
    const result = await svc.execute({ provider: 'openai' });
    expect(result.steps.find((s) => s.name === 'provider')?.status).toBe('done');
  });

  it('rejects invalid provider', async () => {
    const result = await svc.execute({ provider: 'invalid' });
    expect(result.steps.find((s) => s.name === 'provider')?.status).toBe('error');
  });

  it('generates config file', async () => {
    const result = await svc.execute({ provider: 'openai' });
    expect(result.configPath).toBeTruthy();
    expect(fs.existsSync(result.configPath!)).toBe(true);
  });
});
