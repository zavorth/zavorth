/**
 * CLI surface helpers facade.
 *
 * Strict re-export surface over the focused surface-helper modules:
 *   - `surface-helpers/CliSurfaceHelperTypes.ts`   - public snapshot contracts
 *   - `surface-helpers/CliHelpPages.ts`            - guided + public help pages
 *   - `surface-helpers/CliChatSurfaceFormat.ts`    - chat welcome, context, gateway
 *   - `surface-helpers/CliPlaneSnapshotFormat.ts`  - memory/learning/platform renderers
 *
 * The public surface is pinned with explicit re-exports so any accidental
 * removal is a compile error, and consumers keep importing from this path.
 */

// Required daily commands:
// zavorth setup, zavorth start, zavorth open, zavorth ready, zavorth status
// zavorth chat, zavorth doctor, zavorth providers, zavorth channels
// zavorth skills, zavorth review, zavorth trust
// /zavorthControl
// Open ZavorthControl.

export type {
  CliHelpSnapshot,
  CliHelpTopic,
  CliHelpPage,
  CliContextSnapshot,
  CliChatWelcomeSnapshot,
  CliDomainsSnapshot,
  CliStatusSnapshot,
} from './surface-helpers/CliSurfaceHelperTypes.js';

export {
  resolveCliHelpTopic,
  buildCliHelpSnapshot,
  formatCliHelp,
} from './surface-helpers/CliHelpPages.js';

export {
  buildCliChatWelcomeSnapshot,
  formatCliChatWelcome,
  buildCliContextSnapshot,
  formatCliContextSnapshot,
  formatGatewaySnapshot,
} from './surface-helpers/CliChatSurfaceFormat.js';

export {
  formatMemoryPlaneSnapshot,
  formatLearningSnapshot,
  formatLearningMetricsSnapshot,
  formatLearningActionExecution,
  formatLayeredMemoryStatus,
  formatLayeredMemorySearch,
  formatLayeredMemoryProcedures,
  formatPlatformSnapshot,
  formatPlatformSyncResult,
  formatLayeredMemoryMetrics,
} from './surface-helpers/CliPlaneSnapshotFormat.js';
