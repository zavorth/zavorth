import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthStealthBrowseTool } from '../domain/ecosystem/tools/ZavorthStealthBrowseTool.js';
import { ZavorthChannelSendTool } from '../domain/ecosystem/tools/ZavorthChannelSendTool.js';
import { ZavorthDocumentExtractorTool } from '../domain/ecosystem/tools/ZavorthDocumentExtractorTool.js';
import { DocumentGenerateTool } from '../domain/ecosystem/tools/DocumentGenerateTool.js';
import { WikiTool } from '../domain/ecosystem/tools/WikiTool.js';
import { LocalVisionInspectTool } from '../domain/ecosystem/tools/LocalVisionInspectTool.js';
import { DesktopIslandControlTool } from '../domain/ecosystem/tools/DesktopIslandControlTool.js';
import { ZavorthReceiptSearchTool } from '../domain/ecosystem/tools/ZavorthReceiptSearchTool.js';
import { ZavorthPolicyEnforcerTool } from '../domain/ecosystem/tools/ZavorthPolicyEnforcerTool.js';
import { ZavorthApiClientTool } from '../domain/ecosystem/tools/ZavorthApiClientTool.js';
import { WebFirecrawlTool } from '../domain/ecosystem/search/WebFirecrawlTool.js';
import { SearchSearXNGTool } from '../domain/ecosystem/search/SearchSearXNGTool.js';
import { EpistemicWebExtractTool } from '../domain/ecosystem/tools/EpistemicWebExtractTool.js';

export function registerNetworkWebTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthStealthBrowseTool());
  toolRegistry.register(new ZavorthChannelSendTool());
  toolRegistry.register(new ZavorthDocumentExtractorTool());
  toolRegistry.register(new DocumentGenerateTool());
  toolRegistry.register(new WikiTool());
  toolRegistry.register(new LocalVisionInspectTool());
  toolRegistry.register(new DesktopIslandControlTool());
  toolRegistry.register(new ZavorthReceiptSearchTool());
  toolRegistry.register(new ZavorthPolicyEnforcerTool());
  toolRegistry.register(new ZavorthApiClientTool());
  toolRegistry.register(new WebFirecrawlTool());
  toolRegistry.register(new SearchSearXNGTool());
  toolRegistry.register(new EpistemicWebExtractTool());
}
