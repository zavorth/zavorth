export interface PtyOutputChunk {
  readonly seq: number;
  readonly data: string;
}

export interface PtyWriteReceipt {
  readonly accepted: boolean;
}

export type TerminalSessionStatus = 'disconnected' | 'connecting' | 'live' | 'closed' | 'error';

export interface PtyTransportPort {
  fetchOutput(sessionId: string, afterSeq: number): Promise<readonly PtyOutputChunk[]>;
  writeInput(sessionId: string, text: string): Promise<PtyWriteReceipt>;
}

export interface TerminalSessionSnapshot {
  readonly sessionId: string;
  readonly status: TerminalSessionStatus;
  readonly lastSeq: number;
  readonly lineCount: number;
  readonly error: string | null;
}
