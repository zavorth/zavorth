import { ToolRegistry } from '../src/domain/ecosystem/tools/ToolRegistry.js';
import { UnifiedSearchTool } from '../src/domain/ecosystem/tools/UnifiedSearchTool.js';
import { DeepSearchTool } from '../src/domain/ecosystem/tools/DeepSearchTool.js';
import { CreateFileTool } from '../src/domain/ecosystem/tools/CreateFileTool.js';
import { ReadFileTool } from '../src/domain/ecosystem/tools/ReadFileTool.js';
import { ListDirectoryTool } from '../src/domain/ecosystem/tools/ListDirectoryTool.js';
import { DateTimeTool } from '../src/domain/ecosystem/tools/DateTimeTool.js';
import { RemoteShellTool } from '../src/domain/ecosystem/tools/RemoteShellTool.js';
import { QueryExternalAiTool } from '../src/domain/ecosystem/tools/QueryExternalAiTool.js';
import { SandboxExecutionTool } from '../src/domain/ecosystem/tools/SandboxExecutionTool.js';
import { Mem0Tool } from '../src/domain/ecosystem/tools/Mem0Tool.js';
import { DesktopAutomationTool } from '../src/domain/ecosystem/tools/DesktopAutomationTool.js';
import { ZavorthPackageManagementTool } from '../src/domain/ecosystem/tools/ZavorthPackageManagementTool.js';
import { ZavorthMcpServer } from '../src/domain/ecosystem/mcp/ZavorthMcpServer.js';
import { McpToolPolicy } from '../src/domain/ecosystem/mcp/McpToolPolicy.js';
import { ToolExecutor } from '../src/domain/execution/infrastructure/executors/ToolExecutor.js';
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
