import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { ZavorthControlToolCallCard } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToolCallCard.js';
import { type ToolCallModel } from '../../../src/domain/surface/application/services/ChatStreamSessionService.js';
import { ZavorthControlChatSurface } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.js';
import {
  ChatStreamSessionService,
  chatStreamSessionService,
} from '../../../src/domain/surface/application/services/ChatStreamSessionService.js';
import { GET as streamGet } from '../../../src/ai-gateway/app/api/system/chat/stream/route.js';

let authAllowed = true;
jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireManagementAuth: async () => {
    if (!authAllowed) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    return null;
  },
  requireStrictManagementAuth: async () => null,
}));

describe('Passo 2: Chat Streaming Token-by-Token & Tool-Calls Vivas', () => {
  beforeEach(() => {
    authAllowed = true;
  });

  describe('ZavorthControlToolCallCard', () => {
    it('renders tool name, duration latency, status badge, and arguments', () => {
      const toolCall: ToolCallModel = {
        id: 'tc-1',
        name: 'execute_command',
        status: 'success',
        durationMs: 142,
        args: { command: 'git status --short' },
        result: { stdout: 'M file.ts', exitCode: 0 },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlToolCallCard, {
          toolCall,
          defaultExpanded: true,
        }),
      );

      expect(html).toContain('execute_command');
      expect(html).toContain('142ms');
      expect(html).toContain('Success');
      expect(html).toContain('git status --short');
      expect(html).toContain('M file.ts');
      expect(html).toContain('zv-tool-call-card--success');
    });

    it('renders error banner when tool execution fails', () => {
      const toolCall: ToolCallModel = {
        id: 'tc-err',
        name: 'write_to_file',
        status: 'error',
        durationMs: 45,
        args: { TargetFile: '/protected/file.ts' },
        error: 'EACCES: permission denied',
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlToolCallCard, {
          toolCall,
          defaultExpanded: true,
        }),
      );

      expect(html).toContain('write_to_file');
      expect(html).toContain('Error');
      expect(html).toContain('45ms');
      expect(html).toContain('EACCES: permission denied');
      expect(html).toContain('zv-tool-error-banner');
    });

    it('renders running spinner state for active tools', () => {
      const toolCall: ToolCallModel = {
        id: 'tc-run',
        name: 'search_web',
        status: 'running',
        args: { query: 'Next.js App Router SSE stream' },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlToolCallCard, {
          toolCall,
          defaultExpanded: false,
        }),
      );

      expect(html).toContain('search_web');
      expect(html).toContain('Running');
      expect(html).toContain('zv-tool-status--running');
    });
  });

  describe('ZavorthControlChatSurface with Tool Calls & Live Streaming', () => {
    it('renders message turns with embedded expandable tool-call cards', () => {
      const viewModel = {
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            text: 'I audited the repository state and found the following changes:',
            toolCalls: [
              {
                id: 'tc-audit-1',
                name: 'git_status',
                status: 'success',
                durationMs: 88,
                args: { Cwd: 'c:/DEV WORKSPACE' },
                result: 'Clean working tree',
              },
            ],
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
        }),
      );

      expect(html).toContain('I audited the repository state');
      expect(html).toContain('git_status');
      expect(html).toContain('88ms');
      expect(html).toContain('zv-tool-call-card');
    });

    it('renders live streaming assistant turn with token chunk and blinking cursor', () => {
      const viewModel = {
        messages: [{ id: 'm0', role: 'user', text: 'Refactor terminal' }],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
          streamingText: 'Synthesizing PTY bidirectional stream...',
          activeToolCalls: [
            {
              id: 'tc-active-1',
              name: 'spawn_pty',
              status: 'running',
            },
          ],
        }),
      );

      expect(html).toContain('Synthesizing PTY bidirectional stream...');
      expect(html).toContain('zv-streaming-cursor');
      expect(html).toContain('spawn_pty');
      expect(html).toContain('zv-tool-status--running');
      expect(html).toContain('zv-message--streaming');
    });
  });

  describe('ChatStreamSessionService', () => {
    const testSession = 'test_chat_session_sse';

    afterEach(() => {
      chatStreamSessionService.clearSession(testSession);
    });

    it('subscribes and delivers token and tool-call events in real-time', (done) => {
      const received: string[] = [];

      const unsubscribe = chatStreamSessionService.subscribe(testSession, (event) => {
        received.push(event.type);
        if (event.type === 'token') {
          expect(event.payload.token).toBe('Hello ');
        }
        if (event.type === 'tool_call') {
          expect(event.payload.toolCall?.name).toBe('run_command');
          expect(received).toEqual(['token', 'tool_call']);
          unsubscribe();
          done();
        }
      });

      chatStreamSessionService.publishToken(testSession, 'Hello ');
      chatStreamSessionService.publishToolCall(testSession, {
        id: 'tc-live-1',
        name: 'run_command',
        status: 'running',
      });
    });

    it('maintains bounded history of streamed events', () => {
      chatStreamSessionService.publishToken(testSession, 'Chunk 1');
      chatStreamSessionService.publishToken(testSession, 'Chunk 2');

      const history = chatStreamSessionService.getHistory(testSession);
      expect(history.length).toBe(2);
      expect(history[0].payload.token).toBe('Chunk 1');
      expect(history[1].payload.token).toBe('Chunk 2');
    });
  });

  describe('GET /api/system/chat/stream', () => {
    const testSession = 'test_route_chat_stream';

    it('returns SSE response with event-stream headers', async () => {
      const request = new NextRequest(`http://127.0.0.1:3000/api/system/chat/stream?sessionId=${testSession}`);
      const response = await streamGet(request);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(response.headers.get('cache-control')).toContain('no-cache');
      expect(response.body).toBeDefined();
    });

    it('rejects unauthenticated requests with 401', async () => {
      authAllowed = false;
      const request = new NextRequest(`http://127.0.0.1:3000/api/system/chat/stream?sessionId=${testSession}`);
      const response = await streamGet(request);

      expect(response.status).toBe(401);
    });
  });
});
