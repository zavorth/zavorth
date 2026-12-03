'use strict';

const fs = require('node:fs');
const path = require('node:path');

let typescriptLoaderRegistered = false;

/**
 * Registers the repository TypeScript loader (tsx) so the shared browser
 * runtime can be required from its TypeScript source during development.
 */
function registerTypeScriptLoader() {
  if (typescriptLoaderRegistered) return true;
  try {
    require('tsx/cjs');
    typescriptLoaderRegistered = true;
    return true;
  } catch {
    return false;
  }
}

function requireTypeScriptModule(modulePath, moduleName) {
  if (!registerTypeScriptLoader()) {
    throw new Error(
      `The shared browser runtime "${moduleName}" is only available as TypeScript source and the tsx loader is unavailable. Install the dev dependencies (npm install) or build Zavorth (npm run runtime:build).`,
    );
  }
  return require(modulePath);
}

function loadSharedBrowserRuntimeModule() {
  const moduleName = 'SharedBrowserRuntime';
  const built = path.resolve(__dirname, `../dist/src/domain/browser/${moduleName}.js`);
  const source = path.resolve(__dirname, `../src/domain/browser/${moduleName}.ts`);
  const preferSource = process.env.NODE_ENV === 'test' || process.env.ZAVORTH_BROWSER_RUNTIME_SOURCE === '1';

  if (preferSource && fs.existsSync(source)) {
    return requireTypeScriptModule(source, moduleName);
  }
  if (fs.existsSync(built)) {
    return require(built);
  }
  if (fs.existsSync(source)) {
    return requireTypeScriptModule(source, moduleName);
  }
  throw new Error(
    `The shared browser runtime is missing. Build Zavorth (npm run runtime:build) to emit dist/src/domain/browser/${moduleName}.js, or install the dev dependencies so the TypeScript source can be loaded.`,
  );
}

function getSharedBrowserRuntime() {
  return loadSharedBrowserRuntimeModule().getSharedBrowserRuntime();
}

function sanitizeConfig(config) {
  const { cdpEndpoint, ...rest } = config || {};
  if (!cdpEndpoint) return { ...rest };
  try {
    const parsed = new URL(String(cdpEndpoint));
    return { ...rest, cdpEndpoint: `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}` };
  } catch {
    return { ...rest, cdpEndpoint: 'configured' };
  }
}

function optionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function requiredString(input, key) {
  const value = optionalString(input && input[key]);
  if (!value) throw new Error(`${key} is required.`);
  return value;
}

function safeHttpUrl(value) {
  const parsed = new URL(value);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}".`);
  }
  return value;
}

/**
 * Executes a governed browser-runtime action. The host remains the only
 * browser owner; the plugin receives metadata and never a second launcher.
 */
async function invokeSharedBrowserRuntime(runtime, input) {
  const action = optionalString(input && input.action) || 'status';

  if (action === 'status') {
    return {
      ok: true,
      action,
      status: await runtime.status(),
      config: sanitizeConfig(runtime.getConfig()),
      liveSessions: runtime.liveSessionCount(),
    };
  }

  if (action === 'list') {
    return {
      ok: true,
      action,
      sessions: runtime.listSessions(),
      liveSessions: runtime.liveSessionCount(),
    };
  }

  if (action === 'release_idle') {
    return { ok: true, action, releasedSessionIds: await runtime.releaseIdle() };
  }

  if (action === 'release') {
    const sessionId = requiredString(input, 'sessionId');
    return { ok: true, action, sessionId, released: await runtime.release(sessionId) };
  }

  if (action !== 'ensure') {
    return { ok: false, action, message: `Unknown browser runtime action "${action}".` };
  }

  const handle = await runtime.ensure({
    sessionId: requiredString(input, 'sessionId'),
    profileKey: requiredString(input, 'profileKey'),
    purpose: requiredString(input, 'purpose'),
    ...(input.launchMode === 'headless' || input.launchMode === 'headed'
      ? { launchMode: input.launchMode }
      : {}),
    ...(optionalString(input.profileDirectory)
      ? { profileDirectory: optionalString(input.profileDirectory) }
      : {}),
    ...(optionalString(input.locale) ? { locale: optionalString(input.locale) } : {}),
  });
  const pinned = input.pin === true && runtime.pin(handle.handle.sessionId);
  return { ok: true, action, handle: handle.handle, pinned };
}

/**
 * Opens one page on the shared runtime for the legacy plugin `browser.open`
 * capability, then closes only that page.
 */
async function navigateSharedBrowser(runtime, input) {
  const url = safeHttpUrl(requiredString(input, 'url'));
  const waitUntil = optionalString(input.waitUntil) || 'load';
  const timeout = Number(input.timeout) > 0 ? Number(input.timeout) : 30_000;
  const lease = await runtime.ensure({
    sessionId: 'plugin-browser-open',
    profileKey: 'plugin-browser-open',
    purpose: 'plugin:browser.open',
    launchMode: 'headless',
  });
  const page = await lease.browser.context.newPage();
  try {
    const response = await page.goto(url, { waitUntil, timeout });
    return {
      ok: true,
      url: page.url(),
      title: await page.title(),
      status: response ? response.status() : null,
    };
  } finally {
    await page.close({ runBeforeUnload: false }).catch(() => undefined);
  }
}

module.exports = {
  getSharedBrowserRuntime,
  invokeSharedBrowserRuntime,
  navigateSharedBrowser,
};
