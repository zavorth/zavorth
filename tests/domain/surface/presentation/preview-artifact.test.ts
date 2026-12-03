import { injectThemePrelude } from '../../../../apps/zavorth-desktop-legacy/src/components/chat/preview-artifact.js';

describe('PreviewArtifact Component & Theme Prelude (Unit Tests)', () => {
  test('injectThemePrelude injects CSS variables into head correctly', () => {
    const raw = '<!doctype html><html><head><title>Doc</title></head><body><h1>Content</h1></body></html>';
    const themed = injectThemePrelude(raw, {
      bgEditor: '#1e1e2e',
      textPrimary: '#cdd6f4',
      border: '#313244',
    });

    expect(themed).toContain('id="zavorth-theme-prelude"');
    expect(themed).toContain('--ui-bg-editor: #1e1e2e');
    expect(themed).toContain('--ui-text-primary: #cdd6f4');
    expect(themed).toContain('background-color: #1e1e2e !important');
    expect(themed).toContain('</head>');
  });

  test('injectThemePrelude uses fallback theme variables if none provided', () => {
    const raw = '<div>Snippet without head</div>';
    const themed = injectThemePrelude(raw);

    expect(themed).toContain('id="zavorth-theme-prelude"');
    expect(themed).toContain('--ui-bg-editor: #0d1117');
    expect(themed).toContain('--ui-text-primary: #c9d1d9');
  });
});
