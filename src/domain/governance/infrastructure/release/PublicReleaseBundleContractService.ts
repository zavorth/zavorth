import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import {
PUBLIC_RELEASE_BUNDLE_FORBIDDEN_CLAIMS,
  PUBLIC_RELEASE_BUNDLE_REQUIRED_COMMANDS,
  PUBLIC_RELEASE_BUNDLE_REQUIRED_COPY,
  PUBLIC_RELEASE_BUNDLE_REQUIRED_LINKS,
  PUBLIC_RELEASE_BUNDLE_SCREENSHOTS,
  type PublicReleaseBundleCheck,
  type PublicReleaseBundleCheckStatus,
  type PublicReleaseBundleContractSnapshot,
} from '../../../../contracts/release/PublicReleaseBundleContract.js';

type PackageLike = {
  scripts?: Record<string, string>;
};

export type PublicReleaseBundleContractServiceOptions = {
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

const WEBSITE_RELEASE_BUNDLE_SCRIPTS = ['release-bundle', 'qa:release-bundle'] as const;
const CORE_RELEASE_BUNDLE_SCRIPTS = ['release-bundle', 'qa:release-bundle', 'qa:public-release-bundle'] as const;

export class PublicReleaseBundleContractService {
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

  constructor(options: PublicReleaseBundleContractServiceOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.websiteRoot = options.websiteRoot || resolveDefaultWebsiteRoot(this.projectRoot);
    this.requireExport = Boolean(options.requireExport);
    this.requireScreenshots = Boolean(options.requireScreenshots);
    this.screenshotDir = options.screenshotDir || path.join(this.websiteRoot, '.qa', 'release-bundle');
    this.files = options.files || {};
    this.existsSync = options.existsSync || fs.existsSync;
    this.readFileSync = options.readFileSync || fs.readFileSync;
    this.statSync = options.statSync || fs.statSync;
    this.now = options.now || (() => new Date());
  }

  public buildSnapshot(): PublicReleaseBundleContractSnapshot {
    const checks = [
      this.checkWebsiteRoot(),
      ...this.checkWebsiteScripts(),
      ...this.checkCoreScripts(),
      this.checkRequiredFiles(),
      this.checkReleaseContract(),
      this.checkPublicCommandContract(),
      this.checkPublicLinks(),
      this.checkForbiddenClaims(),
      this.checkExportedRoute(),
      this.checkScreenshots(),
    ];
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn').length;
    const passed = checks.filter((check) => check.status === 'pass').length;

    return {
      gate: 'public-release-bundle',
      surface: 'release-bundle',
      generatedAt: this.now().toISOString(),
      status: failed > 0 ? 'blocked' : warnings > 0 ? 'attention' : 'ready',
      websiteRoot: this.websiteRoot,
      summary: {
        ok: failed === 0,
        passed,
        warnings,
        failed,
      },
      route: '/release',
      fixturePath: 'data/release-bundle.ts',
      requiredCommands: [...PUBLIC_RELEASE_BUNDLE_REQUIRED_COMMANDS],
      screenshots: PUBLIC_RELEASE_BUNDLE_SCREENSHOTS,
      checks,
      nextRecommendedGate: {
        gate: 'feedback-telemetry',
        title: 'Feedback, Telemetry Opt-In And Product Loop',
        reason:
          'With a verifiable bundle and installer, the next step is opening feedback and opt-in telemetry without breaking local sovereignty.',
      },
    };
  }

  public renderReport(snapshot: PublicReleaseBundleContractSnapshot = this.buildSnapshot()): string {
    const lines: string[] = [];
    lines.push('[release-bundle] Readiness gate - Release Bundle And Installer Distribution');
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

  private checkWebsiteRoot(): PublicReleaseBundleCheck {
    const exists = this.existsSync(this.websiteRoot);
    return this.check(
      'release-bundle:website-root',
      'public zavorth-website base',
      exists ? 'pass' : 'fail',
      exists ? 'zavorth-website repository found to render /release.'
        : 'zavorth-website repository was not found. Configure ZAVORTH_WEBSITE_REPO_ROOT.',
      this.websiteRoot,
    );
  }

  private checkWebsiteScripts(): PublicReleaseBundleCheck[] {
    const scripts = this.readWebsiteJson('package.json')?.scripts || {};
    return WEBSITE_RELEASE_BUNDLE_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `release-bundle:website-script:${scriptName}`,
        `site script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `site exposes "${scriptName}" to validate public bundle.`
          : `site must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkCoreScripts(): PublicReleaseBundleCheck[] {
    const scripts = this.readCoreJson('package.json')?.scripts || {};
    return CORE_RELEASE_BUNDLE_SCRIPTS.map((scriptName) => {
      const command = String(scripts[scriptName] || '').trim();
      return this.check(
        `release-bundle:core-script:${scriptName}`,
        `canonical script ${scriptName}`,
        command ? 'pass' : 'fail',
        command ? `main repository exposes "${scriptName}" for the readiness gate.`
          : `main repo must expose "${scriptName}" in package.json.`,
        'package.json',
        [`script=${command || '<missing>'}`],
      );
    });
  }

  private checkRequiredFiles(): PublicReleaseBundleCheck {
    const required = ['app/release/page.tsx', 'data/release-bundle.ts', 'scripts/release-bundle-check.mjs'];
    const missing = required.filter((filePath) => !this.existsSync(path.join(this.websiteRoot, filePath)));
    return this.check(
      'release-bundle:required-files',
      'release bundle route and fixture',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/release route, fixture, and local gate exist.'
        : '/release route, fixture, or local gate is missing.',
      undefined,
      missing,
    );
  }

  private checkReleaseContract(): PublicReleaseBundleCheck {
    const source = [
      this.readWebsiteText('app/release/page.tsx') || '',
      this.readWebsiteText('data/release-bundle.ts') || '',
    ].join('\n');
    const missing = PUBLIC_RELEASE_BUNDLE_REQUIRED_COPY.filter((phrase) => !source.includes(phrase));
    return this.check(
      'release-bundle:route-contract',
      'public /release route',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? '/release covers bundle, digest, installer preview, smoke, rollback, and changelog.'
        : '/release lost required copy or public block.',
      'app/release/page.tsx',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkPublicCommandContract(): PublicReleaseBundleCheck {
    const scripts = this.readCoreJson('package.json')?.scripts || {};
    const docs = [
      this.readWebsiteText('app/release/page.tsx') || '',
      this.readWebsiteText('data/release-bundle.ts') || '',
      this.readWebsiteText('app/docs/page.tsx') || '',
    ].join('\n');
    const missingScripts = PUBLIC_RELEASE_BUNDLE_REQUIRED_COMMANDS.filter((scriptName) => !String(scripts[scriptName] || '').trim());
    const missingDocs = PUBLIC_RELEASE_BUNDLE_REQUIRED_COMMANDS.filter((scriptName) => !docs.includes(`npm run ${scriptName}`));
    const evidence = [
      ...missingScripts.map((scriptName) => `script missing: ${scriptName}`),
      ...missingDocs.map((scriptName) => `doc without command: ${scriptName}`),
    ];
    return this.check(
      'release-bundle:public-commands',
      'documented release commands',
      evidence.length === 0 ? 'pass' : 'fail',
      evidence.length === 0
        ? 'release commands exist in core and appear in route/public docs.'
        : 'some documented release command does not exist or does not appear in docs.',
      'package.json',
      evidence,
    );
  }

  private checkPublicLinks(): PublicReleaseBundleCheck {
    const source = [
      'components/Navbar.tsx',
      'components/CTASection.tsx',
      'components/Footer.tsx',
      'app/docs/page.tsx',
      'app/examples/page.tsx',
      'app/editions/page.tsx',
      'app/changelog/page.tsx',
      'data/external-docs.ts',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const missing = PUBLIC_RELEASE_BUNDLE_REQUIRED_LINKS.filter((href) => !source.includes(href));
    return this.check(
      'release-bundle:public-links',
      'release bundle links',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'public site connects release, docs, changelog, and policy.'
        : 'public release-bundle links are absent.',
      undefined,
      missing.map((href) => `missing: ${href}`),
    );
  }

  private checkForbiddenClaims(): PublicReleaseBundleCheck {
    const source = [
      'app/release/page.tsx',
      'data/release-bundle.ts',
    ].map((filePath) => this.readWebsiteText(filePath) || '').join('\n');
    const forbiddenMatches = PUBLIC_RELEASE_BUNDLE_FORBIDDEN_CLAIMS.filter((claim) => source.toLowerCase().includes(String(claim).toLowerCase()));
    const tokenMatches = source.match(/(^|[^A-Za-z])sk-[A-Za-z0-9_-]{12,}/g) || [];
    const pathMatches = source.match(/[A-Z]:\\[^'")\s]+/g) || [];
    const evidence = [...forbiddenMatches, ...tokenMatches, ...pathMatches];
    return this.check(
      'release-bundle:forbidden-claims',
      'forbidden claims and leaks',
      evidence.length === 0 ? 'pass' : 'fail',
      evidence.length === 0
        ? 'release bundle does not expose personal paths, tokens, or forbidden claims.'
        : 'release bundle contains a personal path, token, or prohibited claim.',
      undefined,
      evidence,
    );
  }

  private checkExportedRoute(): PublicReleaseBundleCheck {
    const outRoot = path.join(this.websiteRoot, 'out');
    if (!this.existsSync(outRoot)) {
      return this.check(
        'release-bundle:exported-route',
        'exported /release route',
        this.requireExport ? 'fail' : 'pass',
        this.requireExport ? 'out/ must exist after website:build.'
          : 'static export not required in this snapshot; qa:release-bundle validates /release after build.',
        'out',
      );
    }
    const filePath = this.resolveReleaseOutput();
    if (!filePath) {
      return this.check(
        'release-bundle:exported-route',
        'exported /release route',
        this.requireExport ? 'fail' : 'warn',
        this.requireExport ? 'static build did not export /release.'
          : 'out/ exists, but does not contain /release yet; qa:release-bundle validates the route after build.',
        'out',
        ['/release'],
      );
    }
    const html = this.safeReadAbsolute(filePath);
    const missing = ['Release bundle and installer distribution', 'zavorth-v0.1-preview.zip', 'Installer preview'].filter((phrase) => !html.includes(phrase));
    return this.check(
      'release-bundle:exported-route',
      'exported /release route',
      missing.length === 0 ? 'pass' : this.requireExport ? 'fail' : 'warn',
      missing.length === 0
        ? '/release exists in the static export with essential content.'
        : this.requireExport ? 'exported /release lost essential content.'
          : 'out/ looks stale and does not contain the new /release content yet.',
      'out',
      missing.map((phrase) => `missing: ${phrase}`),
    );
  }

  private checkScreenshots(): PublicReleaseBundleCheck {
    if (!this.requireScreenshots) {
      return this.check(
        'release-bundle:screenshots',
        'release bundle screenshots',
        'pass',
        'screenshots not required in this snapshot; qa:release-bundle captures desktop and mobile.',
        this.screenshotDir,
      );
    }

    const missing = PUBLIC_RELEASE_BUNDLE_SCREENSHOTS.flatMap((screenshot) => {
      const target = path.join(this.screenshotDir, screenshot.fileName);
      if (!this.existsSync(target)) {
        return [`missing: ${screenshot.fileName}`];
      }
      const size = this.statSync(target).size;
      return size > 10_000 ? [] : [`too small: ${screenshot.fileName} (${size} bytes)`];
    });
    return this.check(
      'release-bundle:screenshots',
      'release bundle screenshots',
      missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? 'desktop and mobile release bundle screenshots were generated.'
        : 'desktop/mobile release bundle screenshots are missing or invalid.',
      this.screenshotDir,
      missing,
    );
  }

  private resolveReleaseOutput(): string | null {
    const outRoot = path.join(this.websiteRoot, 'out');
    const candidates = [
      path.join(outRoot, 'release.html'),
      path.join(outRoot, 'release', 'index.html'),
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
    } catch (error: unknown) {logger.warn('[Public Release Bundle Contract] JSON parse failed', error); return null; }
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
    } catch (error: unknown) {logger.warn('[Public Release Bundle Contract] filesystem operation failed', error); return ''; }
  }

  private check(
    id: string,
    title: string,
    status: PublicReleaseBundleCheckStatus,
    reason: string,
    filePath?: string,
    evidence: string[] = [],
  ): PublicReleaseBundleCheck {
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
