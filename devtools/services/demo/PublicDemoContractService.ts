import fs from 'fs';
import path from 'path';
import { config } from '../../shared/config/index.js';
import { logger } from '../../ai-gateway/shared/utils/logger.js';
import {
  PUBLIC_DEMO_FORBIDDEN_CLAIMS,
  PUBLIC_DEMO_REQUIRED_ARTIFACTS,
  PUBLIC_DEMO_REQUIRED_COPY,
  PUBLIC_DEMO_REQUIRED_STATES,
  PUBLIC_DEMO_SCREENSHOTS,
  type PublicDemoCheck,
  type PublicDemoCheckStatus,
  type PublicDemoContractSnapshot,
} from '../../contracts/core/PublicDemoContract.js';

type PackageLike = {
  scripts?: Record<string, string>;
};

export type PublicDemoContractServiceOptions = {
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

const WEBSITE_DEMO_SCRIPTS = ['public-demo', 'qa:public-demo'] as const;
const CORE_DEMO_SCRIPTS = ['public-demo', 'qa:public-demo', 'qa:public-demo'] as const;

function resolveDefaultWebsiteRoot(projectRoot: string): string {
  const candidate = path.join(projectRoot, 'apps', 'zavorth-cockpit', 'apps', 'web');
  if (fs.existsSync(candidate)) return candidate;
  return path.join(projectRoot, 'apps', 'web');
}

export class PublicDemoContractService {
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

  constructor(options: PublicDemoContractServiceOptions = {}) {
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.websiteRoot = options.websiteRoot || resolveDefaultWebsiteRoot(this.projectRoot);
    this.requireExport = options.requireExport ?? true;
    this.requireScreenshots = options.requireScreenshots ?? true;
    this.screenshotDir = options.screenshotDir || path.join(this.websiteRoot, 'public', 'screenshots');
    this.files = options.files || {};
    this.existsSync = options.existsSync || fs.existsSync;
    this.readFileSync = options.readFileSync || fs.readFileSync;
    this.statSync = options.statSync || fs.statSync;
    this.now = options.now || (() => new Date());
  }

  public buildSnapshot(): PublicDemoContractSnapshot {
    const generatedAt = this.now().toISOString();
    const checks: PublicDemoCheck[] = [];

    checks.push(this.checkWebsiteRoot());
    checks.push(...this.checkWebsiteScripts());
    checks.push(...this.checkCoreScripts());
    checks.push(this.checkRequiredFiles());
    checks.push(this.checkFixtureContract());
    checks.push(this.checkRouteContract());
    checks.push(this.checkPublicLinks());
    checks.push(this.checkForbiddenClaims());
    checks.push(this.checkExportedRoute());
    checks.push(this.checkScreenshots());

    const passed = checks.filter((c) => c.status === 'passed').length;
    const total = checks.length;
    const status: PublicDemoCheckStatus = passed === total ? 'passed' : 'failed';

    return {
      version: 'public-demo/1',
      generatedAt,
      status,
      passed,
      total,
      checks,
    };
  }

  private checkWebsiteRoot(): PublicDemoCheck {
    const exists = this.existsSync(this.websiteRoot);
    return {
      id: 'website-root',
      title: 'Website Root Exists',
      status: exists ? 'passed' : 'failed',
      observed: exists ? `Found at ${this.websiteRoot}` : `Missing at ${this.websiteRoot}`,
      required: 'Website root directory must exist',
      command: 'ls -la apps/zavorth-cockpit/apps/web',
    };
  }

  private checkWebsiteScripts(): PublicDemoCheck[] {
    try {
      const pkgPath = path.join(this.websiteRoot, 'package.json');
      if (!this.existsSync(pkgPath)) {
        return WEBSITE_DEMO_SCRIPTS.map((script) => ({
          id: `website-script-${script}`,
          title: `Website Script: ${script}`,
          status: 'failed' as const,
          observed: 'package.json not found',
          required: `package.json must have script "${script}"`,
          command: `cat ${this.websiteRoot}/package.json | jq .scripts`,
        }));
      }
      const pkg = JSON.parse(this.readFileSync(pkgPath, 'utf8'));
      return WEBSITE_DEMO_SCRIPTS.map((script) => {
        const exists = pkg.scripts?.[script];
        return {
          id: `website-script-${script}`,
          title: `Website Script: ${script}`,
          status: exists ? 'passed' : 'failed',
          observed: exists ? `Script "${script}" exists` : `Script "${script}" missing`,
          required: `package.json must have script "${script}"`,
          command: `cat ${this.websiteRoot}/package.json | jq .scripts.${script}`,
        };
      });
    } catch {
      return WEBSITE_DEMO_SCRIPTS.map((script) => ({
        id: `website-script-${script}`,
        title: `Website Script: ${script}`,
        status: 'failed' as const,
        observed: 'Failed to read package.json',
        required: `package.json must have script "${script}"`,
        command: `cat ${this.websiteRoot}/package.json | jq .scripts.${script}`,
      }));
    }
  }

  private checkCoreScripts(): PublicDemoCheck[] {
    try {
      const pkgPath = path.join(this.projectRoot, 'package.json');
      if (!this.existsSync(pkgPath)) {
        return CORE_DEMO_SCRIPTS.map((script) => ({
          id: `core-script-${script}`,
          title: `Core Script: ${script}`,
          status: 'failed' as const,
          observed: 'package.json not found',
          required: `package.json must have script "${script}"`,
          command: `cat package.json | jq .scripts`,
        }));
      }
      const pkg = JSON.parse(this.readFileSync(pkgPath, 'utf8'));
      return CORE_DEMO_SCRIPTS.map((script) => {
        const exists = pkg.scripts?.[script];
        return {
          id: `core-script-${script}`,
          title: `Core Script: ${script}`,
          status: exists ? 'passed' : 'failed',
          observed: exists ? `Script "${script}" exists` : `Script "${script}" missing`,
          required: `package.json must have script "${script}"`,
          command: `cat package.json | jq .scripts.${script}`,
        };
      });
    } catch {
      return CORE_DEMO_SCRIPTS.map((script) => ({
        id: `core-script-${script}`,
        title: `Core Script: ${script}`,
        status: 'failed' as const,
        observed: 'Failed to read package.json',
        required: `package.json must have script "${script}"`,
        command: `cat package.json | jq .scripts.${script}`,
      }));
    }
  }

  private checkRequiredFiles(): PublicDemoCheck {
    const missing = PUBLIC_DEMO_REQUIRED_ARTIFACTS.filter((file) => !this.existsSync(path.join(this.projectRoot, file)));
    return {
      id: 'required-files',
      title: 'Required Artifacts Present',
      status: missing.length === 0 ? 'passed' : 'failed',
      observed: missing.length === 0 ? 'All required artifacts present' : `Missing: ${missing.join(', ')}`,
      required: `All required artifacts present: ${PUBLIC_DEMO_REQUIRED_ARTIFACTS.join(', ')}`,
      command: `ls -la ${PUBLIC_DEMO_REQUIRED_ARTIFACTS.join(' ')}`,
    };
  }

  private checkFixtureContract(): PublicDemoCheck {
    const fixturePath = path.join(this.projectRoot, 'tests', 'fixtures', 'public-demo.json');
    let status: PublicDemoCheckStatus = 'passed';
    let observed = 'Fixture contract valid';
    if (!this.existsSync(fixturePath)) {
      status = 'failed';
      observed = 'Fixture contract missing';
    } else {
      try {
        const content = this.readFileSync(fixturePath, 'utf8');
        JSON.parse(content);
      } catch {
        status = 'failed';
        observed = 'Fixture contract invalid JSON';
      }
    }
    return {
      id: 'fixture-contract',
      title: 'Fixture Contract Valid',
      status,
      observed,
      required: 'Fixture contract must exist and be valid JSON',
      command: `cat tests/fixtures/public-demo.json | jq .`,
    };
  }

  private checkRouteContract(): PublicDemoCheck {
    const routePath = path.join(this.websiteRoot, 'src', 'app', 'demo', 'route.tsx');
    let status: PublicDemoCheckStatus = 'passed';
    let observed = 'Demo route exists';
    if (!this.existsSync(routePath)) {
      status = 'failed';
      observed = 'Demo route missing';
    }
    return {
      id: 'route-contract',
      title: 'Demo Route Exists',
      status,
      observed,
      required: 'Demo route must exist at apps/web/src/app/demo/route.tsx',
      command: `ls -la apps/zavorth-cockpit/apps/web/src/app/demo/route.tsx`,
    };
  }

  private checkPublicLinks(): PublicDemoCheck {
    try {
      const routePath = path.join(this.websiteRoot, 'src', 'app', 'demo', 'route.tsx');
      if (!this.existsSync(routePath)) {
        return {
          id: 'public-links',
          title: 'Public Links Valid',
          status: 'failed',
          observed: 'Demo route missing',
          required: 'Demo page must link to public demo resources',
          command: `grep -r "public-demo" ${this.websiteRoot}/src/app/demo/route.tsx`,
        };
      }
      const content = this.readFileSync(routePath, 'utf8');
      const hasLink = /href=["'](https?:\/\/|mailto:)/.test(content);
      return {
        id: 'public-links',
        title: 'Public Links Valid',
        status: hasLink ? 'passed' : 'failed',
        observed: hasLink ? 'Public links found' : 'No public links found',
        required: 'Demo page must link to public demo resources',
        command: `grep -r "href=" ${this.websiteRoot}/src/app/demo/route.tsx | head -20`,
      };
    } catch {
      return {
        id: 'public-links',
        title: 'Public Links Valid',
        status: 'failed',
        observed: 'Failed to check public links',
        required: 'Demo page must link to public demo resources',
        command: `grep -r "href=" ${this.websiteRoot}/src/app/demo/route.tsx | head -20`,
      };
    }
  }

  private checkExportedRoute(): PublicDemoCheck {
    try {
      const routePath = path.join(this.websiteRoot, 'src', 'app', 'demo', 'route.tsx');
      if (!this.existsSync(routePath)) {
        return {
          id: 'exported-route',
          title: 'Route Exported',
          status: 'failed',
          observed: 'Demo route missing',
          required: 'Demo route must be exported',
          command: `grep -r "export" ${this.websiteRoot}/src/app/demo/route.tsx`,
        };
      }
      const content = this.readFileSync(routePath, 'utf8');
      const hasExport = /export (default|const|function)/.test(content);
      return {
        id: 'exported-route',
        title: 'Route Exported',
        status: hasExport ? 'passed' : 'failed',
        observed: hasExport ? 'Route exported' : 'Route not exported',
        required: 'Demo route must be exported',
        command: `grep -r "export" ${this.websiteRoot}/src/app/demo/route.tsx`,
      };
    } catch {
      return {
        id: 'exported-route',
        title: 'Route Exported',
        status: 'failed',
        observed: 'Failed to check export',
        required: 'Demo route must be exported',
        command: `grep -r "export" ${this.websiteRoot}/src/app/demo/route.tsx`,
      };
    }
  }

  private checkScreenshots(): PublicDemoCheck {
    const missing = PUBLIC_DEMO_SCREENSHOTS.filter((file) => !this.existsSync(path.join(this.screenshotDir, file)));
    return {
      id: 'screenshots',
      title: 'Screenshots Present',
      status: missing.length === 0 ? 'passed' : 'failed',
      observed: missing.length === 0 ? 'All screenshots present' : `Missing: ${missing.join(', ')}`,
      required: `All screenshots present in ${this.screenshotDir}: ${PUBLIC_DEMO_SCREENSHOTS.join(', ')}`,
      command: `ls -la ${this.screenshotDir}`,
    };
  }

  private checkForbiddenClaims(): PublicDemoCheck {
    try {
      const routePath = path.join(this.websiteRoot, 'src', 'app', 'demo', 'route.tsx');
      if (!this.existsSync(routePath)) {
        return {
          id: 'forbidden-claims',
          title: 'No Forbidden Claims',
          status: 'failed',
          observed: 'Demo route missing',
          required: 'No forbidden marketing claims',
          command: `grep -r -i "best\|fastest\|#1" ${this.websiteRoot}/src/app/demo/route.tsx`,
        };
      }
      const content = this.readFileSync(routePath, 'utf8').toLowerCase();
      const found = PUBLIC_DEMO_FORBIDDEN_CLAIMS.filter((claim) => content.includes(claim.toLowerCase()));
      return {
        id: 'forbidden-claims',
        title: 'No Forbidden Claims',
        status: found.length === 0 ? 'passed' : 'failed',
        observed: found.length === 0 ? 'No forbidden claims found' : `Forbidden claims: ${found.join(', ')}`,
        required: 'No forbidden marketing claims',
        command: `grep -r -i "best\|fastest\|#1" ${this.websiteRoot}/src/app/demo/route.tsx`,
      };
    } catch {
      return {
        id: 'forbidden-claims',
        title: 'No Forbidden Claims',
        status: 'failed',
        observed: 'Failed to check forbidden claims',
        required: 'No forbidden marketing claims',
        command: `grep -r -i "best\|fastest\|#1" ${this.websiteRoot}/src/app/demo/route.tsx`,
      };
    }
  }

  private resolveDemoOutput(): string | null {
    try {
      const outputPath = path.join(this.projectRoot, 'tests', 'output', 'public-demo.json');
      if (this.existsSync(outputPath)) {
        return outputPath;
      }
      return null;
    } catch {
      return null;
    }
  }

  public renderReport(snapshot: PublicDemoContractSnapshot = this.buildSnapshot()): string {
    const lines = [
      `[public-demo] Public Demo And Guided Story`,
      `Version: ${snapshot.version}`,
      `Generated: ${snapshot.generatedAt}`,
      `Status: ${snapshot.status}`,
      `Passed: ${snapshot.passed}/${snapshot.total}`,
      '',
      ...snapshot.checks.map((c) => `  ${c.status === 'passed' ? '✓' : '✗'} ${c.title}: ${c.observed}`),
    ];
    return lines.join('\n');
  }
}

function resolveDefaultWebsiteRoot(projectRoot: string): string {
  const candidate = path.join(projectRoot, 'apps', 'zavorth-cockpit', 'apps', 'web');
  if (fs.existsSync(candidate)) return candidate;
  return path.join(projectRoot, 'apps', 'web');
}