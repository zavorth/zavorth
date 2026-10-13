/**
 * @deprecated Legacy root path kept for strangler compatibility until M13.
 */
export type { ModelInfo, ModelCatalog, VisionCapabilitySource, VisionQuery, VisionResolution, ModelCapabilitiesSourceDeps } from '../../domain/providers/infrastructure/catalog/index.js';
export { StaticCatalog, FetchCatalog, registerCatalog, getCatalog, listCatalogs, resolveVisionSync, resolveVisionWithOptionalLive, setLiveVisionDepsForTests } from '../../domain/providers/infrastructure/catalog/index.js';
