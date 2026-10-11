/**
 * Surface adapters barrel — universal translation layer between internal
 * agent-run runtime events and wire protocols (AG-UI 1.0, Vercel AI SDK).
 */

export type {
  AgentRunRuntimeEvent,
  ISurfaceAdapter,
  JsonPatchOperation,
  OutputProtocol,
  SurfaceAdapterCapabilities,
  SurfacePayload,
} from './ISurfaceAdapter.js';
export {
  InternalRunEventTypes,
  RuntimeEventAliases,
  firstString,
  firstValue,
  normalizeInternalEventType,
  omitOptionalNulls,
} from './ISurfaceAdapter.js';
export { AGUIAdapter, AguiEventTypes } from './AGUIAdapter.js';
export { VERCEL_INTERRUPT_TOOL_NAME, VercelAIAdapter, VercelStreamPrefixes } from './VercelAIAdapter.js';
export type {
  EventBusEnvelope,
  ListenerStyleEventBus,
  ReplayConnection,
  ReplayConnectionOptions,
  ReplayableEventBus,
  RuntimeEventBusSubscriber,
  SurfaceSink,
} from './SurfaceAdapterRegistry.js';
export { SurfaceAdapterRegistry } from './SurfaceAdapterRegistry.js';
