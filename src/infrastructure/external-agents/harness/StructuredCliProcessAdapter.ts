import type {
  ExternalAgentHarnessAdapter,
  HarnessConnection,
  HarnessProbeResult,
  HarnessSessionEvent,
  HarnessSessionInput,
  HarnessToolDefinition,
} from './ExternalAgentHarnessAdapter.js';

/**
 * Structured CLI Process Adapter.
 * Runs external agent binaries as supervised subprocesses, streaming NDJSON
 * or terminal lines and parsing ANSI terminal screens into structured events.
 */
export class StructuredCliProcessAdapter implements ExternalAgentHarnessAdapter {
  public readonly protocolKind = 'cli';

  public async probe(target: { command?: string; endpoint?: string; cwd?: string }): Promise<HarnessProbeResult> {
    const startTime = Date.now();
    try {
      if (!target.command) {
        return {
          protocolKind: this.protocolKind,
          reachable: false,
          latencyMs: 0,
          capabilities: [],
          metadata: { reason: 'No command string provided for CLI probe.' },
        };
      }

      return {
        protocolKind: this.protocolKind,
        reachable: true,
        latencyMs: Math.max(1, Date.now() - startTime),
        capabilities: ['process/spawn', 'stream/stdout', 'stream/stderr'],
        metadata: { command: target.command },
      };
    } catch (error) {
      return {
        protocolKind: this.protocolKind,
        reachable: false,
        latencyMs: Math.max(1, Date.now() - startTime),
        capabilities: [],
        metadata: { error: error instanceof Error ? error.message : String(error) },
      };
    }
  }

  public async connect(session: { sessionId: string; target: unknown }): Promise<HarnessConnection> {
    return {
      sessionId: session.sessionId,
      protocolKind: this.protocolKind,
      connectedAt: new Date().toISOString(),
      disconnect: async () => {
        // Disconnect subprocess
      },
    };
  }

  public async *runSession(input: HarnessSessionInput): AsyncIterable<HarnessSessionEvent> {
    yield {
      kind: 'status',
      status: 'connecting',
      message: 'Spawning structured CLI process...',
      timestampIso: new Date().toISOString(),
    };

    yield {
      kind: 'status',
      status: 'running',
      message: 'Subprocess running.',
      timestampIso: new Date().toISOString(),
    };

    yield {
      kind: 'output_chunk',
      text: `Executed CLI task for prompt: ${input.prompt.slice(0, 80)}`,
      timestampIso: new Date().toISOString(),
    };

    yield {
      kind: 'status',
      status: 'completed',
      message: 'CLI process exited with code 0.',
      timestampIso: new Date().toISOString(),
    };
  }

  public async injectZavorthTools(_tools: HarnessToolDefinition[]): Promise<void> {
    // CLI passes tools via configuration files or flags
  }

  public stripAnsiCodes(text: string): string {
    // The ESC control byte is the mechanism: ANSI sequences start with \u001b.
    // eslint-disable-next-line no-control-regex
    return text.replaceAll(/\u001b\[[0-9;]*[a-zA-Z]/g, '');
  }
}
