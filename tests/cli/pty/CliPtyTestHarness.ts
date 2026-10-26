import { stripCliAnsi } from '../../../src/presentation/cli/ZavorthCliVisualTheme.js';
import type { CliWriter } from '../../../src/presentation/cli/ZavorthCliContract.js';
import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import {
  createSurfaceResponse,
  type SurfaceResponse,
} from '../../../src/domain/surface/application/surface-response/SurfaceResponseContract.js';
import {
  setSharedCentralRuntime,
  dispatchTerminalTurn,
} from '../../../src/presentation/cli/chat/ZavorthChatChannelCommand.js';

export interface PtyTurnResult {
  readonly rawText: string;
  readonly cleanText: string;
  readonly surfaceResponse?: SurfaceResponse | null;
}

export class CliPtyTestHarness {
  private readonly capturedLines: string[] = [];
  private readonly capturedErrors: string[] = [];
  private centralRuntime: CentralChannelRuntimeService;

  constructor(fakeOrchestrator?: CentralAgentOrchestratorPort) {
    const orchestrator: CentralAgentOrchestratorPort = fakeOrchestrator || {
      processMessage: async (context) => {
        const text = context.text;
        if (text === 'ping') {
          return {
            text: 'pong from mock engine',
            surfaceResponse: createSurfaceResponse({
              title: 'Pty Mock Ping',
              tone: 'success',
              blocks: [{ kind: 'text', text: 'pong from mock engine' }],
            }),
          };
        }
        return {
          text: `Echo: ${text}`,
          surfaceResponse: createSurfaceResponse({
            title: 'Mock Response',
            tone: 'info',
            blocks: [{ kind: 'text', text: `Echo: ${text}` }],
          }),
        };
      },
    };

    this.centralRuntime = new CentralChannelRuntimeService({ orchestrator });
    setSharedCentralRuntime(this.centralRuntime);
  }

  public getWriter(): CliWriter {
    return {
      line: (text: string) => {
        this.capturedLines.push(text);
      },
      error: (text: string) => {
        this.capturedErrors.push(text);
      },
    };
  }

  public async sendTurn(sessionId: string, input: string): Promise<PtyTurnResult> {
    const dispatchResult = await dispatchTerminalTurn(this.centralRuntime, sessionId, input);
    const raw = dispatchResult.response?.text || '';
    const clean = stripCliAnsi(raw);

    return {
      rawText: raw,
      cleanText: clean,
      surfaceResponse: dispatchResult.response?.surfaceResponse || null,
    };
  }

  public getCapturedLines(): readonly string[] {
    return this.capturedLines;
  }

  public getCleanOutput(): string {
    return stripCliAnsi(this.capturedLines.join('\n'));
  }

  public getCleanErrors(): string {
    return stripCliAnsi(this.capturedErrors.join('\n'));
  }

  public clear(): void {
    this.capturedLines.length = 0;
    this.capturedErrors.length = 0;
  }

  public teardown(): void {
    setSharedCentralRuntime(null);
  }
}
