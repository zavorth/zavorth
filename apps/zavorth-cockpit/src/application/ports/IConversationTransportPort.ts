import { MessageTurn } from '../../domain/conversation/MessageTurn';
import { SessionDirectory } from '../../domain/conversation/SessionDirectory';

export interface SubmitTurnRequest {
  readonly sessionId: string;
  readonly prompt: string;
  readonly modelId: string;
  readonly securityClearance: string;
}

export interface IConversationTransportPort {
  listSessions(): Promise<SessionDirectory>;
  loadSessionTurns(sessionId: string): Promise<readonly MessageTurn[]>;
  submitTurn(
    request: SubmitTurnRequest,
    onChunk: (chunk: string) => void,
    onToolExecution?: (tool: string, status: string) => void,
  ): Promise<MessageTurn>;
  configureModelAccount(modelId: string, apiKey: string): Promise<boolean>;
}
