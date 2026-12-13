import { XSearchTool } from '../domain/ecosystem/tools/XSearchTool.js';
import { XReadPostTool } from '../domain/ecosystem/tools/XReadPostTool.js';
import { XUserPostsTool } from '../domain/ecosystem/tools/XUserPostsTool.js';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { UnifiedSearchTool } from '../domain/ecosystem/tools/UnifiedSearchTool.js';
import { DeepSearchTool } from '../domain/ecosystem/tools/DeepSearchTool.js';
import { CreateFileTool } from '../domain/ecosystem/tools/CreateFileTool.js';
import { ReadFileTool } from '../domain/ecosystem/tools/ReadFileTool.js';
import { ListDirectoryTool } from '../domain/ecosystem/tools/ListDirectoryTool.js';
import {
  HashlineFileEditorTool,
  HostCommandProposeTool,
  HostCommandRunTool,
  PtySessionProposeTool,
  PtyTerminateTool,
  PtyWriteTool,
  WorkspaceApplyPatchTool,
  WorkspaceCommandProposeTool,
  WorkspaceCommandRunTool,
  WorkspaceEditTool,
  WorkspaceListTool,
  WorkspaceReadTool,
  WorkspaceTaskMandateProposeTool,
  WorkspaceWriteTool,
  WorkspaceMoveTool,
} from '../domain/ecosystem/tools/workspace/index.js';

/**
 * Filesystem, shell and terminal tools. Everything here either touches the
 * workspace, proposes a host command, or drives a pseudo-terminal.
 */
export function registerCoreWorkspaceTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new UnifiedSearchTool());
  toolRegistry.register(new DeepSearchTool());
  // X (Twitter) research hands — read-only, sharing the channel's bearer seam.
  toolRegistry.register(new XSearchTool());
  toolRegistry.register(new XReadPostTool());
  toolRegistry.register(new XUserPostsTool());
  toolRegistry.register(new CreateFileTool());
  toolRegistry.register(new ReadFileTool());
  toolRegistry.register(new ListDirectoryTool());
  toolRegistry.register(new WorkspaceReadTool());
  toolRegistry.register(new WorkspaceListTool());
  toolRegistry.register(new WorkspaceWriteTool());
  toolRegistry.register(new WorkspaceMoveTool());
  toolRegistry.register(new WorkspaceEditTool());
  toolRegistry.register(new WorkspaceApplyPatchTool());
  toolRegistry.register(new HashlineFileEditorTool());
  toolRegistry.register(new WorkspaceCommandProposeTool());
  toolRegistry.register(new WorkspaceCommandRunTool());
  toolRegistry.register(new WorkspaceTaskMandateProposeTool());
  toolRegistry.register(new HostCommandProposeTool());
  toolRegistry.register(new HostCommandRunTool());
  toolRegistry.register(new PtySessionProposeTool());
  toolRegistry.register(new PtyWriteTool());
  toolRegistry.register(new PtyTerminateTool());
}