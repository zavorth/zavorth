// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  ActionApprovalCard,
  EffortPanel,
  TurnTokenomicsBadge,
  MessageBubble,
  ChatThread,
  RichMessageBody,
  CANONICAL_EFFORT_CONFIGS,
  normalizeEffortAlias,
  type ChatAttachment,
  type ChatMessage,
  type ApprovalRequest,
  type TurnTokenomics,
} from '../src/features/chat';
import { changeInput, click, dispatch, render } from './harness';

describe('Chat Feature Components', () => {
  describe('normalizeEffortAlias', () => {
    it('normalizes legacy and colloquial effort aliases to canonical levels', () => {
      expect(normalizeEffortAlias('ultra')).toBe('ultra-code');
      expect(normalizeEffortAlias('max')).toBe('ultra-code');
      expect(normalizeEffortAlias('high')).toBe('high');
      expect(normalizeEffortAlias('deep')).toBe('high');
      expect(normalizeEffortAlias('fast')).toBe('low');
      expect(normalizeEffortAlias('minimal')).toBe('low');
      expect(normalizeEffortAlias('standard')).toBe('standard');
      expect(normalizeEffortAlias('anything_unknown')).toBe('standard');
    });
  });

  describe('ActionApprovalCard', () => {
    const mockRequest: ApprovalRequest = {
      id: 'appr-123',
      toolName: 'execute_command',
      title: 'Run schema migration',
      commandOrDetails: 'npm run migrate:database',
      riskLevel: 'high',
      blastRadius: 'Alters production SQLite tables in place',
      status: 'pending',
    };

    it('renders calm approval card with preview, blast radius and actions', async () => {
      const handleApprove = vi.fn();
      const handleReject = vi.fn();
      const handleFeedback = vi.fn();

      const view = await render(
        <ActionApprovalCard
          request={mockRequest}
          onApprove={handleApprove}
          onReject={handleReject}
          onFeedback={handleFeedback}
        />
      );

      expect(view.container.textContent).toContain('execute_command');
      expect(view.container.textContent).toContain('Run schema migration');
      expect(view.container.textContent).toContain('npm run migrate:database');
      expect(view.container.textContent).toContain('Alters production SQLite tables in place');
      expect(view.container.textContent).toContain('High impact operation');

      const goBtn = view.container.querySelector('button[title*="Approve"]');
      expect(goBtn).toBeTruthy();
      if (goBtn) {
        await click(goBtn);
        expect(handleApprove).toHaveBeenCalledWith('appr-123');
      }

      view.unmount();
    });

    it('opens feedback write-in box when Feedback button is clicked', async () => {
      const handleFeedback = vi.fn();
      const view = await render(
        <ActionApprovalCard
          request={mockRequest}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onFeedback={handleFeedback}
        />
      );

      const feedbackTrigger = view.container.querySelector('button[title*="Provide write-in guidance"]');
      expect(feedbackTrigger).toBeTruthy();
      if (feedbackTrigger) {
        await click(feedbackTrigger);
        expect(view.container.textContent).toContain('Custom write-in guidance');
      }

      view.unmount();
    });

    it('preserves action hints and submits trimmed feedback through its accessible label', async () => {
      const handleFeedback = vi.fn();
      const handleDefer = vi.fn();
      const view = await render(
        <ActionApprovalCard
          request={mockRequest}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onDefer={handleDefer}
          onFeedback={handleFeedback}
        />
      );

      expect(view.container.querySelector('button[title="Approve and execute immediately"]')).toBeTruthy();
      expect(view.container.querySelector('button[title="Reject execution"]')).toBeTruthy();
      expect(view.container.querySelector('button[title^="Postpone this approval"]')).toBeTruthy();
      const feedbackTrigger = view.container.querySelector('button[title^="Provide write-in guidance"]');
      expect(feedbackTrigger).toBeTruthy();

      await click(feedbackTrigger!);
      const label = view.container.querySelector('label[for="feedback-appr-123"]');
      const feedback = view.container.querySelector('#feedback-appr-123') as HTMLTextAreaElement;
      expect(label?.textContent).toContain('Custom write-in guidance');
      expect(feedback.getAttribute('aria-label')).toContain('Custom write-in guidance');
      await changeInput(feedback, '  Require a dry run first.  ');
      const send = Array.from(view.container.querySelectorAll('button')).find(
        (button) => button.textContent === 'Send Instructions',
      );
      await click(send!);

      expect(handleFeedback).toHaveBeenCalledExactlyOnceWith('appr-123', 'Require a dry run first.');
      expect(view.container.querySelector('#feedback-appr-123')).toBeNull();
      const restoredFeedbackTrigger = Array.from(view.container.querySelectorAll('button')).find(
        (button) => button.textContent === 'Adjust instructions',
      );
      expect(document.activeElement).toBe(restoredFeedbackTrigger);
      view.unmount();
    });

    it('submits structured answers only through onAnswer and degrades safely when it is unavailable', async () => {
      const structuredRequest: ApprovalRequest = {
        ...mockRequest,
        purpose: 'rollout',
        questions: [{
          id: 'rollout',
          question: 'Choose a rollout',
          isMultiSelect: false,
          options: [
            { id: 'canary', label: 'Canary' },
            { id: 'full', label: 'Full rollout' },
          ],
          allowWriteIn: false,
        }],
      };
      const onAnswer = vi.fn();
      const structured = await render(
        <ActionApprovalCard
          request={structuredRequest}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onAnswer={onAnswer}
        />,
      );
      const canary = Array.from(structured.container.querySelectorAll('button')).find(
        (button) => button.textContent?.includes('Canary'),
      );
      await click(canary!);
      const confirm = Array.from(structured.container.querySelectorAll('button')).find(
        (button) => button.textContent?.includes('Confirm'),
      );
      await click(confirm!);
      expect(onAnswer).toHaveBeenCalledExactlyOnceWith('appr-123', [{
        questionId: 'rollout',
        selectedOptionIds: ['canary'],
      }]);
      structured.unmount();

      const onApprove = vi.fn();
      const onFeedback = vi.fn();
      const fallback = await render(
        <ActionApprovalCard
          request={structuredRequest}
          onApprove={onApprove}
          onReject={vi.fn()}
          onFeedback={onFeedback}
        />,
      );
      expect(Array.from(fallback.container.querySelectorAll('button')).some(
        (button) => button.textContent === 'Approve' || button.textContent?.includes('Confirm'),
      )).toBe(false);
      expect(Array.from(fallback.container.querySelectorAll('button[aria-pressed]')).every(
        (button) => (button as HTMLButtonElement).disabled,
      )).toBe(true);
      expect(fallback.container.textContent).toContain('Structured answers are unavailable in this surface.');
      expect(onApprove).not.toHaveBeenCalled();
      expect(onFeedback).not.toHaveBeenCalled();
      fallback.unmount();
    });
  });

  describe('EffortPanel', () => {
    it('renders the 4 canonical levels and budget matrix', async () => {
      const handleSelect = vi.fn();
      const view = await render(
        <EffortPanel currentLevel="standard" onSelectLevel={handleSelect} />
      );

      expect(view.container.textContent).toContain('Cognitive Effort & Budget Control');
      expect(view.container.textContent).toContain('Runtime Budget Matrix');
      expect(view.container.textContent).toContain('Low');
      expect(view.container.textContent).toContain('Standard');
      expect(view.container.textContent).toContain('High');
      expect(view.container.textContent).toContain('Ultra');

      // Click High
      const highBtn = Array.from(view.container.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('High')
      );
      expect(highBtn).toBeTruthy();
      if (highBtn) {
        await click(highBtn);
        expect(handleSelect).toHaveBeenCalledWith('high');
      }

      view.unmount();
    });
  });

  describe('TurnTokenomicsBadge', () => {
    const mockTokenomics: TurnTokenomics = {
      promptTokens: 1250,
      reasoningTokens: 380,
      completionTokens: 410,
      cacheReadTokens: 500,
      costCents: 0.28,
      modelName: 'DeepSeek-V4.1-Flash',
      durationMs: 1420,
    };

    it('renders formatted token count and cost, and expands telemetry on click', async () => {
      const view = await render(<TurnTokenomicsBadge tokenomics={mockTokenomics} />);

      expect(view.container.textContent).toContain('DeepSeek-V4.1-Flash');
      expect(view.container.textContent).toContain('2,540 tokens');
      expect(view.container.textContent).toContain('2.80¢');
      expect(view.container.textContent).toContain('1.4s');

      // Click to expand details
      const triggerBtn = view.container.querySelector('button');
      expect(triggerBtn).toBeTruthy();
      if (triggerBtn) {
        await click(triggerBtn);
        expect(view.container.textContent).toContain('Turn Telemetry');
        expect(view.container.textContent).toContain('Reasoning (Thinking):');
        expect(view.container.textContent).toContain('380');
      }

      view.unmount();
    });
  });

  describe('ChatThread and MessageBubble', () => {
    it('renders empty state with starter prompts', async () => {
      const handleStarter = vi.fn();
      const view = await render(
        <ChatThread messages={[]} onStarterClick={handleStarter} />
      );

      expect(view.container.textContent).toContain('Zavorth Sovereign Workspace');
      expect(view.container.textContent).toContain('Refactor state store');

      const firstStarter = view.container.querySelector('button');
      expect(firstStarter).toBeTruthy();
      if (firstStarter) {
        await click(firstStarter);
        expect(handleStarter).toHaveBeenCalled();
      }

      view.unmount();
    });

    it('renders user and assistant messages with thought process and tokenomics', async () => {
      const mockMessages: ChatMessage[] = [
        {
          id: 'msg-1',
          role: 'user',
          content: 'How do we architect the new effort panel?',
          timestamp: Date.now() - 5000,
        },
        {
          id: 'msg-2',
          role: 'assistant',
          content: 'The Effort Panel should expose 4 canonical levels with an explicit budget matrix.',
          timestamp: Date.now(),
          thoughtProcess: 'Evaluating DDD aggregates and effort control contracts...',
          thinkingDurationMs: 1200,
          tokenomics: {
            promptTokens: 800,
            reasoningTokens: 250,
            completionTokens: 120,
            costCents: 0.15,
            modelName: 'DeepSeek-V4.1-Flash',
          },
        },
      ];

      const view = await render(<ChatThread messages={mockMessages} />);

      expect(view.container.textContent).toContain('How do we architect the new effort panel?');
      expect(view.container.textContent).toContain('The Effort Panel should expose 4 canonical levels');
      expect(view.container.textContent).toContain('Thinking Process');
      expect(view.container.textContent).toContain('(1.2s)');

      view.unmount();
    });
  });

  describe('RichMessageBody', () => {
    it('renders tactile 24-bar waveform slider for audio attachments and seeks on click', async () => {
      const audioAttachment: ChatAttachment = {
        id: 'aud-1',
        kind: 'audio',
        name: 'voice-note.mp3',
        mimeType: 'audio/mpeg',
        url: 'https://example.com/voice-note.mp3',
      };

      const view = await render(
        <RichMessageBody content="Listen to this:" attachments={[audioAttachment]} />,
      );

      const audioPill = view.container.querySelector('[data-testid="chat-inline-audio"]');
      expect(audioPill).toBeTruthy();
      expect(audioPill?.textContent).toContain('voice-note.mp3');
      expect(audioPill?.textContent).toContain('0:00 / 0:00');

      const slider = audioPill?.querySelector('[role="slider"]') as HTMLElement | null;
      expect(slider).toBeTruthy();
      expect(slider?.getAttribute('aria-valuemin')).toBe('0');
      expect(slider?.getAttribute('aria-valuemax')).toBe('100');
      expect(slider?.getAttribute('aria-valuenow')).toBe('0');

      const bars = slider?.querySelectorAll('span');
      expect(bars?.length).toBe(24);

      const audioEl = audioPill?.querySelector('audio') as HTMLAudioElement | null;
      expect(audioEl).toBeTruthy();
      if (audioEl && slider) {
        Object.defineProperty(audioEl, 'duration', { value: 40, configurable: true });
        await dispatch(audioEl, new Event('loadedmetadata'));
        expect(slider.getAttribute('aria-valuemax')).toBe('40');

        vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
          left: 0,
          right: 200,
          width: 200,
          top: 0,
          bottom: 20,
          height: 20,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        });

        await dispatch(
          slider,
          new MouseEvent('click', { clientX: 100, bubbles: true, cancelable: true }),
        );

        expect(audioEl.currentTime).toBe(20);
        expect(slider.getAttribute('aria-valuenow')).toBe('20');
      }

      view.unmount();
    });

    it('interleaves [[attachment:...]], ![alt](attachment:...), and [[widget:...]] inline without footer duplication', async () => {
      const attachments: ChatAttachment[] = [
        {
          id: 'att-img',
          kind: 'image',
          name: 'diagram.png',
          mimeType: 'image/png',
          url: 'https://example.com/diagram.png',
        },
        {
          id: 'att-doc',
          kind: 'file',
          name: 'report.pdf',
          mimeType: 'application/pdf',
          url: 'https://example.com/report.pdf',
          sizeBytes: 2048,
        },
        {
          id: 'att-footer',
          kind: 'file',
          name: 'appendix.txt',
          mimeType: 'text/plain',
          url: 'https://example.com/appendix.txt',
          sizeBytes: 512,
        },
      ];

      const renderWidget = vi.fn((specOrId: unknown) => (
        <div data-testid={`rendered-widget-${String(specOrId)}`}>Widget {String(specOrId)}</div>
      ));

      const markdown = [
        'Here is the diagram ![Architecture](attachment:att-img) and report [[attachment:report.pdf]].',
        '',
        '[[widget:w-inline]]',
      ].join('\n');

      const view = await render(
        <RichMessageBody
          content={markdown}
          attachments={attachments}
          widgetIds={['w-inline', 'w-footer']}
          renderWidget={renderWidget}
        />,
      );

      // Inline image and inline file pill rendered once each (not duplicated in footer)
      expect(view.container.querySelectorAll('[data-testid="chat-inline-image"]').length).toBe(1);
      const filePills = view.container.querySelectorAll('[data-testid="chat-inline-file-pill"]');
      expect(filePills.length).toBe(2); // report.pdf inline + appendix.txt in footer

      const footer = view.container.querySelector('[data-testid="chat-attachments-footer"]');
      expect(footer).toBeTruthy();
      expect(footer?.textContent).toContain('appendix.txt');
      expect(footer?.textContent).not.toContain('report.pdf');
      expect(footer?.textContent).not.toContain('diagram.png');

      // w-inline rendered inline, w-footer rendered in footer only
      expect(view.container.querySelectorAll('[data-testid="rendered-widget-w-inline"]').length).toBe(1);
      expect(view.container.querySelectorAll('[data-testid="rendered-widget-w-footer"]').length).toBe(1);
      const footerWidgets = view.container.querySelector('[data-testid="chat-inline-widgets"]');
      expect(footerWidgets?.textContent).toContain('Widget w-footer');
      expect(footerWidgets?.textContent).not.toContain('Widget w-inline');

      view.unmount();
    });

    it('renders prism-streaming-skeleton while streaming an unclosed prism fence and renders widget when closed', async () => {
      const renderWidget = vi.fn((specOrId: unknown) => {
        const title =
          typeof specOrId === 'object' && specOrId !== null && 'title' in specOrId
            ? String((specOrId as { title: string }).title)
            : String(specOrId);
        return <div data-testid="rendered-prism-widget">{title}</div>;
      });

      const unclosedMarkdown = 'Generating chart:\n```prism\n{"title": "Sales"';
      const streamingView = await render(
        <RichMessageBody
          content={unclosedMarkdown}
          isStreaming={true}
          renderWidget={renderWidget}
        />,
      );

      const skeleton = streamingView.container.querySelector(
        '[data-testid="prism-streaming-skeleton"]',
      );
      expect(skeleton).toBeTruthy();
      expect(streamingView.container.querySelector('[data-testid="markdown-code-block"]')).toBeNull();
      expect(renderWidget).not.toHaveBeenCalled();

      streamingView.unmount();

      const closedMarkdown = 'Generating chart:\n```prism\n{"title": "Sales"}\n```';
      const completedView = await render(
        <RichMessageBody
          content={closedMarkdown}
          isStreaming={false}
          renderWidget={renderWidget}
        />,
      );

      expect(
        completedView.container.querySelector('[data-testid="prism-streaming-skeleton"]'),
      ).toBeNull();
      expect(
        completedView.container.querySelector('[data-testid="chat-inline-prism-fence"]'),
      ).toBeTruthy();
      expect(
        completedView.container.querySelector('[data-testid="rendered-prism-widget"]')?.textContent,
      ).toBe('Sales');

      completedView.unmount();
    });
  });
});
