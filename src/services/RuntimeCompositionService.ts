import { config } from '../config/index.js';
import type { ToolExecutor } from '../domain/execution/infrastructure/executors/ToolExecutor.js';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { GraphRuntimeService } from '../domain/memory/graph/GraphRuntimeService.js';
import { LlmRuntimeService } from '../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { MemoryRuntimeService } from '../domain/memory/infrastructure/persistence/MemoryRuntimeService.js';
import { SandboxExecutionService } from './SandboxExecutionService.js';
import { TelemetryRuntimeService } from '../domain/governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import { ToolRuntimeService } from '../domain/ecosystem/tools/tools/ToolRuntimeService.js';

type RuntimeCompositionOptions = {
  toolRegistry?: ToolRegistry;
  toolExecutor?: ToolExecutor;
  toolRuntime?: ToolRuntimeService;
  telemetryRuntime?: TelemetryRuntimeService;
  llmRuntime?: LlmRuntimeService;
};

export class RuntimeCompositionService {
  private llmRuntime: LlmRuntimeService | null = null;
  private graphRuntime: GraphRuntimeService | null = null;
  private memoryRuntime: MemoryRuntimeService | null = null;
  private telemetryRuntime: TelemetryRuntimeService | null = null;
  private toolRuntime: ToolRuntimeService | null = null;
  private sandboxRuntime: SandboxExecutionService | null = null;

  constructor(private readonly options: RuntimeCompositionOptions = {}) {}

  public getLlmRuntime(): LlmRuntimeService {
    if (!this.llmRuntime) {
      this.llmRuntime = this.options.llmRuntime || getRuntimeCompositionRoot('service').getLlmRuntimeService();
    }

    return this.llmRuntime;
  }

  public getGraphRuntime(): GraphRuntimeService {
    if (!this.graphRuntime) {
      this.graphRuntime = new GraphRuntimeService({
        llmRuntime: this.getLlmRuntime(),
        toolRuntime: this.getToolRuntime(),
        maxIterations: config.maxIterations,
        maxToolRounds: config.graphMaxToolRounds,
        telemetryRuntime: this.getTelemetryRuntime(),
      });
    }

    return this.graphRuntime;
  }

  public getToolRuntime(): ToolRuntimeService {
    if (!this.toolRuntime) {
      this.toolRuntime =
        this.options.toolRuntime ||
        new ToolRuntimeService(this.options.toolRegistry, this.options.toolExecutor);
    }

    return this.toolRuntime;
  }

  public getMemoryRuntime(): MemoryRuntimeService {
    if (!this.memoryRuntime) {
      this.memoryRuntime = new MemoryRuntimeService();
    }

    return this.memoryRuntime;
  }

  public getTelemetryRuntime(): TelemetryRuntimeService {
    if (!this.telemetryRuntime) {
      this.telemetryRuntime = this.options.telemetryRuntime || new TelemetryRuntimeService();
    }

    return this.telemetryRuntime;
  }

  public getSandboxRuntime(): SandboxExecutionService {
    if (!this.sandboxRuntime) {
      this.sandboxRuntime = new SandboxExecutionService();
    }

    return this.sandboxRuntime;
  }
}
