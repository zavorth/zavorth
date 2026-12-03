import { BrowserControlLease } from '../ecosystem/tool-runtime/tools/browser/BrowserControlLease.js';
import { BrowserRuntimeConfigStore } from './BrowserRuntimeConfigStore.js';
import { BrowserRuntimeService } from './BrowserRuntimeService.js';
import {
  PlaywrightBrowserLauncher,
  PlaywrightBrowserProbe,
  PlaywrightChromiumProvisioner,
  type PlaywrightBrowserSession,
} from './PlaywrightBrowserAdapters.js';

let sharedRuntime: BrowserRuntimeService<PlaywrightBrowserSession> | null = null;

/**
 * Process-wide browser runtime. Every consumer (Meeting, automation,
 * extraction, QA, Desktop surfaces) must use this instance so one Chromium
 * installation and one eviction policy serve the whole process.
 */
export function getSharedBrowserRuntime(): BrowserRuntimeService<PlaywrightBrowserSession> {
  if (!sharedRuntime) {
    const store = new BrowserRuntimeConfigStore();
    const lease = new BrowserControlLease();
    sharedRuntime = new BrowserRuntimeService({
      config: store.load(),
      probe: new PlaywrightBrowserProbe(),
      launcher: new PlaywrightBrowserLauncher(),
      provisioner: new PlaywrightChromiumProvisioner(),
      humanControlProbe: () => lease.status().holder === 'human',
    });
  }
  return sharedRuntime;
}

/** Disposes and forgets the shared runtime. Intended for tests and shutdown. */
export async function resetSharedBrowserRuntime(): Promise<void> {
  if (sharedRuntime) {
    await sharedRuntime.dispose();
    sharedRuntime = null;
  }
}
