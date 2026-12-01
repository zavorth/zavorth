import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { I18nProvider } from '@zavorth/ui';

import {
  packSessionBundle,
  unpackSessionBundle,
  computeSha256,
  downloadSessionBundleFile,
  type BundlePackInput,
} from '../../../apps/zavorth-desktop/src/core/session/sessionBundleCodec';

import {
  $isRewindModalOpen,
  $isWorktreeDialogOpen,
  $annotationMode,
  $annotateStack,
  $pendingPinAttachments,
  $activeSideQuery,
  openRewindModal,
  closeRewindModal,
  openWorktreeDialog,
  closeWorktreeDialog,
  setAnnotationMode,
  toggleAnnotationMode,
  addAnnotatePin,
  updateAnnotatePinNote,
  removeAnnotatePin,
  clearAnnotatePins,
  attachPinToComposer,
  consumePendingPinAttachments,
  setActiveSideQuery,
  clearActiveSideQuery,
  resetPreviewOverlayStoreForTests,
} from '../../../apps/zavorth-desktop/src/core/workspace/previewOverlayStore';

import {
  $worktreesByCwd,
  $activeCwdByPanel,
  setActiveCwdForPanel,
  getActiveCwdForPanel,
  resetCodingStatusStoreForTests,
} from '../../../apps/zavorth-desktop/src/core/workspace/codingStatusStore';

import {
  sessionCheckpointLedger,
  $checkpointsBySession,
} from '../../../apps/zavorth-desktop/src/core/session/checkpointClient';

import {
  $studioViewMode,
  $studioOpenTabs,
} from '../../../apps/zavorth-desktop/src/core/studio/StudioStore';
import { RewindModal } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/RewindModal';
import { WorktreeDialog } from '../../../apps/zavorth-desktop/src/presentation/zones/studio/WorktreeDialog';
import { PreviewAnnotationOverlay } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/PreviewAnnotationOverlay';
import { ZavorthStudioPane } from '../../../apps/zavorth-desktop/src/presentation/zones/studio/ZavorthStudioPane';

function renderWithI18n(ui: React.ReactElement): string {
  return renderToStaticMarkup(<I18nProvider locale="en">{ui}</I18nProvider>);
}

describe('Wave 3 Phase 3 Marcos 3.1-3.2: Studio, Rewind & Isolated Worktrees', () => {
  beforeEach(() => {
    resetPreviewOverlayStoreForTests();
    resetCodingStatusStoreForTests();
    sessionCheckpointLedger.clearAll();
  });

  describe('sessionBundleCodec (.zsession format, SHA-256 integrity & compression)', () => {
    it('computes valid 64-char hexadecimal SHA-256 digests', async () => {
      const digest = await computeSha256('Zavorth Unified Surfaces Session');
      expect(digest).toHaveLength(64);
      expect(digest).toMatch(/^[a-f0-9]{64}$/);
    });

    it('packs and unpacks session bundles preserving data and checksum integrity', async () => {
      const input: BundlePackInput = {
        sessionId: 'test-session-001',
        title: 'Wave 3 Testing Session',
        workspaceCwd: 'C:/DEV WORKSPACE',
        model: 'gemini-1.5-pro',
        createdAt: 1700000000000,
        turnCount: 2,
        messageCount: 2,
        snapshotCount: 2,
        messages: [
          {
            id: 'msg-1',
            role: 'user',
            content: 'Build the rewind modal',
            createdAt: 1700000010000,
            turnIndex: 0,
          },
          {
            id: 'msg-2',
            role: 'assistant',
            content: 'Implemented RewindModal with 3 scopes',
            createdAt: 1700000020000,
            turnIndex: 0,
          },
        ],
        checkpoints: [
          {
            id: 'cp-0',
            sessionId: 'test-session-001',
            turnIndex: 0,
            turnId: 'turn-0',
            createdAt: 1700000020000,
            summary: 'Initial prompt turn',
            messageIds: ['msg-1', 'msg-2'],
            filesModified: ['src/RewindModal.tsx'],
          },
        ],
        workspaceState: {
          workspaceCwd: 'C:/DEV WORKSPACE',
          modifiedFiles: ['src/RewindModal.tsx'],
        },
      };

      const packed = await packSessionBundle(input);
      expect(packed.manifest.bundleVersion).toBe('1.0.0');
      expect(packed.manifest.sessionId).toBe('test-session-001');
      expect(packed.manifest.payloadChecksum).toMatch(/^sha256:[a-f0-9]{64}$/);
      expect(packed.compressedBytes.length).toBeGreaterThan(0);

      const unpacked = await unpackSessionBundle(packed.compressedBytes);
      expect(unpacked.manifest.sessionId).toBe('test-session-001');
      expect(unpacked.messages).toHaveLength(2);
      expect(unpacked.messages[0]?.content).toBe('Build the rewind modal');
      expect(unpacked.checkpoints).toHaveLength(1);
      expect(unpacked.checkpoints[0]?.filesModified).toEqual(['src/RewindModal.tsx']);
    });

    it('downloadSessionBundleFile executes safely without crashing', () => {
      expect(() => {
        downloadSessionBundleFile({
          compressedBytes: new Uint8Array([1, 2, 3]),
          manifest: { sessionId: 'test-session-abc' },
        });
      }).not.toThrow();
    });
  });

  describe('previewOverlayStore (Nanostores, pin stack & /btw side query)', () => {
    it('manages modal visibility states reactively', () => {
      expect($isRewindModalOpen.get()).toBe(false);
      openRewindModal();
      expect($isRewindModalOpen.get()).toBe(true);
      closeRewindModal();
      expect($isRewindModalOpen.get()).toBe(false);

      expect($isWorktreeDialogOpen.get()).toBe(false);
      openWorktreeDialog();
      expect($isWorktreeDialogOpen.get()).toBe(true);
      closeWorktreeDialog();
      expect($isWorktreeDialogOpen.get()).toBe(false);
    });

    it('manages annotation mode and pin stack operations', () => {
      expect($annotationMode.get()).toBe(false);
      toggleAnnotationMode();
      expect($annotationMode.get()).toBe(true);
      setAnnotationMode(false);
      expect($annotationMode.get()).toBe(false);

      const pin1 = addAnnotatePin({
        note: 'Header spacing is too large',
        rect: { x: 50, y: 10, width: 0, height: 0 },
      });
      expect(pin1.number).toBe(1);
      expect($annotateStack.get().pins).toHaveLength(1);

      const pin2 = addAnnotatePin({
        note: 'Fix font size',
        rect: { x: 20, y: 80, width: 0, height: 0 },
      });
      expect(pin2.number).toBe(2);
      expect($annotateStack.get().pins).toHaveLength(2);

      updateAnnotatePinNote(pin1.id, 'Updated note for pin 1');
      expect($annotateStack.get().pins[0]?.note).toBe('Updated note for pin 1');

      attachPinToComposer(pin1);
      expect($pendingPinAttachments.get()).toHaveLength(1);
      const consumed = consumePendingPinAttachments();
      expect(consumed).toHaveLength(1);
      expect($pendingPinAttachments.get()).toHaveLength(0);

      removeAnnotatePin(pin2.id);
      expect($annotateStack.get().pins).toHaveLength(1);

      clearAnnotatePins();
      expect($annotateStack.get().pins).toHaveLength(0);
    });

    it('manages /btw active side query state', () => {
      expect($activeSideQuery.get()).toBeNull();

      setActiveSideQuery({
        id: 'q-1',
        query: 'What is CSP?',
        answer: 'Content Security Policy isolates runtime resources.',
        status: 'ready',
      });
      expect($activeSideQuery.get()?.query).toBe('What is CSP?');

      clearActiveSideQuery();
      expect($activeSideQuery.get()).toBeNull();
    });
  });

  describe('codingStatusStore (Worktrees & Panel CWD)', () => {
    it('manages panel CWD associations reactively', () => {
      expect(getActiveCwdForPanel('studio', 'default/path')).toBe('default/path');
      setActiveCwdForPanel('studio', 'C:/worktree-feat');
      expect(getActiveCwdForPanel('studio')).toBe('C:/worktree-feat');
      expect($activeCwdByPanel.get()['studio']).toBe('C:/worktree-feat');
    });
  });

  describe('RewindModal Component', () => {
    it('renders empty state when session has no recorded checkpoints', () => {
      const html = renderWithI18n(
        <RewindModal sessionId="empty-sess" isOpen={true} />,
      );

      expect(html).toContain('Rewind session');
      expect(html).toContain('Press Esc twice when composer is empty');
      expect(html).toContain('No checkpoints recorded yet in this session');
      expect(html).toContain('Export .zsession');
    });

    it('renders all 3 explicit rollback scopes and checkpoint details with files modified', () => {
      sessionCheckpointLedger.registerCheckpoint({
        id: 'cp-turn-1',
        sessionId: 'active-session',
        turnIndex: 1,
        turnId: 'turn-1',
        createdAt: 1700000000000,
        summary: 'Added user authentication flow',
        messageIds: ['m1', 'm2'],
        filesModified: ['src/auth/login.ts', 'src/auth/token.ts'],
      });

      const html = renderWithI18n(
        <RewindModal sessionId="active-session" isOpen={true} />,
      );

      // Scopes
      expect(html).toContain('Conversation only');
      expect(html).toContain('Files only');
      expect(html).toContain('Conversation + files');

      // Checkpoint content
      expect(html).toContain('Added user authentication flow');
      expect(html).toContain('2 files affected');
      expect(html).toContain('src/auth/login.ts');
      expect(html).toContain('src/auth/token.ts');

      // Action buttons
      expect(html).toContain('Restore checkpoint');
      expect(html).toContain('Export .zsession');
    });

    it('returns null when isOpen is false', () => {
      const html = renderWithI18n(
        <RewindModal sessionId="hidden-sess" isOpen={false} />,
      );
      expect(html).toBe('');
    });
  });

  describe('WorktreeDialog Component', () => {
    it('renders dialog with active cwd, branch input and empty state when repo has only main', () => {
      $worktreesByCwd.set({
        'C:/DEV/repo': [
          {
            path: 'C:/DEV/repo',
            branch: 'main',
            isMain: true,
            detached: false,
            locked: false,
          },
        ],
      });

      const html = renderWithI18n(
        <WorktreeDialog cwd="C:/DEV/repo" isOpen={true} />,
      );

      expect(html).toContain('Isolated Worktrees');
      expect(html).toContain('Working directory: C:/DEV/repo');
      expect(html).toContain('Branch name (e.g. feat/ui-polish)');
      expect(html).toContain('New worktree');
      expect(html).toContain('Using main repository working tree');
    });

    it('renders isolated worktrees list with branch name, path, and discard control', () => {
      $worktreesByCwd.set({
        'C:/DEV/repo': [
          {
            path: 'C:/DEV/repo',
            branch: 'main',
            isMain: true,
            detached: false,
            locked: false,
          },
          {
            path: 'C:/DEV/repo/.worktrees/feat-polish',
            branch: 'feat/polish',
            isMain: false,
            detached: false,
            locked: false,
          },
        ],
      });

      const html = renderWithI18n(
        <WorktreeDialog cwd="C:/DEV/repo" isOpen={true} />,
      );

      expect(html).toContain('feat/polish');
      expect(html).toContain('C:/DEV/repo/.worktrees/feat-polish');
      expect(html).toContain('Discard');
    });
  });

  describe('PreviewAnnotationOverlay Component', () => {
    it('renders pin annotation hint, pin label, note placeholder, and attach button', () => {
      addAnnotatePin({
        note: 'Header contrast adjustment needed',
        rect: { x: 40, y: 30, width: 0, height: 0 },
      });

      const html = renderWithI18n(
        <PreviewAnnotationOverlay isActive={true} />,
      );

      expect(html).toContain('Click anywhere in the preview to drop a numbered visual pin');
      expect(html).toContain('Pin #1');
      expect(html).toContain('Describe what should change at pin #1...');
      expect(html).toContain('Attach pin to composer');
      expect(html).toContain('Clear pins');
    });

    it('returns null when isActive is false', () => {
      const html = renderWithI18n(
        <PreviewAnnotationOverlay isActive={false} />,
      );
      expect(html).toBe('');
    });
  });

  describe('ZavorthStudioPane Multi-Viewport & CSP Sandboxing', () => {
    it('renders Studio with responsive-3x option, CSP notice, and hardened iframe sandbox', () => {
      $studioViewMode.set('canvas');
      $studioOpenTabs.set([
        {
          id: 'test-preview',
          path: 'app.html',
          name: 'app.html',
          language: 'html',
          content: '<h1>Testing Sandbox</h1>',
          originalContent: '<h1>Testing Sandbox</h1>',
          isDirty: false,
          revision: 1,
        },
      ]);

      const html = renderWithI18n(<ZavorthStudioPane />);

      // Viewport mode switchers
      expect(html).toContain('Single');
      expect(html).toContain('Responsive 3x');

      // CSP Notice in bottom utility pill
      expect(html).toContain('Sandboxed frame (network isolated)');

      // Hardened iframe sandbox
      expect(html).toContain('sandbox="allow-scripts"');

      // CSP meta tag in iframe srcDoc
      expect(html).toContain('Content-Security-Policy');
      expect(html).toContain("default-src &#x27;self&#x27; &#x27;unsafe-inline&#x27; data:; connect-src &#x27;none&#x27;;");
    });
  });
});
