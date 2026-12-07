import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import {
  MemoryLifecycleTool,
  ProviderLatencyTool,
  SystemAuditTool,
  SystemBackupTool,
  SystemTelemetryTool,
} from '../domain/ecosystem/tools/OperationalChatTools.js';
import {
  DomainMemoryLifecycleAdapter,
  JournalSystemAuditAdapter,
  NodeSystemHealthAdapter,
  RadarProviderLatencyAdapter,
  RepositoryLogReaderAdapter,
  UnifiedBackupAdapter,
} from '../infrastructure/ecosystem/OperationalToolAdapters.js';
import type { OperationsHealthService } from '../domain/observability/application/OperationsHealthService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { config as runtimeConfig } from '../shared/config/index.js';

export interface OperationalToolsWiringOptions {
  readonly logRepo?: LogRepository;
  readonly opsHealthService?: OperationsHealthService;
  readonly projectRoot?: string;
}

/**
 * Registers Phase 1 chat-first operational tools backed by agnostic ports
 * and real infrastructure adapters (zero simulated data).
 */
export function registerOperationalChatTools(
  toolRegistry: ToolRegistry,
  options: OperationalToolsWiringOptions = {},
): void {
  const projectRoot = options.projectRoot ?? runtimeConfig.projectRoot ?? process.cwd();

  toolRegistry.register(new SystemTelemetryTool(new NodeSystemHealthAdapter(options.opsHealthService)));
  toolRegistry.register(new ProviderLatencyTool(new RadarProviderLatencyAdapter()));
  toolRegistry.register(
    new SystemBackupTool(
      new UnifiedBackupAdapter({
        defaultSourceDir: projectRoot,
      }),
    ),
  );
  toolRegistry.register(
    new MemoryLifecycleTool(
      new DomainMemoryLifecycleAdapter({
        projectRoot,
      }),
    ),
  );
  toolRegistry.register(
    new SystemAuditTool(
      new JournalSystemAuditAdapter({ projectRoot }),
      new RepositoryLogReaderAdapter({ logRepo: options.logRepo }),
    ),
  );
}
