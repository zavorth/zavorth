import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import {
DISTRIBUTION_POLICY_FORBIDDEN_CLAIMS,
  DISTRIBUTION_POLICY_REQUIRED_COPY,
  DISTRIBUTION_POLICY_REQUIRED_EDITIONS,
  DISTRIBUTION_POLICY_REQUIRED_LINKS,
  DISTRIBUTION_POLICY_REQUIRED_POLICIES,
  DISTRIBUTION_POLICY_SCREENSHOTS,
  type DistributionPolicyCheck,
  type DistributionPolicyCheckStatus,
  type DistributionPolicyContractSnapshot,
} from '../../../../contracts/release/DistributionPolicyContract.js';

type PackageLike = {
  scripts?: Record<string, string>;
};

export type DistributionPolicyContractServiceOptions = {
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

const WEBSITE_DISTRIBUTION_SCRIPTS = ['distribution-policy', 'qa:distribution-policy'] as const;
const CORE_DISTRIBUTION_SCRIPTS = ['distribution-policy', 'qa:distribution-policy', 'qa:distribution-policy'] as const;

export class DistributionPolicyContractService {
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

  constructor(options: DistributionPolicyContractServiceOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.websiteRoot = options.websiteRoot || resolveDefaultWebsiteRoot(this.projectRoot);
    this.requireExport = Boolean(options.requireExport);
    this.requireScreenshots = Boolean(options.requireScreenshots);
    this.screenshotDir = options.screenshotDir || path.join(this.websiteRoot, '.qa', 'distribution-policy');
    this.files = options.files || {};
    this.existsSync = options.existsSync || fs.existsSync;
    this.readFileSync = options.readFileSync || fs.readFileSync;
    this.statSync = options.statSync || fs.statSync;
    this.now = options.now || (() => new Date());
  }

  public buildSnapshot(): DistributionPolicyContractSnapshot {
    const checks = [
      this.checkWebsiteRoot(),
      ...this.checkWebsiteScripts(),
      ...this.checkCoreScripts(),
      this.checkRequiredFiles(),
      this.checkPolicyContract(),
      this.checkPublicLinks(),
      this.checkForbiddenClaims(),
      this.checkExportedRoute(),
      this.checkScreenshots(),
    ];
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn').length;
    const passed = checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'distribution-policy',
      surface: 'distribution-policy',
      generatedAt: this.now().toISOString(),
      status: failed > 0 ? 'blocked' : warnings > 0 ? 'attention' : 'ready',
      websiteRoot: this.websiteRoot,
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
      },
      route: '/editions',
      fixturePath: 'data/distribution-policy.ts',
      requiredEditions: [...DISTRIBUTION_POLICY_REQUIRED_EDITIONS],
      requiredPolicies: [...DISTRIBUTION_POLICY_REQUIRED_POLICIES],
      screenshots: DISTRIBUTION_POLICY_SCREENSHOTS,
      checks,
      nextRecommendedGate: {
        gate: 'public-release-bundle',
        title: 'Release Bundle And Installer Distribution',
        reason:
          'With editions and public policy defined, the next step is packaging verifiable bundle and installer artifacts.',
      },
    };
  }

  public renderReport(snapshot: DistributionPolicyContractSnapshot = this.buildSnapshot()): string {
    const lines: string[] = [];
    lines.push('[distribution-policy] Readiness item 0 - Editions, Plans And Distribution Policy');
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
    lines.push(`Recommended next step: ${snapshot.nextRecommendedGate.gate} - ${snapshot.nextRecommendedGate.title}`);
    lines.push(snapshot.nextRecommendedGate.reason);
    return lines.join('\n');
  }

  private checkWebsiteRoot(): DistributionPolicyCheck {
    const exists = this.existsSync(this.websiteRoot);
    return this.check(
      'distribution-policy:website-root',
      'public base zavorth-website',
      exists ? 'pass' : 'fail',
      exists ? 'zavorth-website repository found to render /editions.'
        : 'zavorth-website repository was not found. Configure ZAVORTH_WEBSITE_REPO_ROOT.',
      this.websiteRoot,
    );
  }

  private checkWebsiteScripts(): DistributionPolicyCheck[] {
    const scripts = this.readWebsiteJson('package.json')?.scripts || {};
    return WEBSITE_DISTRIBUTION_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `distribution-policy:website-script:${scriptName}`,
        `website script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `site exposes "${scriptName}" to validate public policy.`
          : `site must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkCoreScripts(): DistributionPolicyCheck[] {
    const scripts = this.readCoreJson('package.json')?.scripts || {};
    return CORE_DISTRIBUTION_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `distribution-policy:core-script:${scriptName}`,
        `canonical script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `main repository exposes "${scriptName}" for Readiness item 0.`
          : `main repo must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkRequiredFiles(): DistributionPolicyCheck {
    const required = ['app/editions/page.tsx', 'data/distribution-policy.ts', 'scripts/distribution-policy-check.mjs'];
    const missing = required.filter((filePath) => !this.existsSync(path.join(this.websiteRoot, filePath)));
    return this.check(
      'distribution-policy:required-files',
      'distribution route and fixture',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'route /editions, fixture, and local gate exist.'
        : 'route /editions, fixture, or local gate are missing.',
      undefined,
      missing,
    );
  }

  private checkPolicyContract(): DistributionPolicyCheck {
    const source = [
      this.readWebsiteText('app/editions/page.tsx') || '',
      this.readWebsiteText('data/distribution-policy.ts') || '',
    ].join('\n');
    const required = [
      ...DISTRIBUTION_POLICY_REQUIRED_EDITIONS,
      ...DISTRIBUTION_POLICY_REQUIRED_POLICIES,
      ...DISTRIBUTION_POLICY_REQUIRED_COPY,
    ];
    const missing = required.filter((phrase) => !source.includes(phrase));
    return this.check(
      'distribution-policy:policy-contract',
      'public /editions route',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/editions covers editions, limits, privacy, updates, plugins, licensing, and channels.'
        : '/editions lost required copy or public block.',
      'app/editions/page.tsx',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkPublicLinks(): DistributionPolicyCheck {
    const source = [
      'components/Navbar.tsx',
      'components/CTASection.tsx',
      'components/Footer.tsx',
      'app/docs/page.tsx',
      'app/examples/page.tsx',
      'app/changelog/page.tsx',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const missing = DISTRIBUTION_POLICY_REQUIRED_LINKS.filter((href) => !source.includes(href));
    return this.check(
      'distribution-policy:public-links',
      'editions and policy links',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'public site connects editions, policy docs, and examples.'
        : 'public edit/policy links are absent.',
      undefined,
      missing.map((href) => `missing: ${href}`),
    );
  }

  private checkForbiddenClaims(): DistributionPolicyCheck {
    const source = [
      'app/editions/page.tsx',
      'data/distribution-policy.ts',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const forbiddenMatches = DISTRIBUTION_POLICY_FORBIDDEN_CLAIMS.filter((claim) => source.toLowerCase().includes(String(claim).toLowerCase()));
    const tokenMatches = source.match(/(^|[^A-Za-z])sk-[A-Za-z0-9_-]{12,}/g) || [];
    const pathMatches = source.match(/[A-Z]:\\[^'")\s]+/g) || [];
    const evidence = [...forbiddenMatches, ...tokenMatches, ...pathMatches];
    return this.check(
      'distribution-policy:forbidden-claims',
      'forbidden claims and leaks',
      evidence.length === 0 ? 'pass' : 'fail',
      evidence.length === 0
        ? 'policy does not expose personal paths, tokens, or forbidden claims.'
        : 'policy contains personal path, token, or forbidden claim.',
      undefined,
      evidence,
    );
  }

  private checkExportedRoute(): DistributionPolicyCheck {
    const outRoot = path.join(this.websiteRoot, 'out');
    if (!this.existsSync(outRoot)) {
      return this.check(
        'distribution-policy:exported-route',
        'exported /editions route',
        this.requireExport ? 'fail' : 'pass',
        this.requireExport ? 'out/ must exist after website:build.'
          : 'static export not required in this snapshot; qa:distribution-policy validates /editions after build.',
        'out',
      );
    }
    const filePath = this.resolveEditionsOutput();
    if (!filePath) {
      return this.check(
        'distribution-policy:exported-route',
        'exported /editions route',
        'fail',
        'static build did not export /editions.',
        'out',
        ['/editions'],
      );
    }
    const html = this.safeReadAbsolute(filePath);
    const missing = ['Editions, plans and distribution policy', 'Pro Preview', 'Team Preview'].filter((phrase) => !html.includes(phrase));
    return this.check(
      'distribution-policy:exported-route',
      'exported /editions route',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/editions exists in the static export with essential content.'
        : '/editions export lost essential content.',
      'out',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkScreenshots(): DistributionPolicyCheck {
    if (!this.requireScreenshots) {
      return this.check(
        'distribution-policy:screenshots',
        'editions screenshots',
        'pass',
        'screenshots not required in this snapshot; qa:distribution-policy captures desktop and mobile.',
        this.screenshotDir,
      );
    }

    const missing = DISTRIBUTION_POLICY_SCREENSHOTS.flatMap((screenshot) => {
      const target = path.join(this.screenshotDir, screenshot.fileName);
      if (!this.existsSync(target)) {
        return [`missing: ${screenshot.fileName}`];
      }
      const size = this.statSync(target).size;
      return size > 10_000 ? [] : [`too small: ${screenshot.fileName} (${size} bytes)`];
    });
    return this.check(
      'distribution-policy:screenshots',
      'editions screenshots',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'desktop and mobile editions screenshots were generated.'
        : 'desktop/mobile editions screenshots are missing or invalid.',
      this.screenshotDir,
      missing,
    );
  }

  private resolveEditionsOutput(): string | null {
    const outRoot = path.join(this.websiteRoot, 'out');
    const candidates = [
      path.join(outRoot, 'editions.html'),
      path.join(outRoot, 'editions', 'index.html'),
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
    } catch (error: unknown) {logger.warn('[Distribution  Contract] JSON parse failed', error); return null; }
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
    } catch (error: unknown) {logger.warn('[Distribution  Contract] filesystem operation failed', error); return ''; }
  }

  private check(
    id: string,
    title: string,
    status: DistributionPolicyCheckStatus,
    reason: string,
    filePath?: string,
    evidence: string[] = [],
  ): DistributionPolicyCheck {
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
