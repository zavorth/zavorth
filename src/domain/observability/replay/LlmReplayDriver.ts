import fs from 'node:fs/promises';

import { SessionSnapshotRecorder } from './SessionSnapshotRecorder.js';
import type {
  ChatMessage,
  ILlmReplayDriver,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  SanitizedSessionSnapshot,
  SessionSnapshotTurn,
  ToolDefinition,
} from '../../shared/ports/executionPorts.js';

export type ReplayMatchMode = 'sequential' | 'user-tail' | 'strict-message-count';

export interface LlmReplayDriverOptions {
  matchMode?: ReplayMatchMode;
  streamChunkChars?: number;
}

export class ReplayExhaustedError extends Error {
  constructor(sessionId: string, consumedTurns: number) {
    super(
      `Replay driver exhausted for session "${sessionId}" after ${consumedTurns} recorded turn(s).`,
    );
    this.name = 'ReplayExhaustedError';
  }
}

export class ReplayMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplayMismatchError';
  }
}

function cloneResponse(response: LlmResponse): LlmResponse {
  return JSON.parse(JSON.stringify(response)) as LlmResponse;
}

function findLastUserMessageContent(messages: readonly ChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user') {
      return messages[i]?.content ?? '';
    }
  }
  return null;
}

function validateTurnCompatibility(
  turn: SessionSnapshotTurn,
  messages: ChatMessage[],
  matchMode: ReplayMatchMode,
): void {
  if (matchMode === 'sequential') {
    return;
  }
  if (matchMode === 'strict-message-count' && messages.length !== turn.requestMessages.length) {
    throw new ReplayMismatchError(
      `Replay turn ${turn.turnIndex} expected ${turn.requestMessages.length} message(s), received ${messages.length}.`,
    );
  }
  const expectedUserTail = findLastUserMessageContent(turn.requestMessages);
  const actualUserTail = findLastUserMessageContent(messages);
  if (expectedUserTail !== actualUserTail) {
    throw new ReplayMismatchError(
      `Replay turn ${turn.turnIndex} user prompt mismatch: expected "${expectedUserTail ?? ''}", received "${actualUserTail ?? ''}".`,
    );
  }
}

/**
 * Deterministic offline ILlmProvider backed by a sanitized SessionSnapshot.
 * Enables multi-turn integration tests in CI without live provider credentials.
 */
export class LlmReplayDriver implements ILlmReplayDriver {
  public readonly name = 'replay-driver';
  private readonly snapshot: SanitizedSessionSnapshot;
  private readonly matchMode: ReplayMatchMode;
  private readonly streamChunkChars: number;
  private cursor = 0;

  constructor(
    snapshotOrJson: SanitizedSessionSnapshot | string,
    options: LlmReplayDriverOptions = {},
  ) {
    this.snapshot =
      typeof snapshotOrJson === 'string'
        ? SessionSnapshotRecorder.parseSnapshot(snapshotOrJson)
        : SessionSnapshotRecorder.validateSnapshot(snapshotOrJson);
    this.matchMode = options.matchMode ?? 'sequential';
    this.streamChunkChars = Math.max(1, options.streamChunkChars ?? 24);
  }

  public static async loadFromFile(
    filePath: string,
    options: LlmReplayDriverOptions = {},
  ): Promise<LlmReplayDriver> {
    const raw = await fs.readFile(filePath, 'utf8');
    return new LlmReplayDriver(raw, options);
  }

  public get remainingTurns(): number {
    return Math.max(0, this.snapshot.turns.length - this.cursor);
  }

  public get currentTurnIndex(): number {
    return this.cursor;
  }

  public get sessionId(): string {
    return this.snapshot.sessionId;
  }

  public reset(): void {
    this.cursor = 0;
  }

  public async chat(
    messages: ChatMessage[],
    _tools?: ToolDefinition[],
    _options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    if (this.cursor >= this.snapshot.turns.length) {
      throw new ReplayExhaustedError(this.snapshot.sessionId, this.snapshot.turns.length);
    }

    const turn = this.snapshot.turns[this.cursor];
    if (!turn) {
      throw new ReplayExhaustedError(this.snapshot.sessionId, this.snapshot.turns.length);
    }

    validateTurnCompatibility(turn, messages, this.matchMode);
    this.cursor += 1;
    return cloneResponse(turn.response);
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const response = await this.chat(messages, tools, options);
    yield { type: 'start', chunkIndex: 0 };

    const text = response.content ?? '';
    let chunkIndex = 1;
    let accumulated = '';
    for (let offset = 0; offset < text.length; offset += this.streamChunkChars) {
      const delta = text.slice(offset, offset + this.streamChunkChars);
      accumulated += delta;
      yield {
        type: 'delta',
        delta,
        accumulated,
        chunkIndex,
      };
      chunkIndex += 1;
    }

    for (let toolIndex = 0; toolIndex < response.toolCalls.length; toolIndex += 1) {
      const call = response.toolCalls[toolIndex];
      if (!call) continue;
      yield {
        type: 'tool_call_delta',
        chunkIndex,
        toolCallDelta: {
          index: toolIndex,
          id: call.id,
          name: call.name,
          arguments: JSON.stringify(call.arguments),
        },
      };
      chunkIndex += 1;
    }

    yield {
      type: 'done',
      done: true,
      chunkIndex,
      response,
    };
  }
}
