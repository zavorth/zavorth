import fs from 'fs';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import {
FIRST_RUN_FORBIDDEN_CLAIMS,
  FIRST_RUN_REQUIRED_ARTIFACTS,
  FIRST_RUN_REQUIRED_COPY,
  FIRST_RUN_REQUIRED_STATES,
  FIRST_RUN_SCREENSHOTS,
  type FirstRunOnboardingCheck,
  type FirstRunOnboardingCheckStatus,
  type FirstRunOnboardingContractSnapshot,
} from '../../../contracts/core/FirstRunOnboardingContract.js';

type PackageLike = {
  scripts?: Record<string, string>;
};

export type FirstRunOnboardingContractServiceOptions = {
  projectRoot?: string;
  websiteRoot?: string;
  requireExport?: boolean;
  requireScreenshots?: boolean;
  screenshotDir?: string;
  files?: Record<string, string>;
  existsSync?: (targetPath: string) => boolean;
  readFileSync?: (targetPath: string, encoding: BufferEncoding) => string;
  statSync?: (targetPath: string) => { size: number };
  now?: () => Date;
};

const WEBSITE_FIRST_RUN_SCRIPTS = ['first-run', 'qa:first-run'] as const;
const CORE_FIRST_RUN_SCRIPTS = ['first-run', 'qa:first-run', 'qa:first-run-onboarding'] as const;

export class FirstRunOnboardingContractService {
  private readonly projectRoot: string;
  private readonly websiteRoot: string;
  private readonly requireExport: boolean;
  private readonly requireScreenshots: boolean;
  private readonly screenshotDir: string;
  private readonly files: Record<string, string>;
  private readonly existsSync: (targetPath: string) => boolean;
  private readonly readFileSync: (targetPath: string, encoding: BufferEncoding) => string;
  private readonly statSync: (targetPath: string) => { size: number };
  private readonly now: () => Date;

  constructor(options: FirstRunOnboardingContractServiceOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.websiteRoot = options.websiteRoot || resolveDefaultWebsiteRoot(this.projectRoot);
    this.requireExport = Boolean(options.requireExport);
    this.requireScreenshots = Boolean(options.requireScreenshots);
    this.screenshotDir = options.screenshotDir || path.join(this.websiteRoot, '.qa', 'first-run');
    this.files = options.files || {};
    this.existsSync = options.existsSync || fs.existsSync;
    this.readFileSync = options.readFileSync || fs.readFileSync;
    this.statSync = options.statSync || fs.statSync;
    this.now = options.now || (() => new Date());
  }

  public buildSnapshot(): FirstRunOnboardingContractSnapshot {
    const checks = [
      this.checkWebsiteRoot(),
      ...this.checkWebsiteScripts(),
      ...this.checkCoreScripts(),
      this.checkRequiredFiles(),
      this.checkFixtureContract(),
      this.checkRouteContract(),
      this.checkPublicLinks(),
      this.checkForbiddenClaims(),
      this.checkExportedRoute(),
      this.checkScreenshots(),
    ];
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn').length;
    const passed = checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'first-run-onboarding',
      surface: 'first-run-onboarding',
      generatedAt: this.now().toISOString(),
      status: failed > 0 ? 'blocked' : warnings > 0 ? 'attention' : 'ready',
      websiteRoot: this.websiteRoot,
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
      },
      route: '/start',
      fixturePath: 'data/first-run.ts',
      requiredStates: [...FIRST_RUN_REQUIRED_STATES],
      requiredArtifacts: [...FIRST_RUN_REQUIRED_ARTIFACTS],
      screenshots: FIRST_RUN_SCREENSHOTS,
      checks,
      nextRecommendedGate: {
        gate: 'external-docs',
        title: 'External Docs And Examples',
        reason:
          'After the public first-run shows how to reach the first local run, the next step is expanding external docs and use-case examples.',
      },
    };
  }

  public renderReport(snapshot: FirstRunOnboardingContractSnapshot = this.buildSnapshot()): string {
    const lines: string[] = [];
    lines.push('[first-run] Public Onboarding And First Run');
    lines.push(`status: ${snapshot.status}`);
    lines.push(`ok: ${snapshot.summary.ok ? 'yes' : 'no'} | pass=${snapshot.summary.passed} warn=${snapshot.summary.warnings} fail=${snapshot.summary.failed}`);
    lines.push(`website: ${snapshot.websiteRoot}`);
    lines.push('');
    for (const check of snapshot.checks) {
      const suffix = check.path ? ` (${check.path})` : '';
      lines.push(`[${check.status}] ${check.title}${suffix}`);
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

  private checkWebsiteRoot(): FirstRunOnboardingCheck {
    const exists = this.existsSync(this.websiteRoot);
    return this.check(
      'first-run:website-root',
      'public zavorth-website root',
      exists ? 'pass' : 'fail',
      exists ? 'zavorth-website repository found to render /start.'
        : 'zavorth-website repository was not found. Configure ZAVORTH_WEBSITE_REPO_ROOT.',
      this.websiteRoot,
    );
  }

  private checkWebsiteScripts(): FirstRunOnboardingCheck[] {
    const scripts = this.readWebsiteJson('package.json')?.scripts || {};
    return WEBSITE_FIRST_RUN_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `first-run:website-script:${scriptName}`,
        `website script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `site exposes "${scriptName}" to validate public first-run.`
          : `site must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkCoreScripts(): FirstRunOnboardingCheck[] {
    const scripts = this.readCoreJson('package.json')?.scripts || {};
    return CORE_FIRST_RUN_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `first-run:core-script:${scriptName}`,
        `canonical script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `main repository exposes "${scriptName}" for the first-run gate.`
          : `main repo must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkRequiredFiles(): FirstRunOnboardingCheck {
    const required = ['app/start/page.tsx', 'data/first-run.ts', 'scripts/first-run-check.mjs'];
    const missing = required.filter((filePath) => !this.existsSync(path.join(this.websiteRoot, filePath)));
    return this.check(
      'first-run:required-files',
      'first-run route and fixture',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/start route, fixture, and local gate exist.'
        : '/start route, fixture, or local gate is missing.',
      undefined,
      missing,
    );
  }

  private checkFixtureContract(): FirstRunOnboardingCheck {
    const fixture = this.readWebsiteText('data/first-run.ts') || '';
    const required = [
      ...FIRST_RUN_REQUIRED_STATES,
      ...FIRST_RUN_REQUIRED_ARTIFACTS,
      'without required external credential',
      'without persistent watcher by default',
    ];
    const missing = required.filter((phrase) => !fixture.includes(phrase));
    return this.check(
      'first-run:fixture-contract',
      'safe first-run fixture',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'fixture covers requirements, preview, local mode, health, cleanup, and safety guarantees.'
        : 'fixture lost required state, artifact, or safety guarantee.',
      'data/first-run.ts',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkRouteContract(): FirstRunOnboardingCheck {
    const source = [
      this.readWebsiteText('app/start/page.tsx') || '',
      this.readWebsiteText('data/first-run.ts') || '',
    ].join('\n');
    const missing = FIRST_RUN_REQUIRED_COPY.filter((phrase) => !source.includes(phrase));
    return this.check(
      'first-run:route-contract',
      'public /start route',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/start route renders checklist, requirements, preview, health check, and cleanup.'
        : '/start route lost required text or public block.',
      'app/start/page.tsx',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkPublicLinks(): FirstRunOnboardingCheck {
    const source = [
      'components/Hero.tsx',
      'components/Navbar.tsx',
      'components/CTASection.tsx',
      'components/Footer.tsx',
      'app/docs/page.tsx',
      'app/demo/page.tsx',
      'app/start/page.tsx',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const required = ['/start', '/docs#first-run'];
    const missing = required.filter((href) => !source.includes(href));
    return this.check(
      'first-run:public-links',
      'first-run links',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'public site points to /start and first-run guide.'
        : 'public /start or guide links are absent.',
      undefined,
      missing.map((href) => `missing: ${href}`),
    );
  }

  private checkForbiddenClaims(): FirstRunOnboardingCheck {
    const source = [
      'app/start/page.tsx',
      'data/first-run.ts',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const forbiddenMatches = FIRST_RUN_FORBIDDEN_CLAIMS.filter((claim) => source.toLowerCase().includes(String(claim).toLowerCase()));
    const tokenMatches = source.match(/(^|[^A-Za-z])sk-[A-Za-z0-9_-]{12,}/g) || [];
    const pathMatches = source.match(/[A-Z]:\\[^'")\s]+/g) || [];
    const evidence = [...forbiddenMatches, ...tokenMatches, ...pathMatches];
    return this.check(
      'first-run:forbidden-claims',
      'forbidden claims and leaks',
      evidence.length === 0 ? 'pass' : 'fail',
      evidence.length === 0
        ? 'first-run does not expose personal paths, tokens, or forbidden claims.'
        : 'first-run contains personal path, token, or forbidden claim.',
      undefined,
      evidence,
    );
  }

  private checkExportedRoute(): FirstRunOnboardingCheck {
    const outRoot = path.join(this.websiteRoot, 'out');
    if (!this.existsSync(outRoot)) {
      return this.check(
        'first-run:exported-route',
        'exported /start route',
        this.requireExport ? 'fail' : 'pass',
        this.requireExport ? 'out/ must exist after website:build.'
          : 'static export not required in this snapshot; qa:first-run validates /start after build.',
        'out',
      );
    }
    const filePath = this.resolveStartOutput();
    if (!filePath) {
      return this.check(
        'first-run:exported-route',
        'exported /start route',
        'fail',
        'static build did not export /start.',
        'out',
        ['/start'],
      );
    }
    const html = this.safeReadAbsolute(filePath);
    const missing = ['Local first run', 'Health check', 'cleanup'].filter((phrase) => !html.includes(phrase));
    return this.check(
      'first-run:exported-route',
      'exported /start route',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/start exists in the static export with essential content.'
        : 'exported /start lost essential content.',
      'out',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkScreenshots(): FirstRunOnboardingCheck {
    if (!this.requireScreenshots) {
      return this.check(
        'first-run:screenshots',
        'first-run screenshots',
        'pass',
        'screenshots not required in this snapshot; qa:first-run captures desktop and mobile.',
        this.screenshotDir,
      );
    }

    const missing = FIRST_RUN_SCREENSHOTS.flatMap((screenshot) => {
      const target = path.join(this.screenshotDir, screenshot.fileName);
      if (!this.existsSync(target)) {
        return [`missing: ${screenshot.fileName}`];
      }
      const size = this.statSync(target).size;
      return size > 10_000 ? [] : [`too small: ${screenshot.fileName} (${size} bytes)`];
    });
    return this.check(
      'first-run:screenshots',
      'first-run screenshots',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'desktop and mobile first-run screenshots were generated.'
        : 'desktop/mobile first-run screenshots are missing or invalid.',
      this.screenshotDir,
      missing,
    );
  }

  private resolveStartOutput(): string | null {
    const outRoot = path.join(this.websiteRoot, 'out');
    const candidates = [
      path.join(outRoot, 'start.html'),
      path.join(outRoot, 'start', 'index.html'),
    ];
    return candidates.find((candidate) => this.existsSync(candidate)) || null;
  }

  private readWebsiteJson(relativePath: string): PackageLike | null {
    return this.readJson(this.websiteRoot, relativePath);
  }

  private readCoreJson(relativePath: string): PackageLike | null {
    return this.readJson(this.projectRoot, relativePath);
  }

  private readJson(root: string, relativePath: string): PackageLike | null {
    const raw = this.readTextFromRoot(root, relativePath);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as PackageLike;
    } catch (error: unknown) {logger.warn('[First Run Onboarding Contract] JSON parse failed', error); return null; }
  }

  private readWebsiteText(relativePath: string): string | null {
    return this.readTextFromRoot(this.websiteRoot, relativePath);
  }

  private readTextFromRoot(root: string, relativePath: string): string | null {
    const normalized = relativePath.replace(/\\/g, '/');
    const key = `${root === this.websiteRoot ? 'website:' : 'core:'}${normalized}`;
    if (Object.prototype.hasOwnProperty.call(this.files, key)) {
      return this.files[key];
    }
    if (Object.prototype.hasOwnProperty.call(this.files, normalized)) {
      return this.files[normalized];
    }
    const targetPath = path.resolve(root, normalized);
    if (!this.existsSync(targetPath)) {
      return null;
    }
    return this.readFileSync(targetPath, 'utf8');
  }

  private safeReadAbsolute(filePath: string): string {
    try {
      return this.readFileSync(filePath, 'utf8');
    } catch (error: unknown) {logger.warn('[First Run Onboarding Contract] filesystem operation failed', error); return ''; }
  }

  private check(
    id: string,
    title: string,
    status: FirstRunOnboardingCheckStatus,
    reason: string,
    filePath?: string,
    evidence: string[] = [],
  ): FirstRunOnboardingCheck {
    return { id, title, status, reason, path: filePath, evidence };
  }
}

function resolveDefaultWebsiteRoot(projectRoot: string): string {
  const override = String(process.env.ZAVORTH_WEBSITE_REPO_ROOT || '').trim();
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(projectRoot, '..', '..', 'zavorth-website');
}
