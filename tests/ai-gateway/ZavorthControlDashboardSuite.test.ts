import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IconRocket } from '@tabler/icons-react';
// The popover's command icon is a component (the no-emoji doctrine); the
// deploy command wears the library's rocket mark.
const DeployIcon = IconRocket;
import {
  ZavorthControlChatComposer,
  DEFAULT_AVAILABLE_MODELS,
  type ComposerAttachment,
  type ModelOption,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.js';
import {
  ZavorthControlSlashPopover,
  type SlashCommandItem,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.js';
import {
  ZavorthControlCodeBlock,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.js';
import {
  ZavorthControlDiffViewer,
  parseUnifiedDiff,
  type DiffHunk,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.js';
import {
  ZavorthControlScrollPill,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlScrollPill.js';
import {
  ZavorthControlToastContainer,
  type ToastMessage,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToastContainer.js';
import {
  ZavorthControlChatSurface,
  parseMessageSegments,
  ZavorthControlRunControls,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.js';
import type { ZavorthGoalModel } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlGoalsTracker.js';
import type { ZavorthSwarmTopology } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSwarmVisualizer.js';


describe('ZavorthControl Dashboard UI/UX Component Suite (R1 - R7)', () => {
  // =========================================================================
  // R1: ZavorthControlChatComposer
  // =========================================================================
  describe('R1: ZavorthControlChatComposer', () => {
    it('renders default chat mode with tabs, active state, and icons', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          mode: 'chat',
          draft: 'Hello Zavorth agent',
        }),
      );

      expect(html).toContain('zv-chat-composer');
      expect(html).toContain('data-active-mode="chat"');
      expect(html).toContain('data-active-run-state="ready"');
      expect(html).toContain('aria-selected="true"');
      // The mode pills wear icon-library marks now — emojis are forbidden in
      // the front (project doctrine); the Tabler classes are the contract.
      expect(html).toContain('tabler-icon-bolt');
      expect(html).toContain('Chat');
      expect(html).toContain('tabler-icon-target');
      expect(html).toContain('Goal');
      expect(html).toContain('tabler-icon-tools');
      expect(html).toContain('Swarm');
      expect(html).toContain('Hello Zavorth agent');
      expect(html).toContain('Message for Zavorth... (type / for commands)');
    });

    it('renders goal mode with dedicated placeholder and tab selection', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          mode: 'goal',
          draft: 'Decompose repository migrations',
        }),
      );

      expect(html).toContain('data-active-mode="goal"');
      expect(html).toContain('Define your mission goal and subtasks... (type / for commands)');
      expect(html).toContain('Decompose repository migrations');
    });

    it('renders swarm mode with multi-agent placeholder and tab selection', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          mode: 'swarm',
          draft: 'Coordinate pricing and security agents',
        }),
      );

      expect(html).toContain('data-active-mode="swarm"');
      expect(html).toContain('Describe swarm task for multi-agent dispatch... (type / for commands)');
    });

    it('respects custom placeholder override', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          placeholder: 'Custom prompt instructions...',
        }),
      );

      expect(html).toContain('placeholder="Custom prompt instructions..."');
    });

    it('renders model catalog selector with providers and selected model', () => {
      const customModels: ModelOption[] = [
        { id: 'gpt-5', label: 'GPT-5', provider: 'OpenAI' },
        { id: 'claude-opus', label: 'Claude Opus', provider: 'Anthropic' },
        { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'Google' },
        { id: 'qwen-local', label: 'Qwen Local', provider: 'Local' },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          selectedModel: 'claude-opus',
          availableModels: customModels,
        }),
      );

      expect(html).toContain('tabler-icon-brain');
      expect(html).toContain('GPT-5 (OpenAI)');
      expect(html).toContain('Claude Opus (Anthropic)');
      expect(html).toContain('Gemini 2.5 Pro (Google)');
      expect(html).toContain('Qwen Local (Local)');
      expect(html).toContain('value="claude-opus"');
    });

    it('renders default available models when none are provided', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          selectedModel: 'gpt-5',
        }),
      );

      for (const model of DEFAULT_AVAILABLE_MODELS) {
        expect(html).toContain(model.id);
      }
    });

    it('renders reasoning level badge and dropdown options', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          reasoningLevel: 'deep',
        }),
      );

      expect(html).toContain('DEEP');
      expect(html).toContain('Reasoning: Low');
      expect(html).toContain('Reasoning: Medium');
      expect(html).toContain('Reasoning: Deep');
    });

    it('supports reasoningEffort prop alias for reasoning level', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          reasoningEffort: 'low',
        }),
      );

      expect(html).toContain('LOW');
    });

    it('renders file attachment chips with icons, names, byte sizes, and remove buttons', () => {
      const attachments: ComposerAttachment[] = [
        { id: 'att-1', name: 'architecture.png', size: 245760, mimeType: 'image/png' },
        { id: 'att-2', name: 'audio-note.mp3', size: 1048576, mimeType: 'audio/mpeg' },
        { id: 'att-3', name: 'screencast.mp4', size: 5242880, mimeType: 'video/mp4' },
        { id: 'att-4', name: 'server.ts', size: 4096, mimeType: 'text/typescript' },
        { id: 'att-5', name: 'report.pdf', size: 125000, mimeType: 'application/pdf' },
        { id: 'att-6', name: 'bundle.tar.gz', size: 8388608, mimeType: 'application/gzip' },
      ];

      const onRemove = () => {};

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          attachments,
          onRemoveAttachment: onRemove,
        }),
      );

      expect(html).toContain('architecture.png');
      expect(html).toContain('240.0 KB');
      // The chips wear the composer's file-type icons (Tabler), not emojis -
      // the front's no-emoji doctrine.
      expect(html).toContain('tabler-icon-eye');

      expect(html).toContain('audio-note.mp3');
      expect(html).toContain('1.0 MB');
      expect(html).toContain('tabler-icon-music');

      expect(html).toContain('screencast.mp4');
      expect(html).toContain('5.0 MB');
      expect(html).toContain('tabler-icon-video');

      expect(html).toContain('server.ts');
      expect(html).toContain('4.0 KB');
      expect(html).toContain('tabler-icon-code');

      expect(html).toContain('report.pdf');
      expect(html).toContain('122.1 KB');
      expect(html).toContain('tabler-icon-file-text');

      expect(html).toContain('bundle.tar.gz');
      expect(html).toContain('8.0 MB');
      expect(html).toContain('tabler-icon-package');

      expect(html).toContain('aria-label="Remove attachment architecture.png"');
    });

    it('renders morphing Send button in idle state when text is present', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: 'Run automated audit',
          sending: false,
        }),
      );

      expect(html).toContain('zv-btn--send');
      expect(html).toContain('data-state="idle"');
      expect(html).toContain('▲');
      expect(html).toContain('Send');
      expect(html).not.toContain('zv-btn--stop');
    });

    it('renders morphing Stop button in running state', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: 'Executing long task...',
          sending: true,
        }),
      );

      expect(html).toContain('zv-btn--stop');
      expect(html).toContain('data-state="running"');
      expect(html).toContain('data-active-run-state="in-progress"');
      expect(html).toContain('■');
      expect(html).toContain('Stop');
      expect(html).toContain('zv-compose-dock--running');
    });

    it('disables send button when draft and attachments are empty', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: '',
          attachments: [],
          sending: false,
        }),
      );

      expect(html).toContain('disabled=""');
    });

    it('enables send button when draft is empty but attachments exist', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: '',
          attachments: [{ id: 'a1', name: 'photo.jpg', size: 1024 }],
          sending: false,
        }),
      );

      // The send button should not have disabled attribute
      const sendButtonRegex = /<button[^>]*class="[^"]*zv-btn--send[^"]*"[^>]*>/;
      const match = html.match(sendButtonRegex);
      expect(match).not.toBeNull();
      if (match) {
        expect(match[0]).not.toContain('disabled');
      }
    });

    it('displays calculated token estimate based on prompt and attachments', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: 'Hello world, this is a 48 characters string test',
          attachments: [{ id: 'a1', name: 'spec.md', size: 2048 }],
        }),
      );

      // 48 chars / 4 = 12 tokens + 1 attachment * 80 tokens = 92 tokens
      expect(html).toContain('92 tokens');
    });

    it('renders explicit tokenCount or estimatedTokens when provided', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          tokenCount: 512,
          maxTokens: 4096,
        }),
      );

      expect(html).toContain('512 tokens');
      expect(html).toContain('Estimated prompt tokens (512 / 4096)');
    });

    it('applies overflow class when calculated tokens exceed maxTokens', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          tokenCount: 9000,
          maxTokens: 8192,
        }),
      );

      expect(html).toContain('zv-composer__token-counter--overflow');
    });

    it('disables all interactive controls when disabled prop is true', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          disabled: true,
          draft: 'Read only message',
        }),
      );

      expect(html).toContain('disabled=""');
    });
  });

  // =========================================================================
  // R2: ZavorthControlSlashPopover
  // =========================================================================
  describe('R2: ZavorthControlSlashPopover', () => {
    it('renders null when isOpen is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: false,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toBe('');
    });

    it('renders all default slash commands with service targets, shortcuts, and categories when open', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-slash-popover');
      expect(html).toContain('role="menu"');
      expect(html).toContain('Commands');

      // 1. /fork -> ZavorthSessionForkEngine
      expect(html).toContain('/fork');
      expect(html).toContain('Fork Conversation');
      expect(html).toContain('Branch conversation at current turn into a new isolated session');
      expect(html).toContain('Session');
      expect(html).toContain('Alt+F');

      // 2. /goal -> GoalPlaneService
      expect(html).toContain('/goal');
      expect(html).toContain('Mission Goal Plane');
      expect(html).toContain('Decompose prompt into a structured mission goal with subtasks');
      expect(html).toContain('GoalPlane');
      expect(html).toContain('Alt+G');

      // 3. /skills -> CapabilityRegistry
      expect(html).toContain('/skills');
      expect(html).toContain('Capability Registry');
      expect(html).toContain('Explore and invoke registered agent capabilities and tools');
      expect(html).toContain('Capabilities');
      expect(html).toContain('Alt+K');

      // 4. /model -> DynamicModelCatalogService
      expect(html).toContain('/model');
      expect(html).toContain('Dynamic Model Catalog');
      expect(html).toContain('Configure active model provider and reasoning depth level');
      expect(html).toContain('Models');
      expect(html).toContain('Alt+M');

      // 5. /doctor -> LiveReadinessService
      expect(html).toContain('/doctor');
      expect(html).toContain('System Diagnostics');
      expect(html).toContain('Run full readiness matrix and diagnostic health verification');
      expect(html).toContain('Diagnostics');
      expect(html).toContain('Alt+D');

      // 6. /clean -> SystemCleanupService
      expect(html).toContain('/clean');
      expect(html).toContain('System Cleanup');
      expect(html).toContain('Execute system cleanup, clear scratch data, and release memory');
      expect(html).toContain('Cleanup');
      expect(html).toContain('Alt+C');

      // Keyboard hint footer
      expect(html).toContain('navigate');
      expect(html).toContain('select');
      expect(html).toContain('dismiss');
    });

    it('filters commands by query prefix', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          filterText: '/doc',
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('/doctor');
      expect(html).toContain('System Diagnostics');
      expect(html).toContain('Filter: /doc');
      expect(html).not.toContain('/fork');
      expect(html).not.toContain('/clean');
    });

    it('filters commands by title and description keywords', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          query: 'isolated session',
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('/fork');
      expect(html).not.toContain('/doctor');
    });

    it('renders empty state message when query matches no commands', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          filterText: '/nonexistentcommand',
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('No matching commands found');
      expect(html).not.toContain('zv-slash-popover__item-cmd');
    });

    it('highlights item at selectedIndex', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          selectedIndex: 2,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-slash-popover__item--selected');
      expect(html).toContain('aria-selected="true"');
    });

    it('renders custom commands list when provided', () => {
      const customCommands: SlashCommandItem[] = [
        {
          id: 'custom-deploy',
          command: '/deploy',
          title: 'Deploy Cluster',
          description: 'Deploy workloads to cluster',
          // The popover's icon contract is a component, never an emoji — the
          // front's no-emoji doctrine.
          icon: DeployIcon,
          badge: 'Cloud',
          category: 'system',
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          customCommands,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('/deploy');
      expect(html).toContain('Deploy Cluster');
      expect(html).toContain('tabler-icon-rocket');
      expect(html).toContain('Cloud');
      expect(html).not.toContain('/fork');
    });
  });

  // =========================================================================
  // R3: ZavorthControlCodeBlock
  // =========================================================================
  describe('R3: ZavorthControlCodeBlock', () => {
    it('renders formatted code with syntax badge, line numbers, and line count', () => {
      const code = `function calculateTotal(items: number[]): number {\n  return items.reduce((acc, val) => acc + val, 0);\n}`;

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code,
          language: 'typescript',
          filename: 'calculator.ts',
          showLineNumbers: true,
        }),
      );

      expect(html).toContain('zv-code-block');
      expect(html).toContain('data-language="typescript"');
      expect(html).toContain('TYPESCRIPT');
      expect(html).toContain('calculator.ts');
      expect(html).toContain('3 lines');
      expect(html).toContain('zv-code-gutter');
      expect(html).toContain('zv-code-line-number');
      expect(html).toContain('language-typescript');
      expect(html).toContain('calculateTotal');
      expect(html).toContain('Copy');
      expect(html).toContain('tabler-icon-copy');
    });

    it('omits line numbers gutter when showLineNumbers is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'echo "hello"',
          language: 'bash',
          showLineNumbers: false,
        }),
      );

      expect(html).not.toContain('zv-code-gutter');
      expect(html).toContain('echo &quot;hello&quot;');
    });

    it('renders collapse/expand toggle when collapsible is true', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'const x = 1;',
          language: 'javascript',
          collapsible: true,
          defaultCollapsed: false,
        }),
      );

      expect(html).toContain('zv-code-block__collapse-toggle');
      expect(html).toContain('zv-code-block--expanded');
      expect(html).toContain('data-collapsed="false"');
    });

    it('hides code body when defaultCollapsed is true', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'const hiddenCode = true;',
          collapsible: true,
          defaultCollapsed: true,
        }),
      );

      expect(html).toContain('zv-code-block--collapsed');
      expect(html).toContain('data-collapsed="true"');
      expect(html).not.toContain('hiddenCode');
    });

    it('renders interactive Run in Terminal button for executable languages', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'npm test -- --runInBand',
          language: 'bash',
          allowExecution: true,
        }),
      );

      expect(html).toContain('zv-code-run-btn');
      expect(html).toContain('Run in Terminal');
      expect(html).toContain('tabler-icon-player-play');
    });

    it('hides Run in Terminal button when allowExecution is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'npm test',
          language: 'bash',
          allowExecution: false,
        }),
      );

      expect(html).not.toContain('zv-code-run-btn');
      expect(html).not.toContain('Run in Terminal');
    });

    it('renders execution status states (running, success, failed)', () => {
      const runningHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'cargo build --release',
          language: 'bash',
          runStatus: 'running',
        }),
      );
      expect(runningHtml).toContain('Running');
      expect(runningHtml).toContain('tabler-icon-loader-2');
      expect(runningHtml).toContain('zv-code-run-btn--running');

      const successHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'cargo build --release',
          language: 'bash',
          runStatus: 'success',
          executionOutput: 'Build succeeded in 3.42s',
        }),
      );
      expect(successHtml).toContain('Succeeded');
      expect(successHtml).toContain('tabler-icon-check');
      expect(successHtml).toContain('zv-code-run-btn--success');
      expect(successHtml).toContain('Terminal Output');
      expect(successHtml).toContain('Build succeeded in 3.42s');

      const failedHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'cargo build --release',
          language: 'bash',
          runStatus: 'failed',
          executionOutput: 'error[E0425]: cannot find value `foo` in this scope',
        }),
      );
      expect(failedHtml).toContain('Failed');
      expect(failedHtml).toContain('tabler-icon-x');
      expect(failedHtml).toContain('zv-code-run-btn--failed');
      expect(failedHtml).toContain('error[E0425]');
    });
  });

  // =========================================================================
  // R4: ZavorthControlDiffViewer
  // =========================================================================
  describe('R4: ZavorthControlDiffViewer', () => {
    const rawPatch = `--- a/src/config.ts
+++ b/src/config.ts
@@ -10,4 +10,6 @@ export interface Config {
   port: number;
-  debug: boolean;
+  debugLevel: 'none' | 'info' | 'verbose';
+  enableAuditLog: boolean;
   timeoutMs: number;
 }`;

    it('parses raw patch text and renders unified diff with additions and deletions', () => {
      const parsedHunks = parseUnifiedDiff(rawPatch);
      expect(parsedHunks.length).toBe(1);
      expect(parsedHunks[0].oldStart).toBe(10);
      expect(parsedHunks[0].oldLines).toBe(4);
      expect(parsedHunks[0].newStart).toBe(10);
      expect(parsedHunks[0].newLines).toBe(6);

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'src/config.ts',
          patchText: rawPatch,
          fileStatus: 'modified',
          viewMode: 'unified',
        }),
      );

      expect(html).toContain('zv-diff-viewer');
      expect(html).toContain('data-view-mode="unified"');
      expect(html).toContain('src/config.ts');
      expect(html).toContain('MODIFIED');
      expect(html).toContain('+2');
      expect(html).toContain('-1');
      expect(html).toContain('zv-diff-row--delete');
      expect(html).toContain('zv-diff-row--add');
      expect(html).toContain('debug: boolean;');
      expect(html).toContain('debugLevel: &#x27;none&#x27; | &#x27;info&#x27; | &#x27;verbose&#x27;;');
      expect(html).toContain('enableAuditLog: boolean;');
    });

    it('renders side-by-side split view mode', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'src/config.ts',
          patchText: rawPatch,
          viewMode: 'split',
        }),
      );

      expect(html).toContain('zv-diff-viewer--split');
      expect(html).toContain('zv-diff-table--split');
      expect(html).toContain('zv-diff-split-side--old');
      expect(html).toContain('zv-diff-split-side--new');
    });

    it('renders hunk actions (Accept / Reject) and batch actions (Accept All / Reject All)', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'src/config.ts',
          patchText: rawPatch,
          allowHunkActions: true,
        }),
      );

      expect(html).toContain('Accept All');
      expect(html).toContain('Reject All');
      expect(html).toContain('Accept');
      expect(html).toContain('Reject');
      expect(html).toContain('tabler-icon-check');
      expect(html).toContain('tabler-icon-x');
    });

    it('omits hunk action buttons when allowHunkActions is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'src/config.ts',
          patchText: rawPatch,
          allowHunkActions: false,
        }),
      );

      expect(html).not.toContain('Accept All');
      expect(html).not.toContain('Reject All');
    });

    it('renders empty diff state when no changes detected', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'unchanged.txt',
          patchText: '',
        }),
      );

      expect(html).toContain('zv-diff-viewer--empty');
      expect(html).toContain('No changes detected');
    });

    it('renders strongly-typed hunk objects with resolved status badges', () => {
      const hunks: DiffHunk[] = [
        {
          id: 'hunk-accepted-1',
          oldStart: 1,
          oldLines: 2,
          newStart: 1,
          newLines: 3,
          header: '@@ -1,2 +1,3 @@',
          status: 'accepted',
          changes: [
            { type: 'normal', content: 'const a = 1;', oldLineNumber: 1, newLineNumber: 1 },
            { type: 'add', content: 'const b = 2;', newLineNumber: 2 },
            { type: 'normal', content: 'export { a };', oldLineNumber: 2, newLineNumber: 3 },
          ],
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          filePath: 'index.ts',
          hunks,
        }),
      );

      expect(html).toContain('zv-diff-hunk--accepted');
      expect(html).toContain('Accepted');
    });
  });

  // =========================================================================
  // R5: ZavorthControlArtifactsDrawer
  // =========================================================================
  describe('R5: ZavorthControlArtifactsDrawer', () => {
    const sampleArtifacts: SessionArtifactItem[] = [
      {
        id: 'art-1',
        filename: 'migration-plan.md',
        path: 'docs/migration-plan.md',
        sizeBytes: 15360,
        createdAt: '2026-09-02T03:00:00Z',
        content: '# Database Migration Plan\n\n1. Backup tables\n2. Run DDL schema update\n3. Verify integrity',
      },
      {
        id: 'art-2',
        filename: 'schema.sql',
        path: 'db/schema.sql',
        sizeBytes: 4096,
        createdAt: '2026-09-02T03:15:00Z',
        content: 'CREATE TABLE users (id UUID PRIMARY KEY, email TEXT NOT NULL);',
      },
      {
        id: 'art-3',
        filename: 'architecture-diagram.png',
        path: 'assets/architecture.png',
        sizeBytes: 1048576,
        createdAt: '2026-09-02T03:30:00Z',
        mimeType: 'image/png',
      },
    ];

    it('renders null when isOpen is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: false,
          artifacts: sampleArtifacts,
          onClose: () => {},
        }),
      );

      expect(html).toBe('');
    });

    it('renders slide-over drawer modal with title, count badge, and search input when open', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: sampleArtifacts,
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-artifacts-drawer-overlay');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('Session Artifacts');
      expect(html).toContain('3');
      expect(html).toContain('Search artifacts by name or path...');
      expect(html).toContain('migration-plan.md');
      expect(html).toContain('schema.sql');
      expect(html).toContain('architecture-diagram.png');
      expect(html).toContain('15.0 KB');
      expect(html).toContain('4.0 KB');
      expect(html).toContain('1.0 MB');
      expect(html).toContain('Copy path');
      expect(html).toContain('Download');
      expect(html).toContain('tabler-icon-download');
    });

    it('renders empty session state when artifacts array is empty', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: [],
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-artifacts-drawer__empty');
      expect(html).toContain('No artifacts generated yet');
      expect(html).toContain('Files and outputs created during this session will appear here.');
    });

    it('filters artifacts by search query', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: sampleArtifacts,
          searchQuery: 'schema.sql',
          onClose: () => {},
        }),
      );

      expect(html).toContain('schema.sql');
      expect(html).not.toContain('migration-plan.md');
      expect(html).toContain('Clear search');
    });

    it('renders no matching results state when search yields no matches', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: sampleArtifacts,
          searchQuery: 'nonexistent-file.tar',
          onClose: () => {},
        }),
      );

      expect(html).toContain('No matching artifacts');
      expect(html).toContain('Clear filter');
    });

    it('renders instant text/code preview pane when an artifact is selected', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: sampleArtifacts,
          selectedArtifactId: 'art-1',
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-artifacts-drawer__preview-pane');
      expect(html).toContain('zv-artifacts-drawer__code-preview');
      expect(html).toContain('# Database Migration Plan');
      expect(html).toContain('1. Backup tables');
    });

    it('renders preview unavailable message for non-text artifacts', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: sampleArtifacts,
          selectedArtifactId: 'art-3',
          onClose: () => {},
        }),
      );

      expect(html).toContain('Preview not available for this artifact type.');
      expect(html).toContain('Download to view file');
    });
  });

  // =========================================================================
  // R6: ZavorthControlScrollPill & ZavorthControlToastContainer
  // =========================================================================
  describe('R6: ZavorthControlScrollPill & ZavorthControlToastContainer', () => {
    describe('ZavorthControlScrollPill', () => {
      it('renders null when visible is false', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlScrollPill, {
            visible: false,
            onClick: () => {},
          }),
        );

        expect(html).toBe('');
      });

      it('renders floating scroll pill with jump to latest label when visible', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlScrollPill, {
            visible: true,
            unreadCount: 0,
            onClick: () => {},
          }),
        );

        expect(html).toContain('zv-scroll-pill');
        expect(html).toContain('Jump to latest');
        expect(html).toContain('↓');
        expect(html).not.toContain('zv-scroll-pill__badge');
      });

      it('renders unread count badge when unreadCount > 0', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlScrollPill, {
            visible: true,
            unreadCount: 5,
            onClick: () => {},
          }),
        );

        expect(html).toContain('New messages');
        expect(html).toContain('5');
        expect(html).toContain('5 unread messages');
      });

      it('clamps badge count to 99+ when unreadCount exceeds 99', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlScrollPill, {
            visible: true,
            unreadCount: 150,
            onClick: () => {},
          }),
        );

        expect(html).toContain('99+');
      });

      it('renders custom label when provided', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlScrollPill, {
            visible: true,
            label: 'Scroll to newest output',
            onClick: () => {},
          }),
        );

        expect(html).toContain('Scroll to newest output');
      });
    });

    describe('ZavorthControlToastContainer', () => {
      it('renders null when toasts array is empty', () => {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlToastContainer, {
            toasts: [],
            onDismiss: () => {},
          }),
        );

        expect(html).toBe('');
      });

      it('renders toasts queue with multiple tones (info, success, warning, error)', () => {
        const toasts: ToastMessage[] = [
          {
            id: 't-1',
            title: 'Agent Fork Created',
            description: 'Session branched at turn 4 into session #102',
            tone: 'info',
          },
          {
            id: 't-2',
            title: 'Hunk Applied',
            description: 'Changes to src/config.ts accepted',
            tone: 'success',
          },
          {
            id: 't-3',
            title: 'High Resource Usage',
            description: 'Context window is 85% full',
            tone: 'warning',
          },
          {
            id: 't-4',
            title: 'Terminal Execution Failed',
            description: 'Command exited with status code 1',
            tone: 'error',
          },
        ];

        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlToastContainer, {
            toasts,
            onDismiss: () => {},
            position: 'bottom-right',
          }),
        );

        expect(html).toContain('zv-toast-container--bottom-right');
        expect(html).toContain('role="region"');
        expect(html).toContain('System notifications');

        // Check tones
        expect(html).toContain('zv-toast--info');
        expect(html).toContain('Agent Fork Created');
        expect(html).toContain('Session branched at turn 4');

        expect(html).toContain('zv-toast--success');
        expect(html).toContain('Hunk Applied');

        expect(html).toContain('zv-toast--warning');
        expect(html).toContain('High Resource Usage');

        expect(html).toContain('zv-toast--error');
        expect(html).toContain('Terminal Execution Failed');
        expect(html).toContain('role="alert"');
        expect(html).toContain('aria-live="assertive"');
      });

      it('renders toast action buttons when configured', () => {
        const toasts: ToastMessage[] = [
          {
            id: 't-action',
            title: 'Database Backup Ready',
            description: 'Click to download backup snapshot',
            tone: 'info',
            action: {
              label: 'Download Snapshot',
              onClick: () => {},
            },
          },
        ];

        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlToastContainer, {
            toasts,
            onDismiss: () => {},
          }),
        );

        expect(html).toContain('Download Snapshot');
        expect(html).toContain('zv-toast__action-btn');
      });

      it('renders progress bar track when durationMs is positive', () => {
        const toasts: ToastMessage[] = [
          {
            id: 't-timer',
            title: 'Auto Dismissing Alert',
            tone: 'info',
            durationMs: 4000,
          },
        ];

        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlToastContainer, {
            toasts,
            onDismiss: () => {},
          }),
        );

        expect(html).toContain('zv-toast__progress-track');
        expect(html).toContain('zv-toast__progress-bar');
      });
    });
  });

  // =========================================================================
  // R7: ZavorthControlChatSurface Integration & Invariants
  // =========================================================================
  describe('R7: ZavorthControlChatSurface Full Integration', () => {
    it('renders empty greeting and context strip when messages are empty', () => {
      const viewModel = {
        messages: [],
        memorySignals: [{ id: 'mem-1' }, { id: 'mem-2' }],
        capabilities: [{ id: 'sk-1' }],
        artifacts: [],
        profileLanguage: {
          emptyGreeting: 'Welcome to Zavorth control center. How can I assist you?',
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
          draft: '',
          sending: false,
        }),
      );

      expect(html).toContain('zv-chat-surface-modern');
      expect(html).toContain('zv-chat-context-strip');
      expect(html).toContain('2 memory item(s)');
      expect(html).toContain('1 skill(s)');
      expect(html).toContain('without review pending');
      expect(html).toContain('Welcome to Zavorth control center. How can I assist you?');
      expect(html).toContain('zv-empty-chat-greeting');
      expect(html).toContain('data-testid="zv-empty-chat-greeting"');
    });

    it('renders message feed with user and assistant turns, agent roles, and fork triggers', () => {
      const viewModel = {
        messages: [
          {
            id: 'm1',
            role: 'user',
            text: 'Can you inspect the pricing engine contracts?',
          },
          {
            id: 'm2',
            role: 'assistant',
            text: 'I found 3 contracts in the pricing subsystem.',
            agentRole: 'Lead Architect',
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
        }),
      );

      expect(html).toContain('Can you inspect the pricing engine contracts?');
      expect(html).toContain('I found 3 contracts in the pricing subsystem.');
      expect(html).toContain('Lead Architect');
      expect(html).toContain('Fork from here');
      expect(html).toContain('tabler-icon-git-branch');
    });

    it('automatically parses in-message markdown code blocks and diffs', () => {
      const codeFence = '```typescript\nexport const PORT = 8080;\n```';
      const diffFence = '```diff\n--- a/main.ts\n+++ b/main.ts\n@@ -1,1 +1,1 @@\n-const v = 1;\n+const v = 2;\n```';

      const viewModel = {
        messages: [
          {
            id: 'm-mixed',
            role: 'assistant',
            text: `Here is the configuration:\n\n${codeFence}\n\nAnd here is the diff:\n\n${diffFence}`,
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
        }),
      );

      expect(html).toContain('zv-code-block');
      expect(html).toContain('export const PORT = 8080;');
      expect(html).toContain('TYPESCRIPT');

      expect(html).toContain('zv-diff-viewer');
      expect(html).toContain('const v = 2;');
    });

    it('parses message segments accurately via parseMessageSegments utility', () => {
      const text = `Intro text\n\`\`\`python\nprint("Hello")\n\`\`\`\nMiddle text\n\`\`\`diff\n+added line\n\`\`\`\nOutro text`;
      const segments = parseMessageSegments(text);

      expect(segments.length).toBe(5);
      expect(segments[0].type).toBe('text');
      expect(segments[0].content).toContain('Intro text');

      expect(segments[1].type).toBe('code');
      expect(segments[1].language).toBe('python');
      expect(segments[1].content).toBe('print("Hello")\n');

      expect(segments[2].type).toBe('text');
      expect(segments[2].content).toContain('Middle text');

      expect(segments[3].type).toBe('diff');
      expect(segments[3].content).toBe('+added line\n');

      expect(segments[4].type).toBe('text');
      expect(segments[4].content).toContain('Outro text');
    });

    it('renders goals tracker and swarm visualizer when present in viewModel', () => {
      const activeGoal: ZavorthGoalModel = {
        id: 'g-main',
        title: 'Refactor Gateway Dispatcher',
        status: 'executing',
        progressPercentage: 50,
        subtasks: [
          { id: 'st-1', title: 'Parse headers', status: 'done' },
          { id: 'st-2', title: 'Route payload', status: 'running' },
        ],
      };

      const activeSwarm: ZavorthSwarmTopology = {
        swarmId: 'swarm-1',
        label: 'Gateway Swarm',
        orchestratorId: 'orch-1',
        overallStatus: 'running',
        activeAgents: [
          { id: 'ag-1', name: 'Alex', role: 'Security Agent', status: 'working' },
        ],
      };

      const viewModel = {
        messages: [{ id: 'm1', role: 'user', text: 'Start' }],
        activeGoal,
        activeSwarm,
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
        }),
      );

      expect(html).toContain('Refactor Gateway Dispatcher');
      expect(html).toContain('Parse headers');
      expect(html).toContain('Gateway Swarm');
      expect(html).toContain('Security Agent');
    });

    it('renders thinking indicator when sending is true or thinkingText is present', () => {
      const viewModel = {
        messages: [{ id: 'm1', role: 'user', text: 'Optimize query' }],
        thinkingText: 'Searching indexed database trees...',
        outputTokens: 380,
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
          sending: true,
        }),
      );

      expect(html).toContain('Thinking &amp; Orchestrating...');
      expect(html).toContain('View reasoning');
      expect(html).toContain('zv-thinking-indicator');
      expect(html).toContain('380 tokens');
    });

    it('preserves required run control button invariants (Stop, Queue, View receipt, data-active-run-state)', () => {
      const viewModel = {
        tasks: [{ id: 't1', status: 'queued' }, { id: 't2', status: 'queued' }],
        artifacts: [{ id: 'a1', name: 'out.json' }],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
          sending: true,
          onStop: () => {},
          onQueue: () => {},
          onViewReceipt: () => {},
        }),
      );

      expect(html).toContain('data-active-run-state="in-progress"');
      expect(html).toContain('In progress');
      expect(html).toContain('Stop');
      expect(html).toContain('Queue 2');
      expect(html).toContain('View receipt 1');
    });

    it('renders ZavorthControlRunControls in idle state with Ready badge', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlRunControls, {
          sending: false,
          viewModel: {},
        }),
      );

      expect(html).toContain('data-active-run-state="ready"');
      expect(html).toContain('Ready');
    });

    it('renders interactive widgets (approvals, metrics) embedded in messages', () => {
      const viewModel = {
        messages: [
          {
            id: 'm-widget',
            role: 'assistant',
            text: 'Approval needed:',
            widget: {
              id: 'widget-appr-1',
              kind: 'approval',
              title: 'Apply Database Migration',
              summary: 'Migrate user table to v2 schema',
              data: { command: 'npm run migrate:v2' },
            },
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel,
        }),
      );

      expect(html).toContain('Apply Database Migration');
      expect(html).toContain('Migrate user table to v2 schema');
      expect(html).toContain('npm run migrate:v2');
      expect(html).toContain('Approve Once');
      expect(html).toContain('Deny');
    });
  });
});
