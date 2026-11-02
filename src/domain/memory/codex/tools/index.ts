/**
 * Codex Tools Barrel & Registration
 *
 * Exports all autonomous agent meta-tools and provides helper registration.
 */

import type { ToolRegistry } from '../../../ecosystem/tools/ToolRegistry.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexQueryTool } from './CodexQueryTool.js';
import { CodexIngestTool } from './CodexIngestTool.js';
import { CodexVerifyClaimTool } from './CodexVerifyClaimTool.js';
import { CodexSynthesizeArtifactTool } from './CodexSynthesizeArtifactTool.js';
import { CodexRenderAudioTool } from './CodexRenderAudioTool.js';

export {
  CodexQueryTool,
  CodexIngestTool,
  CodexVerifyClaimTool,
  CodexSynthesizeArtifactTool,
  CodexRenderAudioTool,
};

export function createCodexTools(facade: CodexFacade) {
  return [
    new CodexQueryTool(facade),
    new CodexIngestTool(facade),
    new CodexVerifyClaimTool(facade),
    new CodexSynthesizeArtifactTool(facade),
    new CodexRenderAudioTool(facade),
  ];
}

export function registerCodexTools(toolRegistry: ToolRegistry, facade: CodexFacade): void {
  const tools = createCodexTools(facade);
  for (const tool of tools) {
    toolRegistry.register(tool);
  }
}
