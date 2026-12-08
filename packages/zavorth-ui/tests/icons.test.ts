import { describe, expect, it } from 'vitest';
import {
  CHROME_ICONS,
  EDITOR_ICONS,
  describeFileType,
  isChromeIconName,
  isEditorIconName,
  resolveToolIcon,
} from '../src/icons';

describe('the icon registry is closed', () => {
  it('names every chrome icon with the chrome prefix', () => {
    for (const name of Object.keys(CHROME_ICONS)) {
      expect(name.startsWith('chrome.')).toBe(true);
    }
  });

  it('names every editor icon with the editor prefix', () => {
    for (const name of Object.keys(EDITOR_ICONS)) {
      expect(name.startsWith('editor.')).toBe(true);
    }
  });

  it('never lets an icon belong to both families', () => {
    for (const name of Object.keys(CHROME_ICONS)) {
      expect(isEditorIconName(name as never)).toBe(false);
    }
    for (const name of Object.keys(EDITOR_ICONS)) {
      expect(isChromeIconName(name as never)).toBe(false);
    }
  });
});

describe('file type description', () => {
  it('recognises a TypeScript source', () => {
    expect(describeFileType('service.ts')).toEqual({
      icon: 'editor.lang-ts',
      tone: 'accent',
      kind: 'TypeScript source',
    });
  });

  it('recognises a Markdown document', () => {
    expect(describeFileType('README.md').icon).toBe('editor.markdown');
  });

  it('reads the extension after the last dot', () => {
    expect(describeFileType('archive.tar.gz').kind).toBe('Archive');
  });

  it('falls back to a neutral file when there is no extension', () => {
    expect(describeFileType('NOTES')).toEqual({
      icon: 'chrome.file',
      tone: 'neutral',
      kind: 'File',
    });
  });

  it('recognises special extensionless license files', () => {
    expect(describeFileType('LICENSE')).toEqual({
      icon: 'chrome.file-text',
      tone: 'neutral',
      kind: 'License',
    });
  });

  it('falls back to a neutral file when the extension is empty', () => {
    expect(describeFileType('LICENSE.').icon).toBe('chrome.file');
  });
});

describe('tool icon resolution', () => {
  it('maps a known tool', () => {
    expect(resolveToolIcon('bash')).toBe('editor.terminal');
    expect(resolveToolIcon('todo-write')).toBe('editor.checklist');
  });

  it('matches a tool name regardless of case', () => {
    expect(resolveToolIcon('BASH')).toBe('editor.terminal');
  });

  it('falls back to a generic tool glyph for an unknown tool', () => {
    expect(resolveToolIcon('something-new')).toBe('editor.tools');
  });
});
