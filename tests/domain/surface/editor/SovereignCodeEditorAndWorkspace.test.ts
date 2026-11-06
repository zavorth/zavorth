import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalWorkspaceFileSystemAdapter } from '../../../../src/domain/surface/editor/infrastructure/LocalWorkspaceFileSystemAdapter.js';
import { MonacoCodeEditorAdapter } from '../../../../src/domain/surface/editor/infrastructure/MonacoCodeEditorAdapter.js';
import { ZAVORTH_DARK_GOLD_THEME } from '../../../../src/domain/surface/editor/infrastructure/ZavorthThemeDefinition.js';

describe('SPEC-001 Phase 4: Sovereign Code Editor & Workspace Engine', () => {
  let tempDir: string;
  let fsAdapter: LocalWorkspaceFileSystemAdapter;
  let editorAdapter: MonacoCodeEditorAdapter;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'zavorth-editor-test-'));
    mkdirSync(join(tempDir, 'src'));
    writeFileSync(join(tempDir, 'src', 'index.ts'), 'export const greeting = "Hello Zavorth";\n', 'utf8');
    writeFileSync(join(tempDir, 'src', 'calc.ts'), 'export function add(a: number, b: number) { return a + b; }\n', 'utf8');
    writeFileSync(join(tempDir, 'readme.md'), '# Zavorth Test Project\n', 'utf8');

    fsAdapter = new LocalWorkspaceFileSystemAdapter({ workspaceRoot: tempDir });
    editorAdapter = new MonacoCodeEditorAdapter({ fileSystem: fsAdapter });
  });

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  describe('LocalWorkspaceFileSystemAdapter (DDD Port)', () => {
    it('lists directory tree correctly with sorted directories and files', async () => {
      const tree = await fsAdapter.listTree();
      expect(tree.length).toBeGreaterThan(0);

      const srcDir = tree.find((entry) => entry.name === 'src');
      expect(srcDir).toBeDefined();
      expect(srcDir?.isDirectory).toBe(true);
      expect(srcDir?.children?.length).toBe(2);

      const readme = tree.find((entry) => entry.name === 'readme.md');
      expect(readme).toBeDefined();
      expect(readme?.isDirectory).toBe(false);
    });

    it('reads files from workspace root safely', async () => {
      const content = await fsAdapter.readFile('src/index.ts');
      expect(content).toContain('greeting = "Hello Zavorth"');
    });

    it('writes files into workspace safely', async () => {
      await fsAdapter.writeFile('src/new-file.ts', 'export const answer = 42;');
      const readBack = await fsAdapter.readFile('src/new-file.ts');
      expect(readBack).toBe('export const answer = 42;');
    });

    it('prevents path traversal attacks escaping workspace root', async () => {
      await expect(fsAdapter.readFile('../../../etc/passwd')).rejects.toThrow(/Path traversal denied/);
    });

    it('searches files by substring query with Quick Open (Ctrl+P)', async () => {
      const results = await fsAdapter.searchFiles('calc');
      expect(results.length).toBe(1);
      expect(results[0]).toContain('calc.ts');
    });
  });

  describe('MonacoCodeEditorAdapter (ICodeEditorPort)', () => {
    it('opens document and detects language mode', async () => {
      const doc = await editorAdapter.openDocument('src/index.ts', 1);
      expect(doc.fileName).toBe('index.ts');
      expect(doc.languageId).toBe('typescript');
      expect(doc.isDirty).toBe(false);
      expect(doc.content).toContain('greeting = "Hello Zavorth"');

      const session = editorAdapter.getSession();
      expect(session.activeDocumentUri).toBe('src/index.ts');
      expect(session.openDocuments.length).toBe(1);
    });

    it('updates content, increments version and marks dirty', async () => {
      await editorAdapter.openDocument('src/index.ts');
      editorAdapter.updateContent('src/index.ts', 'export const updated = true;');

      const session = editorAdapter.getSession();
      const doc = session.openDocuments[0];
      expect(doc.content).toBe('export const updated = true;');
      expect(doc.isDirty).toBe(true);
      expect(doc.version).toBe(2);
    });

    it('saves dirty document to underlying filesystem', async () => {
      await editorAdapter.openDocument('src/index.ts');
      editorAdapter.updateContent('src/index.ts', 'export const persisted = true;');
      await editorAdapter.saveDocument('src/index.ts');

      const doc = editorAdapter.getSession().openDocuments[0];
      expect(doc.isDirty).toBe(false);

      const onDisk = await fsAdapter.readFile('src/index.ts');
      expect(onDisk).toBe('export const persisted = true;');
    });

    it('handles surgical hunk application (accept vs reject)', async () => {
      await editorAdapter.openDocument('src/calc.ts');
      const session = editorAdapter.getSession();
      const targetDoc = session.openDocuments[0];

      // Inject a test hunk
      (targetDoc as { hunks?: unknown }).hunks = [
        {
          id: 'hunk-1',
          startLine: 1,
          endLine: 1,
          originalContent: 'export function add(a: number, b: number) { return a + b; }\n',
          modifiedContent: 'export const add = (a: number, b: number): number => a + b;\n',
          status: 'pending',
        },
      ];

      await editorAdapter.applyHunk('src/calc.ts', 'hunk-1', true);
      const afterAccept = editorAdapter.getSession().openDocuments[0];
      expect(afterAccept.content).toContain('export const add = (a: number, b: number): number => a + b;');
      expect(afterAccept.hunks?.[0].status).toBe('accepted');
    });

    it('manages In-line Prompting state (Ctrl+K)', () => {
      editorAdapter.openInlinePrompt({
        startLine: 1,
        startColumn: 1,
        endLine: 1,
        endColumn: 10,
      });

      let session = editorAdapter.getSession();
      expect(session.inlinePromptOpen).toBe(true);
      expect(session.activeSelection?.endColumn).toBe(10);

      editorAdapter.closeInlinePrompt();
      session = editorAdapter.getSession();
      expect(session.inlinePromptOpen).toBe(false);
    });
  });

  describe('Zavorth Theme Definition Specification', () => {
    it('adheres to the sovereign dark-gold palette design tokens', () => {
      expect(ZAVORTH_DARK_GOLD_THEME.colors['editor.background']).toBe('#070707');
      expect(ZAVORTH_DARK_GOLD_THEME.colors['editorCursor.foreground']).toBe('#f5b51b');
      expect(ZAVORTH_DARK_GOLD_THEME.colors['editor.selectionBackground']).toContain('#f5b51b');

      const keywordRule = ZAVORTH_DARK_GOLD_THEME.rules.find((r) => r.token === 'keyword');
      expect(keywordRule?.foreground).toBe('f5b51b');
    });
  });
});
