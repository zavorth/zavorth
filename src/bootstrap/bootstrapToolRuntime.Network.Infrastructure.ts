import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthContainerManagerTool } from '../tools/ZavorthContainerManagerTool.js';
import { ZavorthDatabaseAdminTool } from '../tools/ZavorthDatabaseAdminTool.js';
import { ZavorthFileSystemAdvancedTool } from '../tools/ZavorthFileSystemAdvancedTool.js';
import { ZavorthNetworkDiagnosticsTool } from '../tools/ZavorthNetworkDiagnosticsTool.js';
import { ZavorthSecurityScannerTool } from '../tools/ZavorthSecurityScannerTool.js';
import { ZavorthCloudStorageTool } from '../tools/ZavorthCloudStorageTool.js';
import { ZavorthNotificationTool } from '../tools/ZavorthNotificationTool.js';
import { ZavorthApiBuilderTool } from '../tools/ZavorthApiBuilderTool.js';
import { ZavorthTerminalBackendsTool } from '../tools/ZavorthTerminalBackendsTool.js';

export function registerNetworkInfrastructureTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthContainerManagerTool());
  toolRegistry.register(new ZavorthDatabaseAdminTool());
  toolRegistry.register(new ZavorthFileSystemAdvancedTool());
  toolRegistry.register(new ZavorthNetworkDiagnosticsTool());
  toolRegistry.register(new ZavorthSecurityScannerTool());
  toolRegistry.register(new ZavorthCloudStorageTool());
  toolRegistry.register(new ZavorthNotificationTool());
  toolRegistry.register(new ZavorthApiBuilderTool());
  toolRegistry.register(new ZavorthTerminalBackendsTool());
}
