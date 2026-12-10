import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type {
  ChatMessage,
  ChatMessagePart,
} from '../../../apps/zavorth-desktop-legacy/src/lib/chat-messages/index.js';
import {
  ISLAND_CHAT_HISTORY_LIMIT,
  ISLAND_LIVE_DIFF_SNIPPET_LINES,
  buildIslandStatePayload,
  dispatchIslandChatQuery,
  islandChatHistory,
  islandLiveDiff,
  islandPlanUsage,
  islandPlanUsageSourceFromUsage,
  type IslandPayloadInput,
} from '../../../apps/zavorth-desktop-legacy/src/store/island-projection.js';
import {
  ISLAND_HOTKEY_REGISTRY,
  isValidAccelerator,
  readIslandHotkeyOverrides,
  resolveHotkeyCombos,
  sanitizeHotkeyOverrides,
} from '../../../apps/zavorth-desktop-legacy/electron/island-hotkeys.js';
import type {
  IslandControl,
  IslandMode,
  IslandStatePayload,
  IslandApprovalRequest,
} from '../../../apps/zavorth-desktop-legacy/src/store/island-types.js';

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
    toolDiff: () => '',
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

describe('Zavorth Dynamic Island live diff and plan usage (FASE B)', () => {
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

  const toolCallMessage = (toolCallId: string): ChatMessage => ({
    id: `assistant-tool-${toolCallId}`,
    role: 'assistant',
    parts: [{ type: 'tool-call', toolCallId, toolName: 'patch', args: {}, argsText: '{}' }],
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
    toolDiff: () => '',
    ...overrides,
  });

  const UNIFIED_DIFF = [
    '--- a/src/app.ts',
    '+++ b/src/app.ts',
    '@@ -1,2 +1,3 @@',
    ' context line',
    '-old line',
    '+new line',
    '+newer line',
  ].join('\n');

  it('aggregates the active turn tool diffs into liveDiff', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [userMessage('fix it'), toolCallMessage('tool-1')],
        toolDiff: (toolCallId) => (toolCallId === 'tool-1' ? UNIFIED_DIFF : ''),
      })
    );

    expect(payload.liveDiff).toMatchObject({ added: 2, removed: 1 });
    expect(payload.liveDiff?.snippet).toContain('+newer line');
    // `+++`/`---` file headers and context lines never count as changes.
  });

  it('accumulates added/removed across every diff in the turn', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [
          userMessage('two edits'),
          toolCallMessage('tool-a'),
          assistantMessage('between edits'),
          toolCallMessage('tool-b'),
        ],
        toolDiff: (toolCallId) => (toolCallId === 'tool-a' ? UNIFIED_DIFF : '-gone\n+there'),
      })
    );

    expect(payload.liveDiff).toMatchObject({ added: 3, removed: 2 });
  });

  it('bounds the liveDiff snippet to the first 20 lines', () => {
    const longDiff = Array.from({ length: 40 }, (_, i) => `+line-${i}`).join('\n');

    const payload = buildIslandStatePayload(
      baseInput({
        messages: [userMessage('big change'), toolCallMessage('tool-big')],
        toolDiff: () => longDiff,
      })
    );

    expect(payload.liveDiff?.added).toBe(40);
    expect(payload.liveDiff?.snippet?.split('\n')).toHaveLength(ISLAND_LIVE_DIFF_SNIPPET_LINES);
    expect(payload.liveDiff?.snippet).toContain('+line-0');
    expect(payload.liveDiff?.snippet).not.toContain('+line-20');
  });

  it('clears liveDiff when the session advances to a new turn', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [userMessage('first'), toolCallMessage('tool-1'), userMessage('second')],
        toolDiff: () => UNIFIED_DIFF,
      })
    );

    expect(payload.liveDiff).toBeUndefined();
    expect(islandLiveDiff([userMessage('first'), toolCallMessage('tool-1')], () => UNIFIED_DIFF))
      .toMatchObject({ added: 2, removed: 1 });
  });

  it('omits liveDiff when the active turn has no recorded diff', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [userMessage('hello'), toolCallMessage('tool-none')],
        toolDiff: () => '',
      })
    );

    expect(payload.liveDiff).toBeUndefined();
  });

  it('reports plan saturation with the known window label on a provider rate limit', () => {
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

    expect(payload.planUsage).toEqual({ saturated: true, windowLabel: 'Provider rate limit' });
  });

  it('labels free-tier saturation distinctly', () => {
    const messages: ChatMessage[] = [
      userMessage('hello'),
      assistantMessage('', {
        error: 'free tier busy',
        errorSurface: { layer: 'provider', code: 'free_tier_rate_limited', retryable: true },
      }),
    ];

    const payload = buildIslandStatePayload(baseInput({ messages }));

    expect(payload.planUsage).toEqual({ saturated: true, windowLabel: 'Free tier' });
    expect(islandPlanUsage(messages)).toEqual({ saturated: true, windowLabel: 'Free tier' });
  });

  it('omits planUsage when the runtime has no saturation data', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: [userMessage('hello'), assistantMessage('all good')],
      })
    );

    expect(payload.planUsage).toBeUndefined();
  });
});

describe('Zavorth Dynamic Island hotkey registry (FASE B)', () => {
  it('validates accelerator combos strictly', () => {
    expect(isValidAccelerator('CommandOrControl+Shift+Space')).toBe(true);
    expect(isValidAccelerator('CommandOrControl+Alt+Space')).toBe(true);
    expect(isValidAccelerator('F8')).toBe(true);
    expect(isValidAccelerator('Ctrl+Q')).toBe(true);
    expect(isValidAccelerator('Ctrl++')).toBe(false);
    expect(isValidAccelerator('Ctrl+Shift')).toBe(false);
    expect(isValidAccelerator('')).toBe(false);
    expect(isValidAccelerator('CommandOrControl+Shift+NotAKey')).toBe(false);
  });

  it('resolves an EXCLUSIVE override: the chosen combo replaces the defaults', () => {
    // An override owns the action — the defaults are NOT registered behind it
    // (the old override-first + defaults-behind chain kept colliding with
    // Quick Entry's Ctrl+Shift+Space no matter what the user picked).
    expect(
      resolveHotkeyCombos('island.toggle', { 'island.toggle': 'CommandOrControl+Alt+Space' })
    ).toEqual(['CommandOrControl+Alt+Space']);

    // No override (or a reset) → the built-in defaults are the whole list.
    expect(resolveHotkeyCombos('island.toggle', {})).toEqual([
      ...ISLAND_HOTKEY_REGISTRY['island.toggle'],
    ]);

    // A malformed override is treated as absent — defaults stay intact.
    expect(resolveHotkeyCombos('island.toggle', { 'island.toggle': 'Ctrl++' })).toEqual([
      ...ISLAND_HOTKEY_REGISTRY['island.toggle'],
    ]);
  });

  it('keeps only known actions with valid combos when sanitizing overrides', () => {
    expect(
      sanitizeHotkeyOverrides({ 'island.toggle': 'Ctrl+Q', 'island.unknown': 'Ctrl+W', bad: 7 })
    ).toEqual({ 'island.toggle': 'Ctrl+Q' });
    expect(sanitizeHotkeyOverrides('nonsense')).toEqual({});
    expect(sanitizeHotkeyOverrides({ 'island.toggle': 'Ctrl+Shift' })).toEqual({});
  });

  it('reads persisted overrides tolerantly (missing, corrupt, valid)', () => {
    const withConfig = (contents: string | null): string => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'island-hotkeys-'));
      if (contents !== null) {
        fs.writeFileSync(path.join(dir, 'island-hotkeys.json'), contents);
      }
      return dir;
    };

    expect(readIslandHotkeyOverrides(withConfig(null))).toEqual({});
    expect(readIslandHotkeyOverrides(withConfig('{not json'))).toEqual({});
    expect(
      readIslandHotkeyOverrides(
        withConfig(JSON.stringify({ 'island.toggle': 'CommandOrControl+Alt+Space' }))
      )
    ).toEqual({ 'island.toggle': 'CommandOrControl+Alt+Space' });
  });
});

describe('islandPlanUsage tokensUsed seam (FASE C)', () => {
  // Same fixture pattern as the sibling describes: an injected text reader
  // (extraction is not under test) plus message builders for the
  // rate-limit and clean transcripts the plan-usage seam reads.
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
    toolDiff: () => '',
    ...overrides,
  });

  const cleanMessages = (): ChatMessage[] => [
    userMessage('hello'),
    assistantMessage('all good'),
  ];

  const rateLimitedMessages = (): ChatMessage[] => [
    userMessage('hello'),
    assistantMessage('partial output', {
      error: 'Provider rate limit exceeded',
      errorSurface: { layer: 'provider', code: 'rate_limit', retryable: true },
    }),
  ];

  it('fills planUsage.tokensUsed from the injected server-truth source', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        messages: cleanMessages(),
        planUsageSource: { tokensUsed: 12345 },
      })
    );

    expect(payload.planUsage).toEqual({ saturated: false, tokensUsed: 12345 });
  });

  it('keeps the saturation derivation intact while tokensUsed coexists with a rate limit', () => {
    const messages = rateLimitedMessages();

    const payload = buildIslandStatePayload(
      baseInput({ messages, planUsageSource: { tokensUsed: 5000 } })
    );

    expect(payload.planUsage).toEqual({
      saturated: true,
      windowLabel: 'Provider rate limit',
      tokensUsed: 5000,
    });
    // The pure function's two-arg contract, pinned directly.
    expect(islandPlanUsage(messages, { tokensUsed: 5000 })).toEqual({
      saturated: true,
      windowLabel: 'Provider rate limit',
      tokensUsed: 5000,
    });
  });

  it('omits tokensUsed for absent, zero, non-finite, or negative sources', () => {
    const messages = cleanMessages();

    expect(
      buildIslandStatePayload(baseInput({ messages, planUsageSource: {} })).planUsage
    ).toBeUndefined();
    expect(
      buildIslandStatePayload(baseInput({ messages, planUsageSource: { tokensUsed: 0 } })).planUsage
    ).toBeUndefined();
    expect(
      buildIslandStatePayload(
        baseInput({ messages, planUsageSource: { tokensUsed: Number.NaN } })
      ).planUsage
    ).toBeUndefined();
    expect(
      buildIslandStatePayload(
        baseInput({ messages, planUsageSource: { tokensUsed: Number.POSITIVE_INFINITY } })
      ).planUsage
    ).toBeUndefined();
    expect(
      buildIslandStatePayload(baseInput({ messages, planUsageSource: { tokensUsed: -12 } })).planUsage
    ).toBeUndefined();
  });

  it('keeps saturation without tokensUsed when the source is invalid but the turn was rate-limited', () => {
    const payload = buildIslandStatePayload(
      baseInput({ messages: rateLimitedMessages(), planUsageSource: { tokensUsed: 0 } })
    );

    expect(payload.planUsage).toEqual({ saturated: true, windowLabel: 'Provider rate limit' });
  });

  it('falls back to input+output when the reported total is broken', () => {
    // A sane reported total wins.
    expect(islandPlanUsageSourceFromUsage({ input: 120, output: 80, total: 210 })).toEqual({
      tokensUsed: 210,
    });
    // A broken total (non-finite / non-positive) falls to the parts sum.
    expect(islandPlanUsageSourceFromUsage({ input: 120, output: 80, total: Number.NaN })).toEqual({
      tokensUsed: 200,
    });
    expect(islandPlanUsageSourceFromUsage({ input: 120, output: 80, total: 0 })).toEqual({
      tokensUsed: 200,
    });
    expect(islandPlanUsageSourceFromUsage({ input: 120, output: 80 })).toEqual({
      tokensUsed: 200,
    });
    // Broken parts too → no usable token number at all.
    expect(islandPlanUsageSourceFromUsage({ input: Number.NaN, output: 80 })).toEqual({});
    expect(islandPlanUsageSourceFromUsage({})).toEqual({});

    // The fallback flows end-to-end through the payload.
    const payload = buildIslandStatePayload(
      baseInput({
        messages: cleanMessages(),
        planUsageSource: islandPlanUsageSourceFromUsage({
          input: 120,
          output: 80,
          total: Number.NaN,
        }),
      })
    );

    expect(payload.planUsage).toEqual({ saturated: false, tokensUsed: 200 });
  });

  it('keeps the current planUsage shape when no planUsageSource is injected (regression)', () => {
    const saturated = buildIslandStatePayload(baseInput({ messages: rateLimitedMessages() }));

    expect(saturated.planUsage).toEqual({ saturated: true, windowLabel: 'Provider rate limit' });
    expect('tokensUsed' in (saturated.planUsage ?? {})).toBe(false);

    const clean = buildIslandStatePayload(baseInput({ messages: cleanMessages() }));

    expect(clean.planUsage).toBeUndefined();
  });
});

describe('Island chat entry model projection (FRENTE C)', () => {
  // Same fixture pattern as the sibling describes: an injected text reader
  // (extraction is not under test) plus user/assistant builders for the
  // transcripts the chat-history seam mirrors.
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
    toolDiff: () => '',
    ...overrides,
  });

  it('stamps the active session model onto assistant rows only', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        activeModel: 'claude-3-7-sonnet',
        messages: [userMessage('hello'), assistantMessage('hi there')],
      })
    );

    expect(payload.chatHistory).toEqual([
      { id: 0, role: 'user', content: 'hello' },
      { id: 1, role: 'assistant', content: 'hi there', model: 'claude-3-7-sonnet' },
    ]);
  });

  it('keeps user rows model-less even when the session reports a model', () => {
    const payload = buildIslandStatePayload(
      baseInput({
        activeModel: 'gpt-4o',
        messages: [
          assistantMessage('first answer'),
          userMessage('and you?'),
          assistantMessage('second answer'),
        ],
      })
    );

    const [first, second, third] = payload.chatHistory ?? [];

    expect(first).toMatchObject({ role: 'assistant', model: 'gpt-4o' });
    expect(second).toMatchObject({ id: 1, role: 'user', content: 'and you?' });
    expect('model' in (second ?? {})).toBe(false);
    expect(third).toMatchObject({ role: 'assistant', model: 'gpt-4o' });
  });

  it('leaves every entry model-less when the session has no model (old wire contract)', () => {
    const payload = buildIslandStatePayload(
      baseInput({ messages: [userMessage('hello'), assistantMessage('all good')] })
    );

    expect(payload.chatHistory).toEqual([
      { id: 0, role: 'user', content: 'hello' },
      { id: 1, role: 'assistant', content: 'all good' },
    ]);
    expect(payload.chatHistory?.every((entry) => entry.model === undefined)).toBe(true);
  });

  it('relays the raw model string verbatim — no provider sniffing or reshaping', () => {
    const entries = islandChatHistory(
      [userMessage('hi'), assistantMessage('ok')],
      messageText,
      'openrouter/z-ai/glm-5.3'
    );

    expect(entries).toEqual([
      { id: 0, role: 'user', content: 'hi' },
      { id: 1, role: 'assistant', content: 'ok', model: 'openrouter/z-ai/glm-5.3' },
    ]);
  });

  it('keeps the two-argument islandChatHistory call model-less (regression)', () => {
    const entries = islandChatHistory([userMessage('hi'), assistantMessage('ok')], messageText);

    expect(entries).toEqual([
      { id: 0, role: 'user', content: 'hi' },
      { id: 1, role: 'assistant', content: 'ok' },
    ]);
  });
});
