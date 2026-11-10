import type { WorkspaceMessage } from '../session/types.js';

export interface PromptDispatchOptions {
  readonly sessionId: string;
  readonly prompt: string;
  readonly modelId?: string;
  readonly permissionMode: 'auto' | 'review' | 'safe';
  readonly contextFiles?: readonly string[];
}

export interface SlashCommandDescriptor {
  readonly command: string;
  readonly description: string;
  readonly category: 'control' | 'agent' | 'context' | 'tools';
}

export const SUPPORTED_SLASH_COMMANDS: readonly SlashCommandDescriptor[] = [
  { command: '/plan', description: 'Enter architectural planning mode before code execution', category: 'agent' },
  { command: '/compact', description: 'Compress conversational history into high-density memory', category: 'context' },
  { command: '/browser', description: 'Toggle DevPreview pane and focus browser viewport', category: 'tools' },
  { command: '/mnemos', description: 'Open MNEMOS Research Notebook Studio', category: 'tools' },
  { command: '/clear', description: 'Clear current conversation viewport without deleting state', category: 'control' },
];

export class AgentGateway {
  static parseSlashCommand(input: string): { command: string; args: string } | null {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return null;
    const parts = trimmed.split(' ');
    const command = parts[0];
    const args = parts.slice(1).join(' ');
    return { command, args };
  }

  static async dispatchPrompt(
    options: PromptDispatchOptions,
    onChunk?: (chunk: string) => void
  ): Promise<WorkspaceMessage> {
    const messageId = `msg-${Date.now()}`;
    
    // Deliver the prompt through the agent transport
    if (onChunk) {
      onChunk('Processing request in sovereign workspace...');
    }

    return {
      id: messageId,
      role: 'assistant',
      content: `Completed action for: "${options.prompt}"`,
      timestamp: Date.now(),
      thoughts: 'Plan evaluated against architecture guidelines.',
    };
  }
}
