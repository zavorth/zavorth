/**
 * Compile-time binding between the concrete runtime config and the port the
 * guarded domain tier reads. The assignment below IS the drift check: if the
 * config shape changes and the port does not, tsc fails here.
 */
import { config } from './index.js';
import type { ProviderRuntimeConfigPort } from '../contracts/runtime/ProviderRuntimeConfigPort.js';

export const providerRuntimeConfigPort: ProviderRuntimeConfigPort = config;