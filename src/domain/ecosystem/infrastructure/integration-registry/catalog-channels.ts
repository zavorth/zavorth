import type { IntegrationManifest } from '../../../../contracts/core/IntegrationHubContract.js';
import { INTEGRATION_CHANNEL_MANIFESTS } from './IntegrationRegistryCatalogChannels.js';

export const CHANNEL_MANIFESTS: IntegrationManifest[] = [
  ...INTEGRATION_CHANNEL_MANIFESTS,
];
