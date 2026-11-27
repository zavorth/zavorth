import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildZavorthDoctorPremiumSnapshot,
  runZavorthDoctorPremium,
} from '../../../src/presentation/cli/doctor';

describe('Zavorth premium doctor', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('builds actionable checks without leaking secrets', () => {
    const root = createWorkspace();
    fs.writeFileSync(path.join(root, '.env'), [
      'ZAVORTH_DEFAULT_PROVIDER=openai',
      'OPENAI_MODEL=gpt-4.1',
      'OPENAI_API_KEY=sk-secret-value',
      'TELEGRAM_BOT_TOKEN=telegram-secret',
    ].join('\n'), 'utf8');

    const snapshot = buildZavorthDoctorPremiumSnapshot({
      projectRoot: root,
      now: () => new Date('2026-05-22T10:00:00.000Z'),
    });

    expect(snapshot.contractVersion).toBe('zavorth-doctor-premium/1');
    expect(snapshot.checks.map((check) => check.id)).toEqual(expect.arrayContaining([
      'node-runtime',
      'provider',
      'gateway',
      'telegram',
      'effect-boundary',
      'local-storage',
      'gateway-connectivity',
      'sqlite-integrity',
    ]));
    expect(snapshot.checks.find((check) => check.id === 'effect-boundary')?.status).toBe('pass');
    expect(snapshot.checks.find((check) => check.id === 'zavorthControl')?.status).toBe('pass');
    expect(JSON.stringify(snapshot)).toContain('OPENAI_API_KEY=[redacted]');
    expect(JSON.stringify(snapshot)).not.toContain('sk-secret-value');
    expect(JSON.stringify(snapshot)).not.toContain('telegram-secret');
  });

  it('renders the premium doctor screen and supports json output', () => {
    const root = createWorkspace();
    const text = runZavorthDoctorPremium({ projectRoot: root });
    const json = runZavorthDoctorPremium({ projectRoot: root, json: true });

    expect(text.output).toContain('Doctor');
    expect(text.output).toContain('Runtime status');
    expect(text.output).toContain('Next actions');
    expect(JSON.parse(json.output).snapshot.contractVersion).toBe('zavorth-doctor-premium/1');
  });

  it('supports the fix and dry-run flags and reports repair steps', () => {
    const root = createWorkspace();
    const repairCalls: Array<boolean | undefined> = [];
    const dependencies = {
      bootstrapRepair: {
        repair: (options: { dryRun?: boolean }) => {
          repairCalls.push(options.dryRun);
          const dryRun = options.dryRun === true;
          return {
            summary: dryRun ? 'Correction plan generated with 1 safe action(s).' : 'Safe corrections applied.',
            steps: [{
              title: 'Install dependencies',
              status: dryRun ? 'skipped' : 'executed',
              command: 'npm install',
              output: dryRun ? 'Dry-run: the safe correction was planned, but not executed.' : 'Dependencies installed.',
            }],
          };
        },
      },
      controlAccess: {
        repair: () => ({
          ok: true,
          notes: ['The local token already exists.'],
        }),
      },
    };

    const resultDry = runZavorthDoctorPremium({
      projectRoot: root,
      fix: true,
      dryRun: true,
      dependencies,
    });
    expect(resultDry.output).toContain('Starting Doctor Auto-Repair...');
    expect(resultDry.output).toContain('(Dry Run)');
    expect(resultDry.output).toContain('Bootstrap repair:');
    expect(resultDry.output).toContain('Install dependencies | Status: skipped');

    const resultReal = runZavorthDoctorPremium({
      projectRoot: root,
      fix: true,
      dryRun: false,
      dependencies,
    });
    expect(resultReal.output).toContain('Starting Doctor Auto-Repair...');
    expect(resultReal.output).not.toContain('(Dry Run)');
    expect(resultReal.output).toContain('Bootstrap repair:');
    expect(resultReal.output).toContain('Install dependencies | Status: executed');
    expect(repairCalls).toEqual([true, false]);
  });

  function createWorkspace(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-doctor-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'src', 'domain', 'security'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'domain', 'ecosystem', 'tools', 'governance'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'shared', 'runtime', 'rehearsal'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'shared', 'runtime', 'commit'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'ai-gateway', 'app', '(zavorthControl)', 'control'), { recursive: true });
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), '{}', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'host.ts'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'domain', 'security', 'EffectPolicyKernel.ts'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'domain', 'ecosystem', 'tools', 'governance', 'ToolEffectMapper.ts'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'shared', 'runtime', 'rehearsal', 'RehearsalRunner.ts'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'shared', 'runtime', 'commit', 'CommitExecutor.ts'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'scripts', 'effect-boundary-invariants-check.mjs'), '', 'utf8');
    fs.writeFileSync(path.join(root, 'docs', 'security.md'), '', 'utf8');
    return root;
  }
});
