import { z } from 'zod';
import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import {
  DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
} from './BackendPluginProfileStore.js';
import {
  getPluginArchitectureHealthReport,
  handleBackendKernelGovernanceCommand,
  type BackendKernelGovernanceResult,
  type PluginArchitectureHealthReport,
} from './BackendPluginGovernanceBridge.js';

export const BackendKernelToggleRequestSchema = z.object({
  pluginId: z.string().trim().min(1),
  enabled: z.boolean(),
});

export const BackendKernelReloadRequestSchema = z.object({
  pluginId: z.string().trim().min(1),
});

export interface BackendKernelHttpResponse {
  readonly status: number;
  readonly body:
    | BackendKernelGovernanceResult
    | (PluginArchitectureHealthReport & { readonly snapshot?: never })
    | { readonly ok: false; readonly error: string };
}

/**
 * Transport-agnostic HTTP handler for Backend Kernel Governance (`/api/plugins/kernel`).
 * Validates all boundary payloads with Zod before delegating to BackendPluginGovernanceBridge.
 */
export function handleBackendKernelHttpRequest(
  method: string,
  urlPath: string,
  body?: unknown,
  kernel: ZavorthPluginKernel = getSharedZavorthPluginKernel(),
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): BackendKernelHttpResponse {
  const normalizedMethod = method.trim().toUpperCase();
  const normalizedPath = urlPath.split('?')[0]?.replace(/\/+$/, '') ?? '';

  if (normalizedMethod === 'GET' && normalizedPath === '/api/plugins/kernel/health') {
    return {
      status: 200,
      body: getPluginArchitectureHealthReport(kernel),
    };
  }

  if (normalizedMethod === 'GET' && normalizedPath === '/api/plugins/kernel') {
    return {
      status: 200,
      body: handleBackendKernelGovernanceCommand({ action: 'snapshot' }, kernel, profilePath),
    };
  }

  if (normalizedMethod === 'POST' && normalizedPath === '/api/plugins/kernel/toggle') {
    const parsed = BackendKernelToggleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return {
        status: 400,
        body: { ok: false, error: 'INVALID_TOGGLE_PAYLOAD' },
      };
    }
    const result = handleBackendKernelGovernanceCommand(
      { action: 'toggle', pluginId: parsed.data.pluginId, enabled: parsed.data.enabled },
      kernel,
      profilePath,
    );
    return {
      status: result.ok ? 200 : 404,
      body: result,
    };
  }

  if (normalizedMethod === 'POST' && normalizedPath === '/api/plugins/kernel/reload') {
    const parsed = BackendKernelReloadRequestSchema.safeParse(body);
    if (!parsed.success) {
      return {
        status: 400,
        body: { ok: false, error: 'INVALID_RELOAD_PAYLOAD' },
      };
    }
    const result = handleBackendKernelGovernanceCommand(
      { action: 'reload', pluginId: parsed.data.pluginId },
      kernel,
      profilePath,
    );
    return {
      status: result.ok ? 200 : 404,
      body: result,
    };
  }

  return {
    status: 404,
    body: { ok: false, error: 'NOT_FOUND' },
  };
}
