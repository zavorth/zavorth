import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthControlChatComposer,
  DEFAULT_AVAILABLE_MODELS,
  type ComposerAttachment,
  type ModelOption,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.js';
import {
  ZavorthControlSlashPopover,
  DEFAULT_SLASH_COMMANDS,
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
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.js';

describe('ZavorthControl Adversarial & Boundary Stress Test Suite', () => {
  // =========================================================================
  // 1. Extreme Inputs & Boundary Analysis
  // =========================================================================
  describe('1. Extreme Inputs & Boundary Conditions', () => {
    it('handles empty prompt, undefined props, and zero attachments without throwing', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          prompt: '',
          draft: '',
          attachments: [],
        }),
      );

      expect(html).toContain('zv-chat-composer');
      expect(html).toContain('0 tokens');
      expect(html).toContain('disabled=""');
    });

    it('handles massive 25,000+ character multiline prompt with token overflow', () => {
      const massivePrompt = 'Line of adversarial testing data.\n'.repeat(750); // ~25,500 chars
      expect(massivePrompt.length).toBeGreaterThan(25000);

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          draft: massivePrompt,
          maxTokens: 4096,
        }),
      );

      expect(html).toContain('zv-chat-composer');
      expect(html).toContain('zv-composer__token-counter--overflow');
      const expectedMinTokens = Math.ceil(massivePrompt.length / 4);
      expect(html).toContain(`${expectedMinTokens} tokens`);
    });

    it('handles exotic and unusual code languages in CodeBlock gracefully', () => {
      const exoticLanguages = [
        'brainfuck',
        'x86_64-assembly',
        'c++',
        'graphql',
        'rust',
        'ocaml',
        'elixir',
        'unknown_custom_lang_v99',
        '',
      ];

      for (const lang of exoticLanguages) {
        const html = renderToStaticMarkup(
          React.createElement(ZavorthControlCodeBlock, {
            code: 'Adversarial code sample',
            language: lang,
            filename: `snippet.${lang || 'txt'}`,
          }),
        );

        expect(html).toContain('zv-code-block');
        const normalized = (lang || 'text').toLowerCase().trim();
        expect(html).toContain(`data-language="${normalized}"`);
        expect(html).toContain(normalized.toUpperCase());
      }
    });

    it('handles massive 1,500 line code block without layout breakage', () => {
      const thousandLines = Array.from({ length: 1500 }, (_, i) => `const val_${i} = ${i * 42};`).join('\n');

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: thousandLines,
          language: 'typescript',
          showLineNumbers: true,
        }),
      );

      expect(html).toContain('1500 lines');
      expect(html).toContain('zv-code-line-number');
      expect(html).toContain('const val_1499 = 62958;');
    });

    it('handles extreme attachment metadata (massive byte size, unusual extensions, null mime)', () => {
      const weirdAttachments: ComposerAttachment[] = [
        { id: 'att-massive', name: 'big_dataset.parquet', size: 10737418240, mimeType: undefined }, // 10 GB
        { id: 'att-zero', name: 'empty.log', size: 0, mimeType: '' },
        { id: 'att-negative', name: 'corrupted.bin', size: -50, mimeType: 'application/octet-stream' },
        { id: 'att-special-chars', name: 'adversarial_$<script>alert(1)</script>_file.json', size: 2048, mimeType: 'application/json' },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          attachments: weirdAttachments,
        }),
      );

      expect(html).toContain('10.0 GB');
      expect(html).toContain('0 B');
      expect(html).toContain('adversarial_$&lt;script&gt;alert(1)&lt;/script&gt;_file.json');
    });
  });

  // =========================================================================
  // 2. Malformed Diff Patches Stress Testing
  // =========================================================================
  describe('2. Malformed Diff Patches Stress Testing', () => {
    it('returns empty array when diff is empty or pure whitespace', () => {
      expect(parseUnifiedDiff('')).toEqual([]);
      expect(parseUnifiedDiff('   \n\n\t  ')).toEqual([]);
    });

    it('handles corrupted git diff headers with no hunk ranges', () => {
      const corruptedGitHeader = `diff --git a/file.ts b/file.ts\nindex 0000000..1111111 100644\n--- a/file.ts\n+++ b/file.ts`;
      const hunks = parseUnifiedDiff(corruptedGitHeader);
      expect(hunks).toEqual([]);

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          patchText: corruptedGitHeader,
        }),
      );

      expect(html).toContain('zv-diff-viewer--empty');
      expect(html).toContain('No changes detected');
    });

    it('handles empty hunks with zero line changes', () => {
      const emptyHunkDiff = `@@ -1,0 +1,0 @@\n@@ -10,1 +10,1 @@\n+added line`;
      const hunks = parseUnifiedDiff(emptyHunkDiff);
      expect(hunks.length).toBe(2);
      expect(hunks[0].changes).toEqual([]);
      expect(hunks[1].changes.length).toBe(1);

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          patchText: emptyHunkDiff,
        }),
      );

      expect(html).toContain('Hunk 1');
      expect(html).toContain('Hunk 2');
      expect(html).toContain('added line');
    });

    it('handles diffs with single-number headers (no comma count)', () => {
      const singleNumHeader = `@@ -1 +1 @@\n-old line\n+new line`;
      const hunks = parseUnifiedDiff(singleNumHeader);
      expect(hunks.length).toBe(1);
      expect(hunks[0].oldStart).toBe(1);
      expect(hunks[0].oldLines).toBe(1);
      expect(hunks[0].newStart).toBe(1);
      expect(hunks[0].newLines).toBe(1);
      expect(hunks[0].changes.length).toBe(2);
    });

    it('ignores git trailing metadata like "\\ No newline at end of file"', () => {
      const diffWithNoNewline = `@@ -1,2 +1,2 @@\n-line one\n+line one modified\n\\ No newline at end of file`;
      const hunks = parseUnifiedDiff(diffWithNoNewline);
      expect(hunks.length).toBe(1);
      expect(hunks[0].changes.length).toBe(2);
    });

    it('supports hunk normalization from string-based lines property', () => {
      const hunksWithStringLines: DiffHunk[] = [
        {
          id: 'string-hunk-1',
          oldStart: 10,
          oldLines: 2,
          newStart: 10,
          newLines: 3,
          header: '@@ -10,2 +10,3 @@',
          lines: [
            ' context line',
            '-deleted line',
            '+added line 1',
            '+added line 2',
          ],
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          hunks: hunksWithStringLines,
          viewMode: 'split',
        }),
      );

      expect(html).toContain('context line');
      expect(html).toContain('deleted line');
      expect(html).toContain('added line 1');
      expect(html).toContain('added line 2');
      expect(html).toContain('zv-diff-table--split');
    });
  });

  // =========================================================================
  // 3. Rapid State Changes & Concurrency Simulation
  // =========================================================================
  describe('3. Rapid State Changes & High Concurrency', () => {
    it('handles 500+ attachment chips without degradation', () => {
      const massiveAttachments: ComposerAttachment[] = Array.from({ length: 500 }, (_, i) => ({
        id: `att-stress-${i}`,
        name: `module_${i}.ts`,
        size: 1024 * (i + 1),
        mimeType: 'text/typescript',
      }));

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          attachments: massiveAttachments,
        }),
      );

      expect(html).toContain('module_0.ts');
      expect(html).toContain('module_499.ts');
      // 500 attachments * 80 tokens = 40,000 tokens (overflow)
      expect(html).toContain('zv-composer__token-counter--overflow');
      expect(html).toContain('40000 tokens');
    });

    it('clamps 10,000+ unread count in ScrollPill to 99+ with descriptive accessibility label', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlScrollPill, {
          visible: true,
          unreadCount: 10450,
          onClick: () => {},
        }),
      );

      expect(html).toContain('99+');
      expect(html).toContain('10450 unread messages');
      expect(html).toContain('New messages');
    });

    it('handles 50+ concurrent toasts of various tones and actions simultaneously', () => {
      const tones: Array<'info' | 'success' | 'warning' | 'error'> = ['info', 'success', 'warning', 'error'];
      const massiveToasts: ToastMessage[] = Array.from({ length: 50 }, (_, i) => ({
        id: `toast-${i}`,
        title: `Notification ${i}`,
        description: `Detailed description for alert event ${i}`,
        tone: tones[i % tones.length],
        durationMs: (i + 1) * 1000,
        actionLabel: i % 3 === 0 ? `Action ${i}` : undefined,
      }));

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlToastContainer, {
          toasts: massiveToasts,
          onDismiss: () => {},
          position: 'bottom-right',
        }),
      );

      expect(html).toContain('zv-toast-container--bottom-right');
      expect(html).toContain('Notification 0');
      expect(html).toContain('Notification 49');
      expect(html).toContain('Action 0');
      expect(html).toContain('zv-toast--info');
      expect(html).toContain('zv-toast--success');
      expect(html).toContain('zv-toast--warning');
      expect(html).toContain('zv-toast--error');
    });

    it('safely handles special regex characters in slash command filter query', () => {
      const specialQuery = '/[.*+?^${}()|[\\]\\]';
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          filterText: specialQuery,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );

      expect(html).toContain('zv-slash-popover');
      expect(html).toContain('No matching commands found');
    });
  });

  // =========================================================================
  // 4. SSR Simulation & Node Rendering Safety
  // =========================================================================
  describe('4. Server-Side Rendering (SSR) Simulation', () => {
    it('renders all 7 components in pure SSR without window or document', () => {
      // 1. ChatComposer
      const composerHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlChatComposer, {
          mode: 'swarm',
          draft: 'Deploy swarm agents',
          selectedModel: 'gpt-5',
        }),
      );
      expect(composerHtml).toContain('zv-chat-composer');

      // 2. SlashPopover
      const slashHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlSlashPopover, {
          isOpen: true,
          onSelectCommand: () => {},
          onClose: () => {},
        }),
      );
      expect(slashHtml).toContain('zv-slash-popover');

      // 3. CodeBlock
      const codeHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCodeBlock, {
          code: 'const x = 42;',
          language: 'typescript',
          allowExecution: true,
        }),
      );
      expect(codeHtml).toContain('zv-code-block');

      // 4. DiffViewer
      const diffHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlDiffViewer, {
          oldCode: 'const a = 1;',
          newCode: 'const a = 2;',
        }),
      );
      expect(diffHtml).toContain('zv-diff-viewer');

      // 5. ArtifactsDrawer
      const drawerHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlArtifactsDrawer, {
          isOpen: true,
          artifacts: [{ id: 'a1', filename: 'report.md', sizeBytes: 500, content: '# Report' }],
          selectedArtifactId: 'a1',
          onClose: () => {},
        }),
      );
      expect(drawerHtml).toContain('zv-artifacts-drawer-overlay');

      // 6. ScrollPill
      const pillHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlScrollPill, {
          visible: true,
          unreadCount: 42,
          onClick: () => {},
        }),
      );
      expect(pillHtml).toContain('zv-scroll-pill');

      // 7. ToastContainer
      const toastHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlToastContainer, {
          toasts: [{ id: 't1', title: 'System Healthy', tone: 'success' }],
          onDismiss: () => {},
        }),
      );
      expect(toastHtml).toContain('zv-toast-container');

      // Full ChatSurface integration
      const surfaceHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlChatSurface, {
          viewModel: {
            messages: [
              { id: 'm1', role: 'user', text: 'Run benchmarks' },
              { id: 'm2', role: 'assistant', text: '```bash\nnpm run bench\n```' },
            ],
          },
        }),
      );
      expect(surfaceHtml).toContain('zv-chat-surface-modern');
    });
  });

  // =========================================================================
  // 5. Regex ReDoS & Segment Parsing Stress Testing
  // =========================================================================
  describe('5. Regex Resilience & Message Segment Parsing', () => {
    it('parses complex mixed text with multiple code blocks, diffs, filenames, and unclosed fences', () => {
      const complexText = [
        'Intro message',
        '```typescript:src/server.ts\nconst server = express();\n```',
        'Intermediate discussion',
        '```diff:patch.diff\n--- a/file\n+++ b/file\n@@ -1,1 +1,1 @@\n-old\n+new\n```',
        'Trailing unclosed fence:\n```python\nprint("Unfinished block',
      ].join('\n\n');

      const segments = parseMessageSegments(complexText);
      expect(segments.length).toBe(5);

      expect(segments[0].type).toBe('text');
      expect(segments[0].content).toContain('Intro message');

      expect(segments[1].type).toBe('code');
      expect(segments[1].language).toBe('typescript');
      expect(segments[1].filename).toBe('src/server.ts');
      expect(segments[1].content).toBe('const server = express();\n');

      expect(segments[2].type).toBe('text');
      expect(segments[2].content).toContain('Intermediate discussion');

      expect(segments[3].type).toBe('diff');
      expect(segments[3].language).toBe('diff');
      expect(segments[3].filename).toBe('patch.diff');

      expect(segments[4].type).toBe('text');
      expect(segments[4].content).toContain('Trailing unclosed fence:');
    });
  });
});
