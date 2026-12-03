const {
  getSharedBrowserRuntime,
  invokeSharedBrowserRuntime,
  navigateSharedBrowser,
} = require('../browser-runtime-host.cjs');

/**
 * First-party browser plugin backed by the single process-wide runtime.
 * It registers a specialized `browser` provider for Plugin OS and exposes
 * status/open/runtime capabilities without launching a second Chromium.
 */
function register(ctx) {
  const logger = ctx.getLogger();
  let runtime = null;
  let loadError = null;

  /**
   * Plugin registration must stay side-effect free: the shared runtime is
   * resolved on the first real action so discovery/validation never touches a
   * browser configuration or executable.
   */
  function runtimeFor(reportFailure = false) {
    if (runtime) return runtime;
    if (loadError) return null;
    try {
      runtime = getSharedBrowserRuntime();
      return runtime;
    } catch (error) {
      loadError = error instanceof Error ? error.message : String(error);
      if (reportFailure) {
        logger.warn('browser-playwright shared runtime unavailable', { error: loadError });
      }
      return null;
    }
  }

  async function callRuntime(input) {
    const sharedRuntime = runtimeFor(true);
    if (!sharedRuntime) {
      return {
        ok: false,
        reason: 'shared_browser_runtime_unavailable',
        message: loadError || 'The shared browser runtime is not available.',
        setup: setupTips(),
      };
    }
    try {
      return await invokeSharedBrowserRuntime(sharedRuntime, input || {});
    } catch (error) {
      return {
        ok: false,
        reason: 'shared_browser_runtime_action_failed',
        message: error instanceof Error ? error.message : String(error),
        setup: setupTips(),
      };
    }
  }

  ctx.bindCapability('browser.status', async () => ({
    output: await callRuntime({ action: 'status' }),
  }));

  ctx.bindCapability('browser.open', async ({ input }) => {
    const url = String((input && (input.url || input.href || input.target)) || '').trim();
    if (!url) {
      return { output: { ok: false, reason: 'url is required', setup: setupTips() } };
    }
    const sharedRuntime = runtimeFor(true);
    if (!sharedRuntime) {
      return {
        output: {
          ok: false,
          reason: 'shared_browser_runtime_unavailable',
          url,
          message: loadError || 'The shared browser runtime is not available.',
          setup: setupTips(),
        },
      };
    }
    try {
      return { output: await navigateSharedBrowser(sharedRuntime, { ...input, url }) };
    } catch (error) {
      logger.warn('browser.open failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        output: {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
          setup: setupTips(),
        },
      };
    }
  });

  ctx.registerBrowserProvider({
    kind: 'browser',
    id: 'shared-runtime',
    capabilityId: 'browser.runtime',
    label: 'Shared Browser Runtime',
    metadata: {
      backend: 'managed',
      actions: ['status', 'list', 'ensure', 'release', 'release_idle'],
      singleOwner: true,
    },
    handler: async (input) => await callRuntime(input),
  });
}

function setupTips() {
  return [
    'Install Playwright Chromium (system_config subsystem "browser" action install).',
    'Inspect readiness with the browser_runtime or browser.status tools.',
    'Meeting, automation, extraction, and QA share this runtime; do not launch a second browser.',
  ];
}

module.exports = { register };
