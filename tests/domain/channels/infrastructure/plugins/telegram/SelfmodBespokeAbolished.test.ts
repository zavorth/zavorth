import fs from 'fs';
import path from 'path';

/**
 * P8/S1 structural gate: the Telegram transport holds ZERO selfmod business
 * logic. The self-modification flow lives only in the central shared-surface
 * command plane (SharedSurfaceWorkflowGovernanceCommandPack) and the shared
 * governance core; every surface reaches it through the same dispatch.
 *
 * If a /selfmod binding, a bespoke controller, or a SelfModification import
 * reappears inside transports/telegram, a privileged channel is being
 * recreated and this test fails.
 */

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const TELEGRAM_TRANSPORTS_DIR = path.join(
  REPO_ROOT,
  'src/domain/channels/infrastructure/plugins/telegram',
);
const SHARED_SURFACE_DIR = path.join(
  REPO_ROOT,
  'src/domain/surface/presentation/shared-surface',
);

const FORBIDDEN_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: '/selfmod command binding', pattern: /command:\s*['"`]\/selfmod['"`]/ },
  {
    label: 'bespoke selfmod controller/execution import',
    pattern: /TelegramSelfModification(Controller|ExecutionService)/,
  },
  {
    label: 'direct selfmod core import inside the transport',
    pattern: /import\s+(type\s+)?\{[^}]*SelfModificationCommandService[^}]*\}\s+from/,
  },
];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return walk(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe('P8/S1 - telegram selfmod bespoke is abolished (no channel privilege)', () => {
  it('keeps every telegram transport file free of selfmod business logic', () => {
    const violations: string[] = [];
    for (const file of walk(TELEGRAM_TRANSPORTS_DIR)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const { label, pattern } of FORBIDDEN_PATTERNS) {
        if (pattern.test(source)) {
          violations.push(
            `${path.relative(REPO_ROOT, file)}: ${label}`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('routes /selfmod through the central shared-surface command pack', () => {
    const dispatchSource = fs.readFileSync(
      path.join(SHARED_SURFACE_DIR, 'SharedSurfaceCommandDispatch.ts'),
      'utf8',
    );
    expect(dispatchSource).toContain('workflowGovernanceCommandPack');

    const packSource = fs.readFileSync(
      path.join(
        SHARED_SURFACE_DIR,
        'SharedSurfaceWorkflowGovernanceCommandPack.ts',
      ),
      'utf8',
    );
    expect(packSource).toMatch(/case '\/selfmod':/);
    expect(packSource).toContain('handleSelfModificationPlane');
  });
});
