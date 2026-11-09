/**
 * Zavorth Desktop Sovereign Domain Entrypoint (DDD).
 *
 * Exposes canonical domain API clients, runtime helpers, types, and DDD bounded contexts.
 */

export {
  getApiRequestConnection,
  getApiRequestProfile,
  zavorthApi,
  ZavorthGateway,
  profileScopeKey,
  PROMPT_SUBMIT_REQUEST_TIMEOUT_MS,
  setApiRequestConnection,
  setApiRequestProfile,
  STARTUP_REQUEST_TIMEOUT_MS,
  zavorthClient,
  ZavorthGatewayClient
} from './api/client'
export type { ProfileScope } from './api/client'
export * from './api/config'
export * from './api/cron'
export * from './api/local-models'
export * from './api/mcp'
export * from './api/messaging'
export * from './api/models'
export * from './api/plugins'
export * from './api/profiles'
export * from './api/sessions'
export * from './api/skills'
export * from './api/system'
export * from './api/toolsets'
export * from './api/usage-activity'
export * from './api/lifecycle-activity'

export * from './types/zavorth'

export * as Domain from './domain'
export * as Application from './application'
export * as Infrastructure from './infrastructure'
export * as Presentation from './presentation'
