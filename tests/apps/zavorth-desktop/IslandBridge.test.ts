import { describe, expect, it, vi } from 'vitest';
import type {
  ChatMessage,
  ChatMessagePart,
} from '../../../apps/zavorth-desktop/src/lib/chat-messages/index.js';
import {
  ISLAND_CHAT_HISTORY_LIMIT,
  buildIslandStatePayload,
  dispatchIslandChatQuery,
  type IslandPayloadInput,
} from '../../../apps/zavorth-desktop/src/store/island-projection.js';
import type {
  IslandControl,
  IslandMode,
  IslandStatePayload,
  IslandApprovalRequest,
} from '../../../apps/zavorth-desktop/src/store/island-types.js';

describe('Zavorth Dynamic Island Live Contracts', () => {
  it('should correctly model real live subagent workload state', () => {
    const livePayload: IslandStatePayload = {
      activeSessionId: 'sess-alpha-001',
      isBusy: true,
      isAwaiting: false,
      activeSubagentsCount: 4,
      subagents: [
        { id: 'sub-1', goal: 'Scan project dependencies', status: 'running', currentTool: 'view_file' },
        { id: 'sub-2', goal: 'Run lint verification', status: 'running', currentTool: 'run_command' },
        { id: 'sub-3', goal: 'Typecheck contracts', status: 'queued' },
        { id: 'sub-4', goal: 'Check Git integrity', status: 'running' },
      ],
      approvalRequest: null,
    };

    expect(livePayload.activeSessionId).toBe('sess-alpha-001');
    expect(livePayload.isBusy).toBe(true);
    expect(livePayload.activeSubagentsCount).toBe(4);
    expect(livePayload.subagents).toHaveLength(4);
    expect(livePayload.approvalRequest).toBeNull();
  });

  it('should model human-in-the-loop approval request with strict danger grading', () => {
    const highRiskApproval: IslandApprovalRequest = {
      id: 'appr-danger-99',
      requestId: 'req-danger-99',
      sessionId: 'sess-alpha-001',
      command: 'sudo rm -rf /var/cache/data',
      description: 'System-level irreversible disk cleanup',
      dangerLevel: 'high',
    };

    expect(highRiskApproval.dangerLevel).toBe('high');
    expect(highRiskApproval.command).toContain('sudo');
  });

  it('should correctly format file-drop and approval-decision control messages', () => {
    const fileDropMessage: IslandControl = {
      type: 'file-drop',
      filePaths: ['C:/Workspace/document.pdf', 'C:/Workspace/schema.json'],
    };

    const approvalDecisionMessage: IslandControl = {
      type: 'approval-decision',
      sessionId: 'sess-alpha-001',
      requestId: 'req-danger-99',
      choice: 'once',
    };

    expect(fileDropMessage.type).toBe('file-drop');
    if (fileDropMessage.type === 'file-drop') {
      expect(fileDropMessage.filePaths).toHaveLength(2);
    }

    expect(approvalDecisionMessage.type).toBe('approval-decision');
    if (approvalDecisionMessage.type === 'approval-decision') {
      expect(approvalDecisionMessage.choice).toBe('once');
    }
  });

  it('should support dynamic island modes seamlessly', () => {
    const modes: IslandMode[] = ['strip', 'panel', 'pinned'];
    expect(modes).toContain('strip');
    expect(modes).toContain('panel');
    expect(modes).toContain('pinned');
  });
});

describe('Zavorth Dynamic Island chat bridge (B1/B2/B3)', () => {
  // The projection injects the transcript text extractor; the test supplies
  // its own reader for text-only fixtures — what is under test is the
  // history windowing/shaping, not text extraction.
  const messageText = (message: ChatMessage): string =>
    message.parts
      .filter((part): part is Extract<ChatMessagePart, { type: 'text' }> => part.type === 'text')
      .map((part) => part.text)
      .join('');

  const userMessage = (text: string): ChatMessage => ({
    id: `user-${text}`,
    role: 'user',
    parts: [{ type: 'text', text }],
  });

  const assistantMessage = (text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
    id: `assistant-${text}`,
    role: 'assistant',
    parts: [{ type: 'text', text }],
    ...extra,
  });

  const baseInput = (overrides: Partial<IslandPayloadInput> = {}): IslandPayloadInput => ({
    activeApproval: null,
    activeSessionId: 'sess-alpha-001',
    activeSubagentsCount: 0,
    isAwaiting: false,
    isBusy: false,
    messageText,
    messages: [],
    subagents: [],
    ...overrides,
  });

  it('forwards island chat queries through the main composer submit path', () => {
    const submitText = vi.fn();
    const attachFilePaths = vi.fn();

    dispatchIslandChatQuery(
      { type: 'chat-query', query: '  Summarize the plan  ' },
      { attachFilePaths, submitText }
    );
    dispatchIslandChatQuery(
      { type: 'chat-query', query: 'Attach the notes', fileContext: 'C:/Workspace/notes.md' },
      { attachFilePaths, submitText }
    );
    dispatchIslandChatQuery(
      { type: 'chat-query', query: '   ' },
      { attachFilePaths, submitText }
    );

    expect(submitText).toHaveBeenCalledTimes(2);
    expect(submitText).toHaveBeenNthCalledWith(1, 'Summarize the plan');
    expect(submitText).toHaveBeenNthCalledWith(2, 'Attach the notes');
    expect(attachFilePaths).toHaveBeenCalledTimes(1);
    expect(attachFilePaths).toHaveBeenCalledWith(['C:/Workspace/notes.md']);
  });

  it('propagates an approval diff snippet into the payload when the approval model carries one', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        activeApproval: {
          command: 'apply_patch',
          description: 'Apply workspace patch',
          diffSnippet: '--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1 +1 @@\n-old\n+new',
          requestId: 'req-diff-1',
          sessionId: 'sess-alpha-001',
        },
      })
    );

    expect(payload.approvalRequest).not.toBeNull();
    expect(payload.approvalRequest?.diffSnippet).toContain('+++ b/src/app.ts');
  });

  it('keeps diffSnippet undefined for the current diff-less approval model', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        activeApproval: {
          command: 'sudo rm -rf /var/cache/data',
          description: 'System-level irreversible disk cleanup',
          requestId: 'req-plain-1',
          sessionId: 'sess-alpha-001',
        },
      })
    );

    expect(payload.approvalRequest?.command).toBe('sudo rm -rf /var/cache/data');
    expect(payload.approvalRequest?.dangerLevel).toBe('high');
    expect(payload.approvalRequest?.diffSnippet).toBeUndefined();
  });

  it('flags the ratelimit mood when the latest turn failed on a provider rate limit', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('hello'),
          assistantMessage('partial output', {
            error: 'Provider rate limit exceeded',
            errorSurface: { layer: 'provider', code: 'rate_limit', retryable: true },
          }),
        ],
      })
    );

    expect(payload.moodOverride).toBe('ratelimit');
  });

  it('detects legacy rate-limit error text when no structured error surface arrives', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('hello'),
          assistantMessage('', { error: 'Error code: 429 - too many requests' }),
        ],
      })
    );

    expect(payload.moodOverride).toBe('ratelimit');
  });

  it('does not flag ratelimit for non-rate failures', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('hello'),
          assistantMessage('partial output', {
            error: 'OAuth grant rejected',
            errorSurface: { layer: 'auth', code: 'auth_permanent', retryable: false },
          }),
        ],
      })
    );

    expect(payload.moodOverride).toBeUndefined();
  });

  it('clears the ratelimit mood once the conversation moves on', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('hello'),
          assistantMessage('partial output', {
            error: 'upstream rate limit',
            errorSurface: { layer: 'provider', code: 'upstream_rate_limit', retryable: true },
          }),
          userMessage('retry please'),
        ],
      })
    );

    expect(payload.moodOverride).toBeUndefined();
  });

  it('mirrors only the last 20 user/assistant entries into the island chat history', () => {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 30; i++) {
      messages.push(userMessage(`user-${i}`), assistantMessage(`assistant-${i}`));
    }

    const payload = buildIslandStatePayload(baseInput({ messages }));

    expect(payload.chatHistory).toHaveLength(ISLAND_CHAT_HISTORY_LIMIT);
    expect(payload.chatHistory?.[0]).toMatchObject({ content: 'user-20', role: 'user' });
    expect(payload.chatHistory?.[19]).toMatchObject({ content: 'assistant-29', role: 'assistant' });
    expect(payload.chatHistory?.every((entry) => typeof entry.id === 'number')).toBe(true);
  });

  it('skips hidden, non-conversational, and empty rows in the chat history', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('first'),
          { id: 'sys-1', role: 'system', parts: [{ type: 'text', text: 'system note' }] },
          assistantMessage('hidden answer', { hidden: true }),
          assistantMessage('', { error: 'tool-only failure row' }),
          assistantMessage('second'),
        ],
      })
    );

    expect(payload.chatHistory).toEqual([
      { id: 0, role: 'user', content: 'first' },
      { id: 1, role: 'assistant', content: 'second' },
    ]);
  });
});
