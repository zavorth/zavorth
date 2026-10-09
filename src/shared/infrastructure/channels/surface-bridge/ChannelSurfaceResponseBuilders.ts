/**
 * Channel Surface Response Builders Bridge.
 *
 * Compatibility re-export of the surface-owned response builders and
 * renderers that channel transports still consume. The implementations stay
 * in the surface domain; this bridge lives in the free infrastructure root so
 * channel transports can reach them without a cross-domain import edge. The
 * old surface paths keep working forever (re-export contract).
 *
 * Strictly typed (Zero any) and English-First.
 */

export {
  buildOperationalSurfaceResponse,
  buildReportSurfaceResponse,
  buildRuntimeSurfaceResponse,
  buildTaskEventSurfaceResponse,
  buildWorkflowStageSurfaceResponse,
  mapBooleanReceiptStatus,
  renderPlainSurfaceResponse,
  renderTelegramSurfaceResponse,
} from '../../../../domain/surface/application/surface-response/index.js';
