import { ToolRegistry } from '../src/domain/ecosystem/tools/ToolRegistry.ts.js';
import { UnifiedSearchTool } from '../src/domain/ecosystem/tools/UnifiedSearchTool.ts.js';
import { DeepSearchTool } from '../src/domain/ecosystem/tools/DeepSearchTool.ts.js';
import { CreateFileTool } from '../src/domain/ecosystem/tools/CreateFileTool.ts.js';
import { ReadFileTool } from '../src/domain/ecosystem/tools/ReadFileTool.ts.js';
import { ListDirectoryTool } from '../src/domain/ecosystem/tools/ListDirectoryTool.ts.js';
import { DateTimeTool } from '../src/domain/ecosystem/tools/DateTimeTool.ts.js';
import { RemoteShellTool } from '../src/domain/ecosystem/tools/RemoteShellTool.ts.js';
import { QueryExternalAiTool } from '../src/domain/ecosystem/tools/QueryExternalAiTool.ts.js';
import { SandboxExecutionTool } from '../src/domain/ecosystem/tools/SandboxExecutionTool.ts.js';
import { Mem0Tool } from '../src/domain/ecosystem/tools/Mem0Tool.ts.js';
import { DesktopAutomationTool } from '../src/domain/ecosystem/tools/DesktopAutomationTool.ts.js';
import { ZavorthPackageManagementTool } from '../src/domain/ecosystem/tools/ZavorthPackageManagementTool.ts.js';
import { ZavorthMcpServer } from '../src/domain/ecosystem/mcp/ZavorthMcpServer.ts.js';
import { McpToolPolicy } from '../src/domain/ecosystem/mcp/McpToolPolicy.ts.js';
import { ToolExecutor } from '../src/domain/execution/infrastructure/executors/ToolExecutor.ts.js';
import { LogRepository } from '../src/shared/infrastructure/storage/LogRepository.js';

function redirectConsoleToStderrForMcpStdio() {
  console.log = (...args: unknown[]) => console.error(...args);
  console.info = (...args: unknown[]) => console.error(...args);
}

async function bootstrapMcpServer() {
  redirectConsoleToStderrForMcpStdio();
  console.error('[BOOT] Initializing Zavorth Universal MCP Server...');

  const toolRegistry = new ToolRegistry();
  toolRegistry.register(new UnifiedSearchTool());
  toolRegistry.register(new DeepSearchTool());
  toolRegistry.register(new CreateFileTool());
  toolRegistry.register(new ReadFileTool());
  toolRegistry.register(new ListDirectoryTool());
  toolRegistry.register(new DateTimeTool());
  toolRegistry.register(new RemoteShellTool());
  toolRegistry.register(new QueryExternalAiTool());
  toolRegistry.register(new SandboxExecutionTool());
  toolRegistry.register(new Mem0Tool());
  toolRegistry.register(new DesktopAutomationTool());
  toolRegistry.register(new ZavorthPackageManagementTool());

  console.error(`[BOOT] Registered ${toolRegistry.getAllTools().length} tools into the registry.`);

  const toolPolicy = McpToolPolicy.fromEnv();
  console.error(`[BOOT] MCP security profile: ${toolPolicy.profile}`);
  const logRepository = new LogRepository();
  await logRepository.init();
  const toolExecutor = new ToolExecutor(toolRegistry, logRepository);

  const server = new ZavorthMcpServer(toolRegistry, { toolPolicy, toolExecutor });

  await server.start();

  console.error('[BOOT] Zavorth Universal MCP Server is now listening on stdio.');
}

bootstrapMcpServer().catch((err) => {
  console.error('[FATAL] Zavorth MCP Server encountered a fatal error:', err);
  process.exit(1);
});
