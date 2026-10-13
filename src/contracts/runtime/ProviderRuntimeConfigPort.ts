/**
 * @deprecated Legacy contract path kept for strangler compatibility until M13.
 * The port now lives in src/domain/providers/domain/ports/ProviderRuntimeConfigPort.ts.
 */
export {
  ProviderRuntimeConfigUnavailableError,
  readProviderRuntimeConfig,
  readProviderRuntimeModel,
  readZavorthYamlRuntimeConfig,
  readZavorthProviderRuntimeSettings,
} from '../../domain/providers/domain/ports/ProviderRuntimeConfigPort.js';
export type {
  ProviderRuntimeConfigPort,
  ZavorthYamlRuntimeConfigSlice,
  ZavorthProviderRuntimeSettings,
} from '../../domain/providers/domain/ports/ProviderRuntimeConfigPort.js';
