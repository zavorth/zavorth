import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DurableProgressCard,
} from '../../../apps/zavorth-desktop/src/thread/DurableProgressCard';
import {
  saveDurableProgressState,
  loadDurableProgressState,
  type DurableProgressCardModel,
} from '../../../apps/zavorth-desktop/src/thread/durableProgressModel';
import {
  AskQuestionCard,
} from '../../../apps/zavorth-desktop/src/thread/AskQuestionCard';
import type { AskQuestionModel } from '../../../apps/zavorth-desktop/src/thread/askQuestionModel';
import {
  InThreadApprovalCard,
} from '../../../apps/zavorth-desktop/src/thread/InThreadApprovalCard';

describe('DurableProgressCard and AskQuestionCard (F11.5)', () => {

  describe('DurableProgressCard', () => {
    const sampleModel: DurableProgressCardModel = {
      taskId: 'task-12345678-abcd',
      title: 'Running Database Migration and Index Rebuild',
      status: 'running',
      progressPercentage: 65,
      currentStep: 'Applying WAL schema updates',
      steps: [
        { id: 'step-1', label: 'Verify database integrity', status: 'done' },
        { id: 'step-2', label: 'Execute WAL migration', status: 'active' },
        { id: 'step-3', label: 'Rebuild vector indexes', status: 'pending' },
      ],
      touchedFiles: [
        { path: 'src/storage/Database.ts', action: 'modified' },
        { path: 'data/zavorth.db', action: 'modified' },
      ],
      startedAt: '2026-09-16T00:00:00Z',
      updatedAt: '2026-09-16T00:05:00Z',
    };

    it('renders task title, progress percentage, steps, and touched files', () => {
      const markup = renderToStaticMarkup(
        React.createElement(DurableProgressCard, {
          model: sampleModel,
        })
      );

      expect(markup).toContain('Running Database Migration and Index Rebuild');
      expect(markup).toContain('65%');
      expect(markup).toContain('Verify database integrity');
      expect(markup).toContain('Execute WAL migration');
      expect(markup).toContain('src/storage/Database.ts');
      expect(markup).toContain('RUNNING');
    });

    it('saves and loads progress state for resilient F5 rehydration', () => {
      const memoryStorage: Record<string, string> = {};
      const fakeWindow = {
        localStorage: {
          setItem: (k: string, v: string) => { memoryStorage[k] = v; },
          getItem: (k: string) => memoryStorage[k] || null,
          removeItem: (k: string) => { delete memoryStorage[k]; },
        },
      };

      const originalWindow = (global as Record<string, unknown>).window;
      (global as Record<string, unknown>).window = fakeWindow;

      try {
        saveDurableProgressState(sampleModel);
        const rehydrated = loadDurableProgressState(sampleModel.taskId);
        expect(rehydrated).not.toBeNull();
        expect(rehydrated?.taskId).toBe(sampleModel.taskId);
        expect(rehydrated?.progressPercentage).toBe(65);
        expect(rehydrated?.steps.length).toBe(3);
      } finally {
        (global as Record<string, unknown>).window = originalWindow;
      }
    });

    it('renders pause reason badge when paused', () => {
      const pausedModel: DurableProgressCardModel = {
        ...sampleModel,
        status: 'paused',
        pauseReason: 'Circuit breaker tripped: tool failed 3 consecutive times',
      };

      const markup = renderToStaticMarkup(
        React.createElement(DurableProgressCard, {
          model: pausedModel,
        })
      );

      expect(markup).toContain('PAUSED');
      expect(markup).toContain('Circuit breaker tripped: tool failed 3 consecutive times');
    });
  });

  describe('AskQuestionCard', () => {
    const sampleQuestion: AskQuestionModel = {
      id: 'q-98765',
      question: 'Which vector database backend should be configured?',
      options: [
        { id: 'opt-sqlite', label: 'SQLite WAL Local (Default)', hint: 'Zero external dependencies' },
        { id: 'opt-pgvector', label: 'PostgreSQL pgvector', hint: 'Requires database URI' },
      ],
      allowSkip: true,
      allowWriteIn: true,
    };

    it('renders question text, choices, write-in input, and skip button', () => {
      const markup = renderToStaticMarkup(
        React.createElement(AskQuestionCard, {
          question: sampleQuestion,
          onAnswer: () => undefined,
        })
      );

      expect(markup).toContain('Which vector database backend should be configured?');
      expect(markup).toContain('SQLite WAL Local (Default)');
      expect(markup).toContain('PostgreSQL pgvector');
      expect(markup).toContain('Skip');
      expect(markup).toContain('Submit');
    });

    it('renders answered state summary when answer is already recorded', () => {
      const answeredQuestion: AskQuestionModel = {
        ...sampleQuestion,
        answer: {
          questionId: 'q-98765',
          selectedOptionIds: ['opt-sqlite'],
          skipped: false,
          answeredAt: '2026-09-16T01:00:00Z',
        },
      };

      const markup = renderToStaticMarkup(
        React.createElement(AskQuestionCard, {
          question: answeredQuestion,
          onAnswer: () => undefined,
        })
      );

      expect(markup).toContain('SQLite WAL Local (Default)');
      expect(markup).toContain('zvd-ask-question-card--answered');
    });
  });

  describe('InThreadApprovalCard countdown timer (16.1.2)', () => {
    it('renders countdown timer and countdown bar when expiresAt is set', () => {
      const futureExpiry = new Date(Date.now() + 25000).toISOString();
      const markup = renderToStaticMarkup(
        React.createElement(InThreadApprovalCard, {
          id: 'approval-countdown-1',
          title: 'Execute dangerous shell script',
          risk: 'high',
          surfaceProjection: {
            expiresAt: futureExpiry,
            timeoutSeconds: 30,
          },
          onDecide: () => undefined,
          onOpenReview: () => undefined,
        })
      );

      expect(markup).toContain('zvd-approval-countdown');
      expect(markup).toContain('remaining until auto-denial');
    });
  });
});
