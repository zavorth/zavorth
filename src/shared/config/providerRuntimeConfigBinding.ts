/**
 * Compile-time binding between the concrete runtime config and the port the
 * guarded domain tier reads. The assignment below IS the drift check: if the
 * config shape changes and the port does not, tsc fails here.
 */
import { config, loadZavorthYaml } from './index.js';
import { getProviderSettings } from './sections/providerConfig.js';
import type {
  ProviderRuntimeConfigPort,
  ZavorthProviderRuntimeSettings,
  ZavorthYamlRuntimeConfigSlice,
} from '../../domain/providers/domain/ports/ProviderRuntimeConfigPort.js';

export const providerRuntimeConfigPort: ProviderRuntimeConfigPort = config;

// Drift checks for the lazily-required module-level config functions the port
// exposes (`readZavorthYamlRuntimeConfig` / `readZavorthProviderRuntimeSettings`).
const zavorthYamlLoaderBinding: (projectRoot?: string) => ZavorthYamlRuntimeConfigSlice = loadZavorthYaml;
const providerSettingsResolverBinding: (
  providerId: string,
  env?: NodeJS.ProcessEnv,
) => ZavorthProviderRuntimeSettings = getProviderSettings;

export const zavorthYamlLoader = zavorthYamlLoaderBinding;
export const providerSettingsResolver = providerSettingsResolverBinding;