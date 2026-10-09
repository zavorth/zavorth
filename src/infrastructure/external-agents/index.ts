/**
 * Temporary forwarder barrel. The implementation moved to
 * src/shared/infrastructure/external-agents/index.ts (M9 shared kernel
 * extraction); this path keeps every existing importer working until M13
 * demolishes the forwarder. The named re-exports preserve the tracked
 * public surface of this barrel.
 */
export {
  AcpTransportProbe,
  CliTransportProbe,
  HttpTransportProbe,
  McpTransportProbe,
  UnifiedReceiptMapper,
  isLoopbackOrPrivateHostname,
  isWindows,
  readBodyCapped,
  withProbeTimeout,
} from '../../shared/infrastructure/external-agents/index.js';
