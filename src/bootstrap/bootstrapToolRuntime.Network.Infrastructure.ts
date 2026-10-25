import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthContainerManagerTool } from '../domain/ecosystem/tools/ZavorthContainerManagerTool.js';
import { ZavorthDatabaseAdminTool } from '../domain/ecosystem/tools/ZavorthDatabaseAdminTool.js';
import { ZavorthFileSystemAdvancedTool } from '../domain/ecosystem/tools/ZavorthFileSystemAdvancedTool.js';
import { ZavorthNetworkDiagnosticsTool } from '../domain/ecosystem/tools/ZavorthNetworkDiagnosticsTool.js';
import { ZavorthSecurityScannerTool } from '../domain/ecosystem/tools/ZavorthSecurityScannerTool.js';
import { ZavorthCloudStorageTool } from '../domain/ecosystem/tools/ZavorthCloudStorageTool.js';
import { ZavorthNotificationTool } from '../domain/ecosystem/tools/ZavorthNotificationTool.js';
import { ZavorthApiBuilderTool } from '../domain/ecosystem/tools/ZavorthApiBuilderTool.js';
import { ZavorthTerminalBackendsTool } from '../domain/ecosystem/tools/ZavorthTerminalBackendsTool.js';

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
