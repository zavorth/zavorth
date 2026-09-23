export type { ModelInfo, ModelCatalog } from './types.js';
export { StaticCatalog } from './StaticCatalog.js';
export { FetchCatalog } from './FetchCatalog.js';
export { registerCatalog, getCatalog, listCatalogs } from './Registry.js';
export {
  resolveVisionSync,
  resolveVisionWithOptionalLive,
  setLiveVisionDepsForTests,
} from './ModelCapabilitiesSource.js';
export type {
  VisionCapabilitySource,
  VisionQuery,
  VisionResolution,
  ModelCapabilitiesSourceDeps,
} from './ModelCapabilitiesSource.js';
