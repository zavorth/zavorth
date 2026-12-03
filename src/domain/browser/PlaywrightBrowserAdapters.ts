import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import type { Browser, BrowserContext } from 'playwright';
import { logger } from '../../logger.js';
import { BrowserProfileResolverService } from '../ecosystem/tool-runtime/tools/browser/BrowserProfileResolverService.js';
import type {
  BrowserChannel,
  BrowserLaunchRequest,
  BrowserLauncherPort,
  BrowserProbePort,
  BrowserProbeResult,
  BrowserProvisionAction,
  BrowserProvisionResult,
  BrowserProvisionerPort,
  BrowserSessionHandle,
} from './BrowserRuntimeContract.js';

const VERSION_TIMEOUT_MS = 2000;
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_COMMAND_OUTPUT = 8 * 1024;

/** Resolves the managed Playwright Chromium and a detected system browser. */
export class PlaywrightBrowserProbe implements BrowserProbePort {
  public async probe(options?: { readonly channel?: BrowserChannel }): Promise<BrowserProbeResult> {
    return {
      managed: await probeManagedChromium(),
      system: await probeSystemBrowser(options?.channel),
    };
  }
}

export interface PlaywrightBrowserSession {
  readonly context: BrowserContext;
  readonly browser: Browser | null;
}

/** Launches persistent contexts and attaches to CDP endpoints. */
export class PlaywrightBrowserLauncher implements BrowserLauncherPort<PlaywrightBrowserSession> {
  public async launch(request: BrowserLaunchRequest): Promise<PlaywrightBrowserSession> {
    const { chromium } = await import('playwright');

    if (request.cdpEndpoint) {
      const browser = await chromium.connectOverCDP(request.cdpEndpoint);
      const context = browser.contexts()[0] ?? await browser.newContext();
      return { context, browser };
    }

    const context = await chromium.launchPersistentContext(request.profileDirectory, {
      headless: request.launchMode === 'headless',
      ...(request.executablePath ? { executablePath: request.executablePath } : {}),
      ...(request.locale ? { locale: request.locale } : {}),
      acceptDownloads: false,
      viewport: null,
      // Meeting and agent-driven media flows need WebAudio playback without a
      // synthetic user gesture. The shared runtime is the single owner of the
      // browser process, so the parity flag lives here rather than per consumer.
      args: ['--autoplay-policy=no-user-gesture-required'],
    });
    return { context, browser: context.browser() };
  }

  public async close(handle: BrowserSessionHandle, session: PlaywrightBrowserSession): Promise<void> {
    if (handle.backend === 'attached-cdp' || handle.backend === 'cloud') {
      await session.browser?.close();
      return;
    }
    await session.context.close();
  }
}

/** Installs or repairs the managed Chromium through Playwright's own CLI. */
export class PlaywrightChromiumProvisioner implements BrowserProvisionerPort {
  private readonly projectRoot: string;
  private readonly timeoutMs: number;

  constructor(options?: { readonly projectRoot?: string; readonly timeoutMs?: number }) {
    this.projectRoot = options?.projectRoot ?? process.cwd();
    this.timeoutMs = options?.timeoutMs ?? INSTALL_TIMEOUT_MS;
  }

  public async provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult> {
    const cliPath = this.resolveCliPath();
    if (!cliPath) {
      return {
        action,
        changed: false,
        success: false,
        message: 'Playwright is not installed in this workspace. Reinstall Zavorth before provisioning Chromium.',
      };
    }

    const args = [cliPath, 'install', 'chromium'];
    if (action === 'repair') args.push('--force');

    const result = await runProcess(process.execPath, args, this.projectRoot, this.timeoutMs);
    if (result.code !== 0) {
      return {
        action,
        changed: false,
        success: false,
        message: `Chromium provisioning failed with exit code ${result.code ?? 'unknown'}: ${commandTail(result.stderr || result.stdout)}`,
      };
    }

    const executable = (await probeManagedChromium());
    if (!executable) {
      return {
        action,
        changed: true,
        success: false,
        message: 'The installer finished but the managed Chromium executable was not found.',
      };
    }

    return {
      action,
      changed: true,
      success: true,
      executablePath: executable.executablePath,
      message: action === 'repair'
        ? 'The managed Chromium installation was repaired.'
        : 'The managed Chromium installation is ready.',
    };
  }

  private resolveCliPath(): string | null {
    for (const packageName of ['playwright', 'playwright-core']) {
      const candidate = path.join(this.projectRoot, 'node_modules', packageName, 'cli.js');
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }
}

async function probeManagedChromium(): Promise<BrowserProbeResult['managed']> {
  try {
    const { chromium } = await import('playwright');
    const executablePath = chromium.executablePath();
    if (!fs.existsSync(executablePath)) return null;
    const version = await readExecutableVersion(executablePath);
    return {
      backend: 'managed',
      executablePath,
      ...(version ? { version } : {}),
    };
  } catch (error) {
    logger.debug('[BrowserRuntime] Playwright Chromium probe failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function probeSystemBrowser(channel?: BrowserChannel): Promise<BrowserProbeResult['system']> {
  try {
    const resolution = new BrowserProfileResolverService().resolveProfile({
      ...(channel ? { preferredFamily: channel } : {}),
    });
    const candidates = [resolution.selectedCandidate, ...resolution.candidates];
    for (const candidate of candidates) {
      if (!candidate?.executablePath || !fs.existsSync(candidate.executablePath)) continue;
      const version = await readExecutableVersion(candidate.executablePath);
      return {
        backend: 'system',
        executablePath: candidate.executablePath,
        ...(version ? { version } : {}),
      };
    }
  } catch (error) {
    logger.debug('[BrowserRuntime] System browser probe failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return null;
}

function readExecutableVersion(executablePath: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      executablePath,
      ['--version'],
      { timeout: VERSION_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          resolve(undefined);
          return;
        }
        const line = `${String(stdout)}\n${String(stderr)}`
          .split(/\r?\n/u)
          .map((entry) => entry.trim())
          .find((entry) => entry.length > 0);
        resolve(line);
      },
    );
  });
}

interface ProcessResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runProcess(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      cwd,
      windowsHide: true,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error(`Browser provisioning timed out after ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendBounded(stdout, chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = appendBounded(stderr, chunk);
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function appendBounded(current: string, chunk: Buffer): string {
  const next = current + chunk.toString('utf8');
  return next.length > MAX_COMMAND_OUTPUT ? next.slice(next.length - MAX_COMMAND_OUTPUT) : next;
}

function commandTail(output: string): string {
  const trimmed = output.trim();
  return trimmed.length > 400 ? trimmed.slice(trimmed.length - 400) : trimmed;
}
