// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  ActionApprovalCard,
  EffortPanel,
  TurnTokenomicsBadge,
  MessageBubble,
  ChatThread,
  CANONICAL_EFFORT_CONFIGS,
  normalizeEffortAlias,
  type ChatMessage,
  type ApprovalRequest,
  type TurnTokenomics,
} from '../src/features/chat';
import { changeInput, click, render } from './harness';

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

    const customQuestions = [
      {
        id: 'q-strategy',
        question: 'Choose a rollout strategy',
        isMultiSelect: false,
        options: [
          { id: 'opt-canary', label: 'Canary 25%' },
          { id: 'opt-full', label: 'Full rollout' },
        ],
        allowWriteIn: false,
      },
    ];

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
      view.unmount();
    });

    it('never approves a request with questions when no answer or feedback handler is provided', async () => {
      const handleApprove = vi.fn();
      const handleReject = vi.fn();
      const view = await render(
        <ActionApprovalCard
          request={{ ...mockRequest, questions: customQuestions }}
          onApprove={handleApprove}
          onReject={handleReject}
        />,
      );

      const option = Array.from(view.container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Canary 25%'),
      );
      expect(option).toBeTruthy();
      await click(option!);

      const confirm = Array.from(view.container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Confirm'),
      );
      expect(confirm).toBeFalsy();
      expect(
        view.container.querySelector('button[title="Approve and execute immediately"]'),
      ).toBeFalsy();
      expect(handleApprove).not.toHaveBeenCalled();
      expect(handleReject).not.toHaveBeenCalled();

      view.unmount();
    });

    it('answers a request with questions through the feedback handler without approving it', async () => {
      const handleApprove = vi.fn();
      const handleFeedback = vi.fn();
      const view = await render(
        <ActionApprovalCard
          request={{ ...mockRequest, questions: customQuestions }}
          onApprove={handleApprove}
          onReject={vi.fn()}
          onFeedback={handleFeedback}
        />,
      );

      const option = Array.from(view.container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Canary 25%'),
      );
      expect(option).toBeTruthy();
      await click(option!);

      const confirm = Array.from(view.container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Confirm'),
      );
      expect(confirm).toBeTruthy();
      await click(confirm!);

      expect(handleFeedback).toHaveBeenCalledExactlyOnceWith('appr-123', 'opt-canary');
      expect(handleApprove).not.toHaveBeenCalled();

      view.unmount();
    });

    it('keeps binary approvals without questions on the approve/reject actions', async () => {
      const handleApprove = vi.fn();
      const handleReject = vi.fn();
      const view = await render(
        <ActionApprovalCard
          request={mockRequest}
          onApprove={handleApprove}
          onReject={handleReject}
        />,
      );

      const approve = view.container.querySelector('button[title="Approve and execute immediately"]');
      const reject = view.container.querySelector('button[title="Reject execution"]');
      expect(approve).toBeTruthy();
      expect(reject).toBeTruthy();

      await click(approve!);
      expect(handleApprove).toHaveBeenCalledExactlyOnceWith('appr-123');
      await click(reject!);
      expect(handleReject).toHaveBeenCalledExactlyOnceWith('appr-123');

      view.unmount();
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
});
