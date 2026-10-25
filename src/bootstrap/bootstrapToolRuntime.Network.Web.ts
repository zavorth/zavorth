import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthStealthBrowseTool } from '../tools/ZavorthStealthBrowseTool.js';
import { ZavorthChannelSendTool } from '../tools/ZavorthChannelSendTool.js';
import { ZavorthDocumentExtractorTool } from '../tools/ZavorthDocumentExtractorTool.js';
import { ZavorthReceiptSearchTool } from '../tools/ZavorthReceiptSearchTool.js';
import { ZavorthPolicyEnforcerTool } from '../tools/ZavorthPolicyEnforcerTool.js';
import { ZavorthApiClientTool } from '../tools/ZavorthApiClientTool.js';
import { WebFirecrawlTool } from '../domain/ecosystem/search/WebFirecrawlTool.js';
import { SearchSearXNGTool } from '../domain/ecosystem/search/SearchSearXNGTool.js';

export function registerNetworkWebTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthStealthBrowseTool());
  toolRegistry.register(new ZavorthChannelSendTool());
  toolRegistry.register(new ZavorthDocumentExtractorTool());
  toolRegistry.register(new ZavorthReceiptSearchTool());
  toolRegistry.register(new ZavorthPolicyEnforcerTool());
  toolRegistry.register(new ZavorthApiClientTool());
  toolRegistry.register(new WebFirecrawlTool());
  toolRegistry.register(new SearchSearXNGTool());
}
