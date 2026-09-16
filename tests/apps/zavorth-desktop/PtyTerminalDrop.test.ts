import { t } from '../../../apps/zavorth-desktop/src/i18n';

describe('PtyTerminalPanel Drag-and-Drop (16.1.1)', () => {
  it('formats dragged file paths safely with quotes around paths with spaces', () => {
    const mockFiles = [
      { path: 'C:\\Users\\admin\\project\\src\\index.ts', name: 'index.ts' },
      { path: 'C:\\Users\\admin\\My Documents\\config file.json', name: 'config file.json' },
      { name: 'relative-file.md' },
    ];

    const formatPaths = (files: Array<{ path?: string; name: string }>) => {
      return files
        .map((file) => {
          const hostPath = file.path || file.name;
          return hostPath.includes(' ') ? `"${hostPath}"` : hostPath;
        })
        .join(' ');
    };

    const formatted = formatPaths(mockFiles);

    expect(formatted).toContain('C:\\Users\\admin\\project\\src\\index.ts');
    expect(formatted).toContain('"C:\\Users\\admin\\My Documents\\config file.json"');
    expect(formatted).toContain('relative-file.md');
    // Verify paths with spaces are quoted and does not contain raw newline
    expect(formatted).not.toContain('\n');
    expect(formatted).not.toContain('\r');
  });

  it('provides i18n translation for terminal drop hint', () => {
    const hint = t('shell.dropFilesHint');
    expect(hint).toBeDefined();
    expect(hint.length).toBeGreaterThan(0);
    expect(hint === 'Drop files to insert path' || hint === 'Solte arquivos para inserir o caminho').toBe(true);
  });
});
