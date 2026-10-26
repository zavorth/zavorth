import fs from 'fs';
import { spawnSync } from 'child_process';
import { config } from '../src/shared/config/index.js';
import { asErrorLike } from '../src/utils/errorLike';

type SmokeStatus = 'PASSED' | 'failed' | 'SKIPPED' | 'WARNING';

type SmokeResult = {
  name: string;
  status: SmokeStatus;
  detail: string;
  required: boolean;
};

type PreviewCandidate = {
  path: string;
  label: string;
};

function parseArgs(argv: string[]): { baseUrl?: string; token?: string; waitMs?: number } {
  const result: { baseUrl?: string; token?: string; waitMs?: number } = {};
  for (let index = 0; index < argv.length; index += 1) {
    const current = String(argv[index] || '').trim();
    if (current === '--base-url') {
      result.baseUrl = String(argv[index + 1] || '').trim();
      index += 1;
    } else if (current === '--token') {
      result.token = String(argv[index + 1] || '').trim();
      index += 1;
    } else if (current === '--wait-ms') {
      const parsed = Number.parseInt(String(argv[index + 1] || '').trim(), 10);
      result.waitMs = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
      index += 1;
    }
  }
  return result;
}

function normalizeBaseUrl(value: string): string {
  return String(value || '').trim().replace(/\/+$/, '');
}

function normalizeLocalBaseUrl(value: string): string {
  return normalizeBaseUrl(value).replace('://0.0.0.0:', '://127.0.0.1:');
}

function readRuntimeStateBaseUrl(filePath: string): string {
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return '';
    }
    const payload = JSON.parse(String(fs.readFileSync(filePath, 'utf8') || '{}')) as Record<string, unknown>;
    return normalizeLocalBaseUrl(String(payload?.url || ''));
  } catch {
    return '';
  }
}

function readTokenFromFile(filePath: string): string {
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return '';
    }
    return String(fs.readFileSync(filePath, 'utf8') || '').trim();
  } catch {
    return '';
  }
}

function resolveToken(explicitToken = ''): string {
  if (explicitToken) {
    return explicitToken;
  }
  if (config.zavorthWebAuthToken) {
    return String(config.zavorthWebAuthToken).trim();
  }
  return readTokenFromFile(config.zavorthWebAuthTokenFile);
}

function listBaseUrlCandidates(explicitBaseUrl = ''): string[] {
  const explicit = normalizeLocalBaseUrl(explicitBaseUrl);
  if (explicit) {
    return [explicit];
  }

  const runtimeStateUrl = readRuntimeStateBaseUrl(config.zavorthControlRuntimeStateFile);
  const fallbackUrl = normalizeLocalBaseUrl(`http://${config.zavorthWebHost}:${config.zavorthWebPort}`);
  const commonLocalUrl = normalizeLocalBaseUrl('http://127.0.0.1:3000');
  return Array.from(new Set([runtimeStateUrl, fallbackUrl, commonLocalUrl].filter(Boolean)));
}

async function inspectCandidateBaseUrl(baseUrl: string): Promise<{ baseUrl: string; reachable: boolean }> {
  const candidate = normalizeLocalBaseUrl(baseUrl);
  if (!candidate) {
    return { baseUrl: '', reachable: false };
  }

  try {
    const shell = await fetchWithTimeout(`${candidate}/dashboard`, {}, 4000);
    if (shell.ok) {
      return { baseUrl: candidate, reachable: true };
    }
  } catch {
    // ignore candidate
  }

  return { baseUrl: candidate, reachable: false };
}

async function resolveBaseUrl(explicitBaseUrl = ''): Promise<string> {
  const candidates = listBaseUrlCandidates(explicitBaseUrl);
  for (const candidate of candidates) {
    const inspected = await inspectCandidateBaseUrl(candidate);
    if (inspected.reachable) {
      return inspected.baseUrl;
    }
  }

  return candidates[0] || normalizeLocalBaseUrl(`http://${config.zavorthWebHost}:${config.zavorthWebPort}`);
}

function ensureHostStarted(): void {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = process.platform === 'win32'
    ? spawnSync(
      process.env.ComSpec || 'cmd.exe',
      ['/d', '/s', '/c', 'npm run ops:up -- --allow-readonly'],
      {
        cwd: config.projectRoot,
        stdio: 'inherit',
        timeout: 90_000,
        windowsHide: true,
        shell: false,
      },
    )
    : spawnSync(npmCommand, ['run', 'ops:up', '--', '--allow-readonly'], {
      cwd: config.projectRoot,
      stdio: 'inherit',
      timeout: 90_000,
      windowsHide: true,
    });
  if (result.error) {
    throw new Error(`ops:up did not complete: ${result.error.message}`);
  }
  if (typeof result.status === 'number' && result.status !== 0) {
    throw new Error(`ops:up failed with code ${result.status}.`);
  }
  if (result.status === null) {
    throw new Error('ops:up did not return status within the 90s timeout.');
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForAppShell(baseUrl: string, waitMs = 20_000): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetchWithTimeout(`${baseUrl}/dashboard`, {}, 4000);
      if (response.ok) {
        return true;
      }
    } catch {
      // keep waiting for the host boot window
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return false;
}

function authHeaders(token: string, extra: HeadersInit = {}): Headers {
  const headers = new Headers(extra);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

function makeResult(name: string, status: SmokeStatus, detail: string, required = true): SmokeResult {
  return { name, status, detail, required };
}

async function smokeHtmlShell(baseUrl: string): Promise<SmokeResult> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/dashboard`, {}, 8000);
    const html = await response.text();
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }

    const acceptedShells = [
      {
        label: 'dashboard gateway',
        markers: [
          'local gateway ready',
          'Ask normally. Zavorth will answer, preview risky work, and ask before acting.',
          'Review this workspace safely',
          'Inbox',
          'Tasks',
          'Connectors',
          'Ask Zavorth',
        ],
      },
    ];
    const matchedShell = acceptedShells.find((shell) => shell.markers.every((marker) => html.includes(marker)));
    if (!matchedShell) {
      const missingByShell = acceptedShells
        .map((shell) => `${shell.label}: ${shell.markers.filter((marker) => !html.includes(marker)).join(', ')}`)
        .join(' | ');
      throw new Error(`HTML without elementos esperados (${missingByShell})`);
    }

    return makeResult('Dashboard shell', 'PASSED', `Main /dashboard HTML loaded the ${matchedShell.label} shell.`);
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('Dashboard shell', 'failed', err?.message || String(err.message || err));
  }
}

async function smokeAuth(baseUrl: string, token: string): Promise<SmokeResult> {
  if (!token) {
    return makeResult('Auth web', 'SKIPPED', 'without token resolved for authentication validation.', false);
  }

  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/auth/validate`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ token }),
    }, 8000);
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    return makeResult('Auth web', 'PASSED', 'Token validated successfully.');
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('Auth web', 'failed', err?.message || String(err.message || err));
  }
}

async function smokeHostStatus(baseUrl: string, token: string): Promise<SmokeResult> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/web/host/status`, {
      headers: authHeaders(token),
    }, 8000);
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    const localReady = Boolean(payload?.readiness?.local?.ready);
    const remoteReady = Boolean(payload?.readiness?.remote?.ready);
    const authorization = String(payload?.authorization?.status || 'unknown');
    return makeResult(
      'Host status',
      'PASSED',
      `Host responded; authorization ${authorization}; local ${localReady ? 'ready' : 'pending'}; remote ${remoteReady ? 'ready' : 'pending'}.`,
    );
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('Host status', 'failed', err?.message || String(err.message || err));
  }
}

async function smokeSession(baseUrl: string, token: string): Promise<{ result: SmokeResult; sessionId: string; tasks: Record<string, unknown>[]; continuity: Record<string, unknown> | null; }> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/web/session`, {
      headers: authHeaders(token),
    }, 8000);
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok || !payload.ok || !payload.sessionId) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    return {
      result: makeResult('Session web', 'PASSED', `Session ${String(payload.sessionId).slice(0, 8)} opened with loaded continuity.`),
      sessionId: String(payload.sessionId),
      tasks: [],
      continuity: payload.continuity || null,
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return {
      result: makeResult('Session web', 'failed', err?.message || String(err.message || err)),
      sessionId: '',
      tasks: [],
      continuity: null,
    };
  }
}

async function smokeState(baseUrl: string, token: string, sessionId: string): Promise<{ result: SmokeResult; tasks: Array<Record<string, unknown>>; }> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/web/state?sessionId=${encodeURIComponent(sessionId)}`, {
      headers: authHeaders(token),
    }, 8000);
    const payload = await response.json() as Record<string, unknown>;
    const snapshot = payload.snapshot || {};
    if (!response.ok || !payload.ok || !snapshot) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
    const messages = Array.isArray(snapshot.messages) ? snapshot.messages : [];
    return {
      result: makeResult('Web state', 'PASSED', `${messages.length} message(s), ${tasks.length} task(s), and valid snapshot.`),
      tasks,
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return {
      result: makeResult('Estado web', 'failed', err?.message || String(err.message || err)),
      tasks: [],
    };
  }
}

async function smokeCatalog(baseUrl: string, token: string, sessionId: string): Promise<SmokeResult> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/web/catalog?sessionId=${encodeURIComponent(sessionId)}`, {
      headers: authHeaders(token),
    }, 30000);
    const payload = await response.json() as Record<string, unknown>;
    const catalog = payload.catalog || {};
    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    const commands = Array.isArray(catalog.commands) ? catalog.commands.length : 0;
    const suggestions = Array.isArray(catalog.suggestedActions) ? catalog.suggestedActions.length : 0;
    return makeResult('catalog', 'PASSED', `${commands} command(s) and ${suggestions} suggestion(s) available.`);
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('catalog', 'failed', err?.message || String(err.message || err));
  }
}

function collectPreviewCandidate(tasks: Record<string, unknown>[]): PreviewCandidate | null {
  for (const task of tasks) {
    const artifacts = Array.isArray(task?.artifacts) ? task.artifacts : [];
    for (const artifact of artifacts) {
      const targetPath = String(artifact?.path || '').trim();
      if (targetPath) {
        return {
          path: targetPath,
          label: String(artifact?.name || artifact?.key || targetPath).trim(),
        };
      }
    }

    const targetFiles = Array.isArray(task?.target_files) ? task.target_files : [];
    const firstTarget = targetFiles.find((entry: unknown) => String(entry || '').trim());
    if (firstTarget) {
      return {
        path: String(firstTarget).trim(),
        label: String(firstTarget).trim(),
      };
    }
  }
  return null;
}

async function smokePreview(baseUrl: string, token: string, tasks: Record<string, unknown>[]): Promise<SmokeResult> {
  const candidate = collectPreviewCandidate(tasks);
  if (!candidate) {
    return makeResult('File preview', 'SKIPPED', 'No file with available path for preview.', false);
  }

  try {
    const response = await fetchWithTimeout(
      `${baseUrl}/api/web/file-preview...path=${encodeURIComponent(candidate.path)}`,
      { headers: authHeaders(token) },
      8000,
    );
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok || !payload.ok || !payload.preview) {
      throw new Error(payload.error || `status ${response.status}`);
    }

    const previewText = String(payload.preview.text || payload.preview.previewText || '').trim();
    return makeResult(
      'File preview',
      'PASSED',
      previewText ? `Preview loaded para ${candidate.label}.`
        : `Preview responded for ${candidate.label}.`,
    );
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('File preview', 'WARNING', err?.message || String(err.message || err), false);
  }
}

async function smokeEvents(baseUrl: string, token: string, sessionId: string): Promise<SmokeResult> {
  try {
    const response = await fetchWithTimeout(
      `${baseUrl}/api/web/events?sessionId=${encodeURIComponent(sessionId)}`,
      { headers: authHeaders(token) },
      3000,
    );
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }
    if (!contentType.includes('text/event-stream')) {
      throw new Error(`content-type inesperado: ${contentType || 'vazio'}`);
    }

    return makeResult('Stream SSE', 'PASSED', 'SSE endpoint responded with the correct content-type.');
  } catch (error: unknown) {
    const err = asErrorLike(error);

    return makeResult('Stream SSE', 'WARNING', err?.message || String(err.message || err), false);
  }
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  let baseUrl = await resolveBaseUrl(args.baseUrl || '');
  const token = resolveToken(args.token || '');
  const waitMs = Number.isFinite(args.waitMs) ? Number(args.waitMs) : 20_000;

  console.log(`Smoke do app web em ${baseUrl}\n`);

  let ready = await waitForAppShell(baseUrl, waitMs);
  if (!ready) {
    console.log('Host has not responded yet; trying the official startup path.\n');
    ensureHostStarted();
    baseUrl = await resolveBaseUrl(args.baseUrl || '');
    ready = await waitForAppShell(baseUrl, Math.max(waitMs, 60_000));
  }
  if (!ready) {
    console.log(`Host did not respond at ${baseUrl}/dashboard within ${waitMs}ms.\n`);
  }

  const results: SmokeResult[] = [];
  results.push(await smokeHtmlShell(baseUrl));
  results.push(await smokeAuth(baseUrl, token));
  results.push(await smokeHostStatus(baseUrl, token));

  const session = await smokeSession(baseUrl, token);
  results.push(session.result);

  let tasks: Array<Record<string, unknown>> = [];
  if (session.sessionId) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    const stateResult = await smokeState(baseUrl, token, session.sessionId);
    results.push(stateResult.result);
    tasks = stateResult.tasks;
    results.push(await smokeCatalog(baseUrl, token, session.sessionId));
    results.push(await smokeEvents(baseUrl, token, session.sessionId));
  }

  results.push(await smokePreview(baseUrl, token, tasks));

  console.log('Resumo do smoke web:');
  for (const result of results) {
    console.log(`${result.name.padEnd(18, ' ')} ${result.status.padEnd(6, ' ')} ${result.detail}`);
  }

  const blockingFailures = results.filter((entry) => entry.required && entry.status === 'failed');
  if (blockingFailures.length) {
    console.log('\nWeb app smoke finished with blocking failures.');
    process.exit(1);
  }

  console.log('\nWeb app smoke finished without blocking failures.');
}

run().catch((error) => {
  console.error('Unexpected failure in web app smoke:', error);
  process.exit(1);
});
