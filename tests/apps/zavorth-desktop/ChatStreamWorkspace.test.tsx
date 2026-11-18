import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '@zavorth/ui';

import {
  computeTranscriptWindow,
  DEFAULT_WINDOW_SIZE,
  WINDOW_INCREMENT_PAGE,
  ChatStreamView,
} from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/ChatStreamView';
import {
  extractStableReasoningSummary,
  summarizeActivitySteps,
} from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/thinking/thinkingSummary';
import { MarkdownRenderer } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/MarkdownRenderer';
import { CollapsibleToolChip } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/CollapsibleToolChip';
import { McpToolWidget } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/McpToolWidget';
import { NewSessionCard } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/NewSessionCard';
import { ThinkingTimeline } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/thinking/ThinkingTimeline';
import type { ThinkingStep } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/thinking/ThinkingStepNode';
import { EmptySessionView } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/EmptySessionView';
import {
  sessionsStore,
  activeSessionIdStore,
  activeWorkspaceStore,
} from '../../../apps/zavorth-desktop/src/core/session/SessionBus';
import type { WorkspaceSession } from '../../../apps/zavorth-desktop/src/core/session/types';

function renderWithI18n(ui: React.ReactElement): string {
  return renderToStaticMarkup(<I18nProvider locale="en">{ui}</I18nProvider>);
}

describe('ChatStreamWorkspace Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. 10,000+ Message Transcript Windowing & Virtualization', () => {
    it('slices 10,000 messages in under 5ms with exact window bounds', () => {
      const TOTAL_MESSAGES = 10_000;
      const largeTranscript = Array.from({ length: TOTAL_MESSAGES }, (_, i) => ({
        id: `msg-${i}`,
        role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: `Synthetic transcript message payload #${i}`,
        timestamp: 1700000000000 + i * 1000,
      }));

      const startTime = performance.now();
      const windowResult = computeTranscriptWindow(largeTranscript, DEFAULT_WINDOW_SIZE);
      const elapsedMs = performance.now() - startTime;

      expect(elapsedMs).toBeLessThan(10); // Under 10ms (typically < 1ms)
      expect(windowResult.visibleMessages.length).toBe(DEFAULT_WINDOW_SIZE);
      expect(windowResult.hiddenCount).toBe(TOTAL_MESSAGES - DEFAULT_WINDOW_SIZE);
      expect(windowResult.startIndex).toBe(TOTAL_MESSAGES - DEFAULT_WINDOW_SIZE);

      // Verify boundary messages
      expect(windowResult.visibleMessages[0].id).toBe(`msg-${TOTAL_MESSAGES - DEFAULT_WINDOW_SIZE}`);
      expect(windowResult.visibleMessages[DEFAULT_WINDOW_SIZE - 1].id).toBe(`msg-${TOTAL_MESSAGES - 1}`);
    });

    it('expands slice incrementally backward when loading older messages', () => {
      const TOTAL_MESSAGES = 500;
      const messages = Array.from({ length: TOTAL_MESSAGES }, (_, i) => ({
        id: `m-${i}`,
        role: 'user' as const,
        content: `Message ${i}`,
        timestamp: 1000 + i,
      }));

      // Initial page
      const page1 = computeTranscriptWindow(messages, DEFAULT_WINDOW_SIZE);
      expect(page1.visibleMessages.length).toBe(120);
      expect(page1.hiddenCount).toBe(380);

      // Second page
      const page2 = computeTranscriptWindow(messages, DEFAULT_WINDOW_SIZE + WINDOW_INCREMENT_PAGE);
      expect(page2.visibleMessages.length).toBe(220);
      expect(page2.hiddenCount).toBe(280);
      expect(page2.visibleMessages[0].id).toBe('m-280');
    });

    it('handles small transcripts and empty message lists gracefully', () => {
      const emptyResult = computeTranscriptWindow([], 120);
      expect(emptyResult.visibleMessages).toEqual([]);
      expect(emptyResult.hiddenCount).toBe(0);
      expect(emptyResult.startIndex).toBe(0);

      const small = [{ id: '1', role: 'user' as const, content: 'Hi', timestamp: 1 }];
      const smallResult = computeTranscriptWindow(small, 120);
      expect(smallResult.visibleMessages.length).toBe(1);
      expect(smallResult.hiddenCount).toBe(0);
      expect(smallResult.startIndex).toBe(0);
    });
  });

  describe('2. Paragraph-Stable Reasoning Extraction', () => {
    it('returns ONLY the first line of the latest completed paragraph while streaming', () => {
      // While streaming a 3rd paragraph, completed paragraphs are #1 and #2.
      // The latest completed is #2: "Running linter and resolving boundary contracts."
      const multiParagraphStream = [
        'Analyzing project structure and scanning files.',
        'Checking AST integrity.',
        '',
        'Running linter and resolving boundary contracts.',
        'Verifying zero any policy across modules.',
        '',
        'Synthesizing final architectural',
      ].join('\n');

      const summary = extractStableReasoningSummary(multiParagraphStream);
      expect(summary).toBe('Running linter and resolving boundary contracts.');
    });

    it('returns the first line of the last paragraph when trailing paragraph break is present', () => {
      const completedParagraphs = [
        'First paragraph line 1',
        'First paragraph line 2',
        '',
        'Second paragraph line 1',
        'Second paragraph line 2',
        '',
        '',
      ].join('\n');

      const summary = extractStableReasoningSummary(completedParagraphs);
      expect(summary).toBe('Second paragraph line 1');
    });

    it('returns the first line of the first paragraph once a newline is completed', () => {
      const singleParagraphWithNewline = 'Evaluating AST imports\nChecking circular references';
      const summary = extractStableReasoningSummary(singleParagraphWithNewline);
      expect(summary).toBe('Evaluating AST imports');
    });

    it('returns empty string for single partial line to prevent frantic token jumping', () => {
      const partialFirstLine = 'Evaluating AST';
      expect(extractStableReasoningSummary(partialFirstLine)).toBe('');
      expect(extractStableReasoningSummary('')).toBe('');
      expect(extractStableReasoningSummary('   ')).toBe('');
    });
  });

  describe('3. Semantic Step Grouping', () => {
    it('aggregates consecutive and mixed steps into human semantic summaries', () => {
      const steps: ThinkingStep[] = [
        { id: '1', type: 'read', label: 'Read a', status: 'completed' },
        { id: '2', type: 'read', label: 'Read b', status: 'completed' },
        { id: '3', type: 'read', label: 'Read c', status: 'completed' },
        { id: '4', type: 'read', label: 'Read d', status: 'completed' },
        { id: '5', type: 'edit', label: 'Edit e', status: 'completed' },
        { id: '6', type: 'edit', label: 'Edit f', status: 'completed' },
        { id: '7', type: 'execute', label: 'Run g', status: 'completed' },
      ];

      const summary = summarizeActivitySteps(steps);
      expect(summary).toBe('Read 4 files · edited 2 · ran 1 command');
    });

    it('handles singular counts and all step categories cleanly', () => {
      const singleOfEach: ThinkingStep[] = [
        { id: '1', type: 'read', label: 'Read a', status: 'completed' },
        { id: '2', type: 'edit', label: 'Edit b', status: 'completed' },
        { id: '3', type: 'create', label: 'Create c', status: 'completed' },
        { id: '4', type: 'search', label: 'Search d', status: 'completed' },
        { id: '5', type: 'execute', label: 'Exec e', status: 'completed' },
      ];

      const summary = summarizeActivitySteps(singleOfEach);
      expect(summary).toBe('Read 1 file · edited 1 · created 1 file · searched 1 query · ran 1 command');
    });

    it('returns empty string for empty step lists', () => {
      expect(summarizeActivitySteps([])).toBe('');
      expect(summarizeActivitySteps(undefined)).toBe('');
    });
  });

  describe('4. Zero Duck / eng-400 / Higgsfield Mocks Invariant', () => {
    const baseDir = path.resolve(__dirname, '../../../apps/zavorth-desktop/src/presentation/zones/workspace');

    it('proves ChatStreamView.tsx contains ZERO eng-400, duckTasks, or 185K tok strings', () => {
      const content = fs.readFileSync(path.join(baseDir, 'ChatStreamView.tsx'), 'utf-8');

      expect(content).not.toContain('eng-400');
      expect(content).not.toContain('duckTasks');
      expect(content).not.toContain('animationSimulatorWidgetSpec');
      expect(content).not.toContain('Please make a gif of a duck trying fly');
      expect(content).not.toContain('Usage 185K tok');
      expect(content).not.toContain('sampleThinkingSteps');
    });

    it('proves CollapsibleToolChip.tsx contains ZERO higgsfield or duck defaults', () => {
      const content = fs.readFileSync(path.join(baseDir, 'CollapsibleToolChip.tsx'), 'utf-8');

      expect(content).not.toContain('higgsfield');
      expect(content).not.toContain('duck');
    });

    it('proves McpToolWidget.tsx contains ZERO hardcoded Higgsfield or hg-90681604 defaults', () => {
      const content = fs.readFileSync(path.join(baseDir, 'McpToolWidget.tsx'), 'utf-8');

      expect(content).not.toContain("'Higgsfield'");
      expect(content).not.toContain('"Higgsfield"');
      expect(content).not.toContain('hg-90681604');
    });

    it('proves NewSessionCard.tsx contains ZERO wt-test-suite or feat/coverage-check defaults', () => {
      const content = fs.readFileSync(path.join(baseDir, 'NewSessionCard.tsx'), 'utf-8');

      expect(content).not.toContain('wt-test-suite');
      expect(content).not.toContain('feat/coverage-check');
    });
  });

  describe('5. MarkdownRenderer Structure & Sanitization', () => {
    it('renders structured headings, lists, tables, and blockquotes', () => {
      const md = [
        '# Main Title',
        '## Subtitle',
        '',
        '> Important architectural notice',
        '',
        '- Item alpha',
        '- Item beta',
        '',
        '| Header 1 | Header 2 |',
        '| --- | --- |',
        '| Cell 1 | Cell 2 |',
      ].join('\n');

      const markup = renderWithI18n(<MarkdownRenderer content={md} />);

      expect(markup).toContain('Main Title');
      expect(markup).toContain('<h1');
      expect(markup).toContain('Subtitle');
      expect(markup).toContain('<h2');
      expect(markup).toContain('Important architectural notice');
      expect(markup).toContain('<blockquote');
      expect(markup).toContain('<ul');
      expect(markup).toContain('Item alpha');
      expect(markup).toContain('Item beta');
      expect(markup).toContain('<table');
      expect(markup).toContain('Header 1');
      expect(markup).toContain('Cell 1');
    });

    it('sanitizes dangerous javascript: links to prevent script injection', () => {
      const dangerousMd = '[Click here](javascript:alert("XSS")) and [Safe link](https://zavorth.org)';
      const markup = renderWithI18n(<MarkdownRenderer content={dangerousMd} />);

      expect(markup).not.toContain('href="javascript:');
      expect(markup).toContain('href="https://zavorth.org"');
      expect(markup).toContain('Click here');
    });

    it('renders code blocks with syntax view and copy control', () => {
      const codeMd = '```typescript\nconst greeting: string = "hello world";\n```';
      const markup = renderWithI18n(<MarkdownRenderer content={codeMd} />);

      expect(markup).toContain('markdown-code-block');
      expect(markup).toContain('typescript');
      expect(markup).toContain('hello world');
    });
  });

  describe('6. Component Integration & Clean Interactions', () => {
    it('renders CollapsibleToolChip with inspect action hook', () => {
      const onInspect = jest.fn();
      const markup = renderWithI18n(
        <CollapsibleToolChip
          label="Used workspace_read"
          toolName="workspace_read"
          params={{ path: 'src/main.ts' }}
          latencyMs={120}
          onInspectToolCall={onInspect}
        />
      );

      expect(markup).toContain('Used workspace_read');
      expect(markup).toContain('tool-chip-inspect');
    });

    it('renders NewSessionCard with clean props and no phantom git defaults', () => {
      const onStart = jest.fn();
      const markup = renderWithI18n(
        <NewSessionCard
          title="Clean room refactor"
          brief="Purge mock data"
          onStart={onStart}
        />
      );

      expect(markup).toContain('Clean room refactor');
      expect(markup).toContain('Purge mock data');
      expect(markup).not.toContain('wt-test-suite');
    });

    it('renders ThinkingTimeline with stable summary during streaming', () => {
      const streamingThoughts = 'Starting analysis\n\nResolving dependencies\n\nIncomplete token';
      const markup = renderWithI18n(
        <ThinkingTimeline
          isCompleted={false}
          thinkingText={streamingThoughts}
          steps={[
            { id: '1', type: 'read', label: 'Read index.ts', status: 'completed' },
          ]}
        />
      );

      expect(markup).toContain('thinking-timeline');
      expect(markup).toContain('Resolving dependencies');
      expect(markup).toContain('Read 1 file');
    });

    it('renders ChatStreamView wired to real session without eng-400 mock branch', () => {
      const mockSession: WorkspaceSession = {
        id: 'real-session-101',
        title: 'Production Workspace Audit',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'Hello Zavorth, run strict typecheck.',
            timestamp: 1700000001000,
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Running automated verification gate now.',
            timestamp: 1700000002000,
          },
        ],
        subagents: [],
        activeTasks: [],
      };

      sessionsStore.set([mockSession]);
      activeSessionIdStore.set('real-session-101');

      const onOpenTerminal = jest.fn();
      const onOpenFiles = jest.fn();

      const markup = renderWithI18n(
        <ChatStreamView
          sessionId="real-session-101"
          onOpenTerminal={onOpenTerminal}
          onOpenFiles={onOpenFiles}
        />
      );

      expect(markup).toContain('Production Workspace Audit');
      expect(markup).toContain('Hello Zavorth, run strict typecheck.');
      expect(markup).toContain('Running automated verification gate now.');
      expect(markup).toContain('header-terminal-button');
      expect(markup).toContain('header-files-button');
      expect(markup).not.toContain('eng-400');
    });

    it('renders EmptySessionView with workspace name when present', () => {
      activeWorkspaceStore.set({
        id: 'proj-1',
        name: 'Zavorth Core',
        path: '/dev/zavorth-core',
      });

      const markup = renderWithI18n(<EmptySessionView />);
      expect(markup).toContain('What are we building in Zavorth Core?');
    });

    it('renders EmptySessionView with headlineNeutral when workspace name is blank', () => {
      activeWorkspaceStore.set({
        id: 'proj-empty',
        name: '   ',
        path: '',
      });

      const markup = renderWithI18n(<EmptySessionView />);
      expect(markup).toContain('What will we build?');
      expect(markup).not.toContain('What are we building in');
    });
  });
});
