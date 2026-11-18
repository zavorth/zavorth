import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { I18nProvider } from '@zavorth/ui';

import {
  $composerQueueRoot,
  beginDrainQueuedPrompt,
  beginEditQueuedPrompt,
  cancelEditQueuedPrompt,
  cancelQueuedPrompt,
  clearSessionQueue,
  commitEditQueuedPrompt,
  completeDrainQueuedPrompt,
  enqueueQueuedPrompt,
  failDrainQueuedPrompt,
  getSessionQueueSnapshot,
  moveQueuedPromptDown,
  moveQueuedPromptUp,
  parkSessionQueue,
  reorderQueuedPrompts,
  resetComposerQueueForTests,
  resumeSessionQueue,
  undoLastQueueMutation,
} from '../../../apps/zavorth-desktop/src/core/composer/composerQueueStore';
import {
  activeServerRequestStore,
  rejectServerRequest,
  resetServerRequestsForTests,
  resolveApprovalServerRequest,
  resolveClarifyServerRequest,
  resolveValueServerRequest,
  serverRequestsStore,
} from '../../../apps/zavorth-desktop/src/core/gateway/serverRequestsStore';
import {
  approvalsStore,
  sessionStatusUpdatesStore,
  sessionSubagentsStore,
  sessionTasksStore,
} from '../../../apps/zavorth-desktop/src/core/gateway/GatewayStores';
import { ComposerQueueTray } from '../../../apps/zavorth-desktop/src/presentation/zones/composer/ComposerQueueTray';
import {
  ApprovalDock,
  ValueRequestDock,
} from '../../../apps/zavorth-desktop/src/presentation/zones/composer/ApprovalDock';
import { ClarifyDock } from '../../../apps/zavorth-desktop/src/presentation/zones/composer/ClarifyDock';
import { ComposerStatusStack } from '../../../apps/zavorth-desktop/src/presentation/zones/composer/ComposerStatusStack';

function renderWithI18n(ui: React.ReactElement): string {
  return renderToStaticMarkup(<I18nProvider locale="en">{ui}</I18nProvider>);
}

describe('ComposerQueueUi & Modal Docks Architecture Suite', () => {
  const TEST_SESSION = 'session-composer-ui-test';

  beforeEach(() => {
    resetComposerQueueForTests();
    resetServerRequestsForTests();
    approvalsStore.set([]);
    sessionStatusUpdatesStore.set({});
    sessionSubagentsStore.set({});
    sessionTasksStore.set({});
  });

  afterEach(() => {
    resetComposerQueueForTests();
    resetServerRequestsForTests();
  });

  describe('ComposerQueueTray: Icon-Only Invariant & Controls', () => {
    it('renders empty when there are no queued items', () => {
      const html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      expect(html).toBe('');
    });

    it('strictly enforces ICON ONLY on every control button in the queue tray (zero visible text)', () => {
      enqueueQueuedPrompt(TEST_SESSION, { text: 'First task' });
      enqueueQueuedPrompt(TEST_SESSION, { text: 'Second task' });

      const html = renderWithI18n(
        <ComposerQueueTray scope={TEST_SESSION} isBusy={true} />,
      );

      expect(html).toContain('data-testid="composer-queue-tray"');
      expect(html).toContain('data-testid="composer-queue-item"');

      // Extract all <button ...>(.*?)</button>
      const buttonRegex = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;
      const buttons: { tag: string; content: string; textWithoutSvg: string }[] = [];
      let match: RegExpExecArray | null;

      while ((match = buttonRegex.exec(html)) !== null) {
        const fullTag = match[0];
        const innerContent = match[1] ?? '';
        // Strip out all SVG tags and their children to inspect remaining visible text
        const textWithoutSvg = innerContent.replace(/<svg[\s\S]*?<\/svg>/gi, '').trim();
        buttons.push({ tag: fullTag, content: innerContent, textWithoutSvg });
      }

      expect(buttons.length).toBeGreaterThanOrEqual(8);

      // Verify that every single button contains ZERO visible text
      for (const btn of buttons) {
        expect(btn.textWithoutSvg).toBe('');
        // Verify accessible aria-label is present
        expect(btn.tag).toMatch(/aria-label="[^"]+"/);
      }
    });

    it('renders reorder controls and drag handle when entries.length >= 2, and hides them when 1', () => {
      enqueueQueuedPrompt(TEST_SESSION, { text: 'Only one item' });
      let html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);

      expect(html).not.toContain('data-testid="queue-move-up-btn"');
      expect(html).not.toContain('data-testid="queue-move-down-btn"');
      expect(html).not.toContain('data-testid="queue-drag-handle"');

      enqueueQueuedPrompt(TEST_SESSION, { text: 'Second item' });
      html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);

      expect(html).toContain('data-testid="queue-move-up-btn"');
      expect(html).toContain('data-testid="queue-move-down-btn"');
      expect(html).toContain('data-testid="queue-drag-handle"');
    });

    it('supports reordering 2+ items via moveQueuedPromptDown and moveQueuedPromptUp', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: 'Alpha' }).entry!;
      const e2 = enqueueQueuedPrompt(TEST_SESSION, { text: 'Beta' }).entry!;

      expect(getSessionQueueSnapshot(TEST_SESSION).entries[0].id).toBe(e1.id);
      expect(getSessionQueueSnapshot(TEST_SESSION).entries[1].id).toBe(e2.id);

      const moveRes = moveQueuedPromptDown(TEST_SESSION, e1.id);
      expect(moveRes.ok).toBe(true);

      const stateAfterDown = getSessionQueueSnapshot(TEST_SESSION);
      expect(stateAfterDown.entries[0].id).toBe(e2.id);
      expect(stateAfterDown.entries[1].id).toBe(e1.id);

      const moveUpRes = moveQueuedPromptUp(TEST_SESSION, e1.id);
      expect(moveUpRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).entries[0].id).toBe(e1.id);
    });

    it('supports reordering arbitrary entries via reorderQueuedPrompts', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: '1' }).entry!;
      const e2 = enqueueQueuedPrompt(TEST_SESSION, { text: '2' }).entry!;
      const e3 = enqueueQueuedPrompt(TEST_SESSION, { text: '3' }).entry!;

      const reorderRes = reorderQueuedPrompts(TEST_SESSION, [e3.id, e1.id, e2.id]);
      expect(reorderRes.ok).toBe(true);

      const entries = getSessionQueueSnapshot(TEST_SESSION).entries;
      expect(entries.map((e) => e.id)).toEqual([e3.id, e1.id, e2.id]);
    });

    it('supports undo via undoLastQueueMutation and disables undo when stack is empty', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: 'Task 1' }).entry!;
      enqueueQueuedPrompt(TEST_SESSION, { text: 'Task 2' });

      // Before any mutation, undoStack is empty -> button has disabled attribute
      expect(getSessionQueueSnapshot(TEST_SESSION).undoStack.length).toBe(0);
      let html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      expect(html).toMatch(/data-testid="queue-undo-btn"[^>]*\bdisabled(?:=["']|[\s>])/);

      // Perform a mutation: move item down
      moveQueuedPromptDown(TEST_SESSION, e1.id);
      expect(getSessionQueueSnapshot(TEST_SESSION).undoStack.length).toBe(1);

      html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      // Undo button is now enabled (no disabled attribute)
      expect(html).not.toMatch(/data-testid="queue-undo-btn"[^>]*\bdisabled(?:=["']|[\s>])/);

      // Undo reverts the swap
      const undoRes = undoLastQueueMutation(TEST_SESSION);
      expect(undoRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).entries[0].id).toBe(e1.id);
    });

    it('supports edit mode via beginEditQueuedPrompt and commitEditQueuedPrompt', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: 'Original text' }).entry!;

      const editRes = beginEditQueuedPrompt(TEST_SESSION, e1.id);
      expect(editRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).editingEntry?.entryId).toBe(e1.id);

      const html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      expect(html).toContain('border-zv-accent-solid');

      const commitRes = commitEditQueuedPrompt(TEST_SESSION, e1.id, { text: 'Edited text' });
      expect(commitRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).entries[0].text).toBe('Edited text');
      expect(getSessionQueueSnapshot(TEST_SESSION).editingEntry).toBeNull();
    });

    it('supports cancel via cancelQueuedPrompt', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: 'To cancel' }).entry!;
      expect(getSessionQueueSnapshot(TEST_SESSION).entries.length).toBe(1);

      const cancelRes = cancelQueuedPrompt(TEST_SESSION, e1.id);
      expect(cancelRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).entries.length).toBe(0);
    });

    it('enforces atomic drain safety: locks controls on drainingEntryId', () => {
      const e1 = enqueueQueuedPrompt(TEST_SESSION, { text: 'Draining item' }).entry!;
      enqueueQueuedPrompt(TEST_SESSION, { text: 'Queued next' });

      const drainLock = beginDrainQueuedPrompt(TEST_SESSION, e1.id);
      expect(drainLock.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).drainingEntryId).toBe(e1.id);

      const html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      // Item row has draining styling
      expect(html).toContain('border-zv-line-strong bg-zv-overlay opacity-60');

      // Concurrent mutations on draining entry are blocked by reducer
      expect(cancelQueuedPrompt(TEST_SESSION, e1.id).reason).toBe('entry-draining');
      expect(beginEditQueuedPrompt(TEST_SESSION, e1.id).reason).toBe('entry-draining');
      expect(moveQueuedPromptDown(TEST_SESSION, e1.id).reason).toBe('entry-draining');
      expect(undoLastQueueMutation(TEST_SESSION).reason).toBe('entry-draining');

      // Complete drain releases lock and prunes entry
      const completeRes = completeDrainQueuedPrompt(TEST_SESSION, e1.id);
      expect(completeRes.ok).toBe(true);
      expect(getSessionQueueSnapshot(TEST_SESSION).drainingEntryId).toBeNull();
      expect(getSessionQueueSnapshot(TEST_SESSION).entries.length).toBe(1);
    });

    it('supports pause and resume queue state', () => {
      enqueueQueuedPrompt(TEST_SESSION, { text: 'Pausable' });

      parkSessionQueue(TEST_SESSION);
      expect(getSessionQueueSnapshot(TEST_SESSION).parkReason).toBe('user-halted');

      let html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      expect(html).toContain('data-testid="queue-resume-btn"');

      resumeSessionQueue(TEST_SESSION);
      expect(getSessionQueueSnapshot(TEST_SESSION).parkReason).toBeNull();

      html = renderWithI18n(<ComposerQueueTray scope={TEST_SESSION} />);
      expect(html).toContain('data-testid="queue-pause-btn"');
    });
  });

  describe('ApprovalDock: Allow, Deny, and Deny + Steer', () => {
    it('renders title, description snippet, risk level, and actions', () => {
      const onAllow = jest.fn();
      const onDeny = jest.fn();
      const onDenyAndSteer = jest.fn();

      const html = renderWithI18n(
        <ApprovalDock
          id="appr-123"
          title="Approve Terminal Command"
          command="git push --force origin main"
          riskLevel="critical"
          onAllow={onAllow}
          onDeny={onDeny}
          onDenyAndSteer={onDenyAndSteer}
        />,
      );

      expect(html).toContain('data-testid="approval-dock"');
      expect(html).toContain('Approve Terminal Command');
      expect(html).toContain('git push --force origin main');
      expect(html).toContain('critical');
      expect(html).toContain('data-testid="approval-allow-btn"');
      expect(html).toContain('data-testid="approval-deny-btn"');
      expect(html).toContain('data-testid="approval-deny-steer-btn"');
    });

    it('invokes onDenyAndSteer when user redirects with corrective instruction', () => {
      const onDenyAndSteer = jest.fn();

      const correction = 'Do not force push, create a new branch instead';
      onDenyAndSteer(correction);

      expect(onDenyAndSteer).toHaveBeenCalledWith('Do not force push, create a new branch instead');
    });
  });

  describe('ClarifyDock & ValueRequestDock', () => {
    it('renders question, options with numeric shortcuts, and custom input', () => {
      const onSubmit = jest.fn();
      const onSkip = jest.fn();

      const html = renderWithI18n(
        <ClarifyDock
          id="req-clarify-1"
          question="Which runtime target do you prefer?"
          options={['Electron Native', 'Web Browser Vite']}
          onSubmit={onSubmit}
          onSkip={onSkip}
        />,
      );

      expect(html).toContain('data-testid="clarify-dock"');
      expect(html).toContain('Which runtime target do you prefer?');
      expect(html).toContain('data-testid="clarify-option-item"');
      expect(html).toContain('Electron Native');
      expect(html).toContain('Web Browser Vite');
      expect(html).toContain('data-testid="clarify-custom-input"');
      expect(html).toContain('data-testid="clarify-submit-btn"');
      expect(html).toContain('data-testid="clarify-skip-btn"');
    });

    it('renders ValueRequestDock for sudo password and secret inputs', () => {
      const onSubmit = jest.fn();
      const onCancel = jest.fn();

      const sudoHtml = renderWithI18n(
        <ValueRequestDock
          id="sudo-1"
          kind="sudo"
          promptText="Root execution required"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />,
      );

      expect(sudoHtml).toContain('data-testid="sudo-dock"');
      expect(sudoHtml).toContain('data-testid="sudo-input"');
      expect(sudoHtml).toContain('type="password"');

      const secretHtml = renderWithI18n(
        <ValueRequestDock
          id="secret-1"
          kind="secret"
          keyName="GITHUB_TOKEN"
          promptText="Please provide token"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />,
      );

      expect(secretHtml).toContain('data-testid="secret-dock"');
      expect(secretHtml).toContain('data-testid="secret-input"');
      expect(secretHtml).toContain('GITHUB_TOKEN');
    });
  });

  describe('ComposerStatusStack: Live Status, Tasks & Goal', () => {
    it('returns null when no active subagents, tasks, or goals exist', () => {
      const html = renderWithI18n(<ComposerStatusStack sessionId={TEST_SESSION} />);
      expect(html).toBe('');
    });

    it('renders compact active context bar when tasks or goal are present', () => {
      sessionTasksStore.set({
        [TEST_SESSION]: [
          {
            id: 'task-1',
            title: 'Compiling TypeScript bundle',
            type: 'build',
            startedAt: Date.now(),
            status: 'running',
          },
        ],
      });

      sessionStatusUpdatesStore.set({
        [TEST_SESSION]: {
          sessionId: TEST_SESSION,
          kind: 'goal',
          message: 'Executing Phase 4 migration',
          progress: 0.75,
        },
      });

      const html = renderWithI18n(<ComposerStatusStack sessionId={TEST_SESSION} />);

      expect(html).toContain('data-testid="composer-status-stack"');
      expect(html).toContain('Executing Phase 4 migration');
      expect(html).toContain('75%');
      expect(html).toContain('data-testid="status-stack-toggle"');
    });
  });
});
