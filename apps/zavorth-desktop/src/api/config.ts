import type {
  ConfigSchemaResponse,
  CustomEndpointsResponse,
  CustomEndpointUpdate,
  CustomEndpointValidationResponse,
  EnvVarInfo,
  ZavorthConfig,
  ZavorthConfigRecord,
  LogsResponse,
  OAuthPollResponse,
  OAuthProvidersResponse,
  OAuthStartResponse,
  OAuthSubmitResponse,
  StatusResponse
} from '@/types/zavorth'

import {
  capabilityScoped,
  zavorthClient,
  type ProfileScope,
  profileScoped,
  scopedDialPriority,
  STARTUP_REQUEST_TIMEOUT_MS
} from './client'

export function getStatus(): Promise<StatusResponse> {
  return zavorthClient<StatusResponse>({
    ...profileScoped(),
    path: '/api/status'
  })
}

export function getLogs(params: {
  component?: string
  file?: string
  level?: string
  lines?: number
  search?: string
}): Promise<LogsResponse> {
  const query = new URLSearchParams()

  if (params.file) {
    query.set('file', params.file)
  }

  if (typeof params.lines === 'number') {
    query.set('lines', String(params.lines))
  }

  if (params.level && params.level !== 'ALL') {
    query.set('level', params.level)
  }

  if (params.component && params.component !== 'all') {
    query.set('component', params.component)
  }

  if (params.search) {
    query.set('search', params.search)
  }

  const suffix = query.toString()

  return zavorthClient<LogsResponse>({
    ...profileScoped(),
    path: suffix ? `/api/logs?${suffix}` : '/api/logs'
  })
}

export function getZavorthConfig(profile?: string): Promise<ZavorthConfig> {
  return zavorthClient<ZavorthConfig>({
    ...profileScoped(profile),
    path: '/api/config',
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function getZavorthConfigRecord(
  profile?: ProfileScope,
  { includeDefaults = true }: { includeDefaults?: boolean } = {}
): Promise<ZavorthConfigRecord> {
  return window.zavorthDesktop.api<ZavorthConfigRecord>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: includeDefaults ? '/api/config' : '/api/config?include_defaults=false'
  })
}

export function getZavorthConfigDefaults(): Promise<ZavorthConfigRecord> {
  return zavorthClient<ZavorthConfigRecord>({
    ...profileScoped(),
    path: '/api/config/defaults',
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function getZavorthConfigSchema(profile?: null | string): Promise<ConfigSchemaResponse> {
  return zavorthClient<ConfigSchemaResponse>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/config/schema'
  })
}

export function saveZavorthConfig(
  config: ZavorthConfigRecord,
  profile?: null | string,
  { preserveLanguage = false }: { preserveLanguage?: boolean } = {}
): Promise<{ ok: boolean }> {
  return zavorthClient<{ ok: boolean }>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: preserveLanguage ? '/api/config?preserve_language=true' : '/api/config',
    method: 'PUT',
    body: { config }
  })
}

/** Capability-scoped counterpart of saveHermesConfig — writes the config of
 *  the profile/connection the Capabilities scope selector points at (possibly
 *  on another registered gateway), mirroring getHermesConfigRecord. */
export function saveZavorthConfigRecord(config: ZavorthConfigRecord, profile?: ProfileScope): Promise<{ ok: boolean }> {
  return window.zavorthDesktop.api<{ ok: boolean }>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/config',
    method: 'PUT',
    body: { config }
  })
}

export function getEnvVars(profile?: null | string): Promise<Record<string, EnvVarInfo>> {
  return zavorthClient<Record<string, EnvVarInfo>>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/env'
  })
}

export function setEnvVar(key: string, value: string, profile?: ProfileScope): Promise<{ ok: boolean }> {
  return window.zavorthDesktop.api<{ ok: boolean }>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/env',
    method: 'PUT',
    body: { key, value }
  })
}

export function deleteEnvVar(key: string, profile?: ProfileScope): Promise<{ ok: boolean }> {
  return window.zavorthDesktop.api<{ ok: boolean }>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/env',
    method: 'DELETE',
    body: { key }
  })
}

export function revealEnvVar(key: string, profile?: ProfileScope): Promise<{ key: string; value: string }> {
  return window.zavorthDesktop.api<{ key: string; value: string }>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/env/reveal',
    method: 'POST',
    body: { key }
  })
}

export function validateProviderCredential(
  key: string,
  value: string,
  apiKey?: string
): Promise<{ ok: boolean; reachable: boolean; message: string; models?: string[] }> {
  return zavorthClient<{ ok: boolean; reachable: boolean; message: string; models?: string[] }>({
    ...profileScoped(),
    path: '/api/providers/validate',
    method: 'POST',
    body: { key, value, api_key: apiKey ?? '' }
  })
}

export function getCustomEndpoints(): Promise<CustomEndpointsResponse> {
  return zavorthClient<CustomEndpointsResponse>({
    ...profileScoped(),
    path: '/api/providers/custom-endpoints'
  })
}

export function saveCustomEndpoint(endpoint: CustomEndpointUpdate): Promise<CustomEndpointsResponse> {
  return zavorthClient<CustomEndpointsResponse>({
    ...profileScoped(),
    path: '/api/providers/custom-endpoints',
    method: 'POST',
    body: endpoint
  })
}

export function validateCustomEndpoint(endpoint: CustomEndpointUpdate): Promise<CustomEndpointValidationResponse> {
  return zavorthClient<CustomEndpointValidationResponse>({
    path: '/api/providers/custom-endpoints/validate',
    method: 'POST',
    body: endpoint
  })
}

export function activateCustomEndpoint(id: string): Promise<{ ok: boolean; provider: string; model: string }> {
  return zavorthClient<{ ok: boolean; provider: string; model: string }>({
    ...profileScoped(),
    path: `/api/providers/custom-endpoints/${encodeURIComponent(id)}/activate`,
    method: 'POST'
  })
}

export function deleteCustomEndpoint(id: string): Promise<CustomEndpointsResponse> {
  return zavorthClient<CustomEndpointsResponse>({
    ...profileScoped(),
    path: `/api/providers/custom-endpoints/${encodeURIComponent(id)}`,
    method: 'DELETE'
  })
}

export function listOAuthProviders(profile?: null | string): Promise<OAuthProvidersResponse> {
  return zavorthClient<OAuthProvidersResponse>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: '/api/providers/oauth'
  })
}

export function disconnectOAuthProvider(
  providerId: string,
  profile?: null | string
): Promise<{ ok: boolean; provider: string }> {
  return zavorthClient<{ ok: boolean; provider: string }>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: `/api/providers/oauth/${encodeURIComponent(providerId)}`,
    method: 'DELETE'
  })
}

export function startOAuthLogin(providerId: string, profile?: ProfileScope): Promise<OAuthStartResponse> {
  return window.zavorthDesktop.api<OAuthStartResponse>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: `/api/providers/oauth/${encodeURIComponent(providerId)}/start`,
    method: 'POST',
    body: {}
  })
}

export function submitOAuthCode(
  providerId: string,
  sessionId: string,
  code: string,
  profile?: null | string
): Promise<OAuthSubmitResponse> {
  return zavorthClient<OAuthSubmitResponse>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: `/api/providers/oauth/${encodeURIComponent(providerId)}/submit`,
    method: 'POST',
    body: { session_id: sessionId, code }
  })
}

export function pollOAuthSession(
  providerId: string,
  sessionId: string,
  profile?: ProfileScope
): Promise<OAuthPollResponse> {
  return window.zavorthDesktop.api<OAuthPollResponse>({
    ...capabilityScoped(profile),
    ...scopedDialPriority(profile),
    path: `/api/providers/oauth/${encodeURIComponent(providerId)}/poll/${encodeURIComponent(sessionId)}`
  })
}

export function cancelOAuthSession(sessionId: string, profile?: null | string): Promise<{ ok: boolean }> {
  return zavorthClient<{ ok: boolean }>({
    ...profileScoped(profile),
    ...scopedDialPriority(profile),
    path: `/api/providers/oauth/sessions/${encodeURIComponent(sessionId)}`,
    method: 'DELETE'
  })
}

export const getHermesConfig = getZavorthConfig
export const getHermesConfigRecord = getZavorthConfigRecord
export const getHermesConfigDefaults = getZavorthConfigDefaults
export const getHermesConfigSchema = getZavorthConfigSchema
export const saveHermesConfig = saveZavorthConfig
export const saveHermesConfigRecord = saveZavorthConfigRecord
