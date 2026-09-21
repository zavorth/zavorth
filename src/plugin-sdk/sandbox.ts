/**
 * Zavorth Plugin SDK - Sandbox Permission Guard (cooperative).
 * Checks declarative permission boundaries for plugins that route privileged
 * actions through this guard. It is NOT process isolation: enforcement happens
 * only where call sites invoke assertPermission (currently network fetch).
 * Install-time gating lives in PluginSandboxPolicyService; every new
 * PluginPermission must gain either a call site or an explicit unenforced
 * entry in the sandbox coverage test.
 */

import { logger } from '../logger.js';
import { safeFetch } from '../security/SafeFetchService.js';
import { UrlSafetyService } from '../security/UrlSafetyService.js';
import type { PluginManifest, PluginPermission } from './manifest.js';

export class PluginSandbox {
  private readonly permissions: Set<PluginPermission>;
  private readonly pluginId: string;
  private readonly urlSafety = new UrlSafetyService();

  constructor(pluginId: string, manifest: PluginManifest) {
    this.pluginId = pluginId;
    this.permissions = new Set(manifest.permissions || []);
  }

  public hasPermission(permission: PluginPermission): boolean {
    return this.permissions.has(permission);
  }

  public assertPermission(permission: PluginPermission, actionDescription: string): void {
    if (!this.hasPermission(permission)) {
      const errorMsg = `[Sandbox] Plugin "${this.pluginId}" was denied permission "${permission}" for action: ${actionDescription}.`;
      logger.warn(errorMsg);
      throw new Error(errorMsg);
    }
  }

  public async fetch(url: string, init?: RequestInit): Promise<Response> {
    this.assertPermission('network.http', `HTTP fetch to ${url}`);

    const security = await this.urlSafety.checkUrl(url);
    if (!security.safe) {
      throw new Error(`[Sandbox] Network fetch to "${url}" blocked by Egress policy: ${security.reason}`);
    }

    return safeFetch(url, init, { serviceName: `Plugin:${this.pluginId}` });
  }
}
