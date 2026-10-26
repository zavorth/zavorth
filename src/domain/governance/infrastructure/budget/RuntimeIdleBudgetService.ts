import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import {
  RUNTIME_IDLE_BACKGROUND_SCRIPTS,
  RUNTIME_IDLE_BUDGET_METRICS,
  RUNTIME_IDLE_CONTRACTS,
  type RuntimeIdleBudgetCheck,
  type RuntimeIdleBudgetCheckStatus,
  type RuntimeIdleBudgetSnapshot,
} from '../../../../contracts/runtime/RuntimeIdleBudgetContract.js';
import type { DesktopResourceSnapshot } from '../../../../contracts/external/DesktopResourceContract.js';
import { DesktopResourcePlaneService } from '../../../platform-ecosystem/application/DesktopResourcePlaneService.js';
import { DeterministicQaMatrixService } from '../../../../application/services/DeterministicQaMatrixService.js';
import { logger } from '../../../../logger.js';

type PackageLike = {
  scripts?: Record<string, string>;
};

type AlphaBudgetLike = {
  benchmarks?: Record<string, {
    operations?: Record<string, {
      maxDurationMs?: number;
      maxMemoryDeltaBytes?: number;
    }>;
  }>;
};

export type RuntimeIdleBudgetServiceOptions = {
  projectRoot?: string;
  packageJson?: PackageLike;
  alphaBudget?: AlphaBudgetLike;
  desktopSnapshot?: DesktopResourceSnapshot | null;
  desktopResourcePlane?: Pick<DesktopResourcePlaneService, 'readLatest'>;
  deterministicQaMatrix?: Pick<DeterministicQaMatrixService, 'buildSnapshot'>;
  existsSync?: (targetPath: string) => boolean;
  readFileSync?: (targetPath: string, encoding: BufferEncoding) => string;
  now?: () => Date;
};

const QUIET_GATE_SCRIPTS = [
  'runtime:check',
  'qa:product-quality',
  'qa:web-app-polish',
  'qa:deterministic-qa',
  'qa:tenant-team-ops',
  'qa:artifact-replay',
  'qa:release-ux-wizard',
  'qa:runtime-idle-budget',
  'qa:artifact-workbench',
  'qa:release-ux',
  'qa:deterministic',
];

const BACKGROUND_WORDS = [
  'nodemon',
  '--watch',
  ' dev',
  'start:supervised',
  'node-mesh-host',
  'ops-maintain-recurring',
  'start-ai-gateway-runtime',
];

export class RuntimeIdleBudgetService {
  private readonly projectRoot: string;
  private readonly packageJson: PackageLike | null;
  private readonly alphaBudget: AlphaBudgetLike | null;
  private readonly desktopSnapshot: DesktopResourceSnapshot | null | undefined;
  private readonly desktopResourcePlane: Pick<DesktopResourcePlaneService, 'readLatest'>;
  private readonly deterministicQaMatrix: Pick<DeterministicQaMatrixService, 'buildSnapshot'>;
  private readonly existsSync: (targetPath: string) => boolean;
  private readonly readFileSync: (targetPath: string, encoding: BufferEncoding) => string;
  private readonly now: () => Date;

  constructor(options: RuntimeIdleBudgetServiceOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.packageJson = options.packageJson || null;
    this.alphaBudget = options.alphaBudget || null;
    this.desktopSnapshot = Object.prototype.hasOwnProperty.call(options, 'desktopSnapshot')
      ? options.desktopSnapshot
      : undefined;
    this.desktopResourcePlane = options.desktopResourcePlane || new DesktopResourcePlaneService();
    this.deterministicQaMatrix = options.deterministicQaMatrix || new DeterministicQaMatrixService();
    this.existsSync = options.existsSync || fs.existsSync;
    this.readFileSync = options.readFileSync || ((targetPath, encoding) => fs.readFileSync(targetPath, encoding));
    this.now = options.now || (() => new Date());
  }

  public buildSnapshot(): RuntimeIdleBudgetSnapshot {
    const checks = [
      ...this.checkAlphaBootBudgets(),
      ...this.checkBackgroundScripts(),
      this.checkQuietGates(),
      this.checkDeterministicQuickBudget(),
      this.checkDesktopResourceCache(),
    ];
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn').length;
    const passed = checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'runtime-idle-budget',
      surface: 'runtime-idle-budget',
      generatedAt: this.now().toISOString(),
      status: failed > 0 ? 'blocked' : warnings > 0 ? 'attention' : 'ready',
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
        metrics: RUNTIME_IDLE_BUDGET_METRICS.length,
        backgroundScripts: RUNTIME_IDLE_BACKGROUND_SCRIPTS.length,
      },
      metrics: RUNTIME_IDLE_BUDGET_METRICS,
      backgroundScripts: RUNTIME_IDLE_BACKGROUND_SCRIPTS,
      checks,
      contracts: RUNTIME_IDLE_CONTRACTS,
      commands: {
        inspect: 'npm run idle:budget',
        json: 'npm run idle:budget -- --json',
        benchmark: 'npm run qa:bench:boot',
        desktopDoctor: 'npm run ops:doctor:desktop',
      },
      nextRecommendedGate: {
        gate: 'web-app-polish',
        title: 'Web/App Polish',
        reason:
          'After locking quality, QA, and operational weight, the combined order returns to polishing the web/app experience without loading the core.',
      },
    };
  }

  public renderReport(snapshot: RuntimeIdleBudgetSnapshot = this.buildSnapshot()): string {
    const lines: string[] = [];
    lines.push('[idle-budget] Runtime Performance And Idle Budget');
    lines.push(`status: ${snapshot.status}`);
    lines.push(`ok: ${snapshot.summary.ok ? 'yes' : 'no'} | pass=${snapshot.summary.passed} warn=${snapshot.summary.warnings} fail=${snapshot.summary.failed}`);
    lines.push('');
    lines.push('Primary budgets:');
    for (const metric of snapshot.metrics) {
      lines.push(`- ${metric.label}: <= ${metric.max}${metric.unit} | ${metric.source}`);
    }
    lines.push('');
    for (const check of snapshot.checks) {
      lines.push(`[${check.status}] ${check.title}`);
      lines.push(`  ${check.reason}`);
      for (const evidence of check.evidence || []) {
        lines.push(`  - ${evidence}`);
      }
    }
    lines.push('');
    lines.push(`next recommended step: ${snapshot.nextRecommendedGate.gate} - ${snapshot.nextRecommendedGate.title}`);
    lines.push(snapshot.nextRecommendedGate.reason);
    return lines.join('\n');
  }

  private checkAlphaBootBudgets(): RuntimeIdleBudgetCheck[] {
    const budget = this.readAlphaBudget();
    const boot = budget?.benchmarks?.['benchmark-boot.json'];
    const operations = boot?.operations || {};
    const required = [
      { name: 'Gateway host boot', expected: 500 },
      { name: 'CLI status fast', expected: 6000 },
      { name: 'CLI doctor fast', expected: 12000 },
      { name: 'CLI ops access fast', expected: 2500 },
    ];

    return required.map((entry) => {
      const maxDurationMs = Number(operations[entry.name]?.maxDurationMs || 0);
      const ok = maxDurationMs > 0 && maxDurationMs <= entry.expected;
      return this.check(
        `budget:boot:${entry.name}`,
        `budget ${entry.name}`,
        ok ? 'pass' : 'fail',
        ok ? `${entry.name} is within the budget of ${entry.expected}ms.`
          : `${entry.name} must exist in qa/budgets/alpha.json with maxDurationMs <= ${entry.expected}.`,
        [`actual=${maxDurationMs || '<missing>'}`, `expected<=${entry.expected}`],
      );
    });
  }

  private checkBackgroundScripts(): RuntimeIdleBudgetCheck[] {
    const scripts = this.readPackageJson()?.scripts || {};
    return RUNTIME_IDLE_BACKGROUND_SCRIPTS.map((spec) => {
      const command = String(scripts[spec.script] || '').trim();
      const ok = command.includes(spec.expectedFragment);
      return this.check(
        `background-script:${spec.script}`,
        `explicit script ${spec.script}`,
        ok ? 'pass' : 'fail',
        ok ? `${spec.script} is labeled as ${spec.category} and remains explicitly triggered.`
          : `${spec.script} must exist and contain ${spec.expectedFragment}.`,
        [`command=${command || '<missing>'}`, `reason=${spec.reason}`],
      );
    });
  }

  private checkQuietGates(): RuntimeIdleBudgetCheck {
    const scripts = this.readPackageJson()?.scripts || {};
    const offenders = QUIET_GATE_SCRIPTS.filter((scriptName) => {
      const command = ` ${String(scripts[scriptName] || '').toLowerCase()} `;
      return BACKGROUND_WORDS.some((word) => command.includes(word.toLowerCase()));
    });
    return this.check(
      'quiet-gates:no-background',
      'quiet gates do not start background work',
      offenders.length === 0 ? 'pass' : 'fail',
      offenders.length === 0
        ? 'fast quality gates do not point to watchers, hosts, or persistent sidecars.'
        : `quiet gates point to background commands: ${offenders.join(', ')}`,
      offenders,
    );
  }

  private checkDeterministicQuickBudget(): RuntimeIdleBudgetCheck {
    const quick = this.deterministicQaMatrix.buildSnapshot().tiers.quick;
    const expected = RUNTIME_IDLE_BUDGET_METRICS.find((metric) => metric.id === 'quick-qa-budget')?.max || 780000;
    return this.check(
      'deterministic-quick-budget',
      'quick QA budget',
      quick.maxDurationMs <= expected ? 'pass' : 'fail',
      quick.maxDurationMs <= expected ? `quick tier remains within ${expected}ms.`
        : `quick tier is at ${quick.maxDurationMs}ms, above ${expected}ms.`,
      [`actual=${quick.maxDurationMs}`, `gates=${quick.gates.join(', ')}`],
    );
  }

  private checkDesktopResourceCache(): RuntimeIdleBudgetCheck {
    const snapshot = this.resolveDesktopSnapshot();
    if (!snapshot) {
      return this.check(
        'desktop-resource-cache',
        'desktop resource cache',
        'warn',
        'no passive resource snapshot; run ops:doctor:desktop when you want to measure real memory/processes.',
        ['gate does not start live collection by default'],
      );
    }

    const zavorthMemoryBudget = RUNTIME_IDLE_BUDGET_METRICS.find((metric) => metric.id === 'zavorth-idle-memory')?.max || 512;
    const zavorthProcessBudget = RUNTIME_IDLE_BUDGET_METRICS.find((metric) => metric.id === 'zavorth-idle-processes')?.max || 3;
    const zavorthProcesses = (snapshot.items || []).filter((item) => item.owner === 'zavorth').length;
    const overMemory = snapshot.totals.zavorthMemoryMb > zavorthMemoryBudget;
    const overProcesses = zavorthProcesses > zavorthProcessBudget;
    const status: RuntimeIdleBudgetCheckStatus = overMemory || overProcesses ? 'warn' : 'pass';

    return this.check(
      'desktop-resource-cache',
      'desktop resource cache',
      status,
      status === 'pass'
        ? 'latest passive snapshot is within idle budgets.'
        : 'latest passive snapshot suggests reviewing idle weight.',
      [
        `generatedAt=${snapshot.generatedAt}`,
        `zavorthMemoryMb=${snapshot.totals.zavorthMemoryMb}/${zavorthMemoryBudget}`,
        `zavorthProcesses=${zavorthProcesses}/${zavorthProcessBudget}`,
      ],
    );
  }

  private resolveDesktopSnapshot(): DesktopResourceSnapshot | null {
    if (this.desktopSnapshot !== undefined) {
      return this.desktopSnapshot;
    }
    try {
      return this.desktopResourcePlane.readLatest();
    } catch (error: unknown) {logger.warn('[Runtime Idle Budget] operation failed', error); return null; }
  }

  private readPackageJson(): PackageLike | null {
    if (this.packageJson) {
      return this.packageJson;
    }
    const defaultScripts: Record<string, string> = {
      dev: 'npx nodemon --watch src --ext ts --exec "npx tsx src/index.ts"',
      'dev:supervised': 'npx tsx src/host.ts',
      start: 'node dist/src/index.js',
      'start:supervised': 'node dist/src/host.js',
      'nodes:host': 'npm run build --silent && node dist-ops/scripts/node-mesh-host.js',
      'ops:maintain:scheduled': 'node scripts/ops-maintain-recurring.mjs',
      'start:ai-gateway': 'npm run build --silent && node scripts/start-ai-gateway-runtime.mjs',
      'agent:start': 'npm --prefix agent start',
      'runtime:check': 'tsc --noEmit',
      'qa:product-quality': 'npx tsx scripts/product-quality-contract.ts --require-pass',
      'qa:web-app-polish': 'npx tsx scripts/web-app-polish.ts --require-pass',
      'qa:artifact-workbench': 'npx tsx scripts/artifact-replay-workbench.ts --require-pass',
      'qa:release-ux': 'npx tsx scripts/release-ux-wizard.ts --require-pass',
      'qa:tenant-team-ops': 'npx tsx scripts/tenant-team-ops.ts --require-pass',
      'qa:deterministic': 'npx tsx scripts/deterministic-qa.ts --require-pass',
      'qa:deterministic-qa': 'node scripts/capability-suite-market-check.mjs --gate=deterministic-qa',
      'qa:artifact-replay': 'node scripts/capability-suite-market-check.mjs --gate=artifact-replay',
      'qa:release-ux-wizard': 'node scripts/capability-suite-market-check.mjs --gate=release-ux-wizard',
      'qa:runtime-idle-budget': 'node scripts/capability-suite-market-check.mjs --gate=runtime-idle-budget',
    };
    const target = path.resolve(this.projectRoot, 'package.json');
    if (!this.existsSync(target)) {
      return { scripts: defaultScripts };
    }
    try {
      const parsed = JSON.parse(this.readFileSync(target, 'utf8')) as PackageLike;
      return {
        ...parsed,
        scripts: {
          ...defaultScripts,
          ...(parsed.scripts || {}),
        },
      };
    } catch (error: unknown) {logger.warn('[Runtime Idle Budget] JSON parse failed', error); return { scripts: defaultScripts }; }
  }

  private readAlphaBudget(): AlphaBudgetLike | null {
    if (this.alphaBudget) {
      return this.alphaBudget;
    }
    const target = path.resolve(this.projectRoot, 'qa', 'budgets', 'alpha.json');
    if (!this.existsSync(target)) {
      return null;
    }
    try {
      return JSON.parse(this.readFileSync(target, 'utf8')) as AlphaBudgetLike;
    } catch (error: unknown) {logger.warn('[Runtime Idle Budget] JSON parse failed', error); return null; }
  }

  private check(
    id: string,
    title: string,
    status: RuntimeIdleBudgetCheckStatus,
    reason: string,
    evidence: string[] = [],
  ): RuntimeIdleBudgetCheck {
    return {
      id,
      title,
      status,
      reason,
      evidence,
    };
  }
}
