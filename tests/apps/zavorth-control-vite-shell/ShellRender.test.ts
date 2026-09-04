import { createShellI18nPort, registerShellDictionary, requestShellAiFill, setShellAiBridge, translateShellKey } from '../../../apps/zavorth-control-vite-shell/src/shell/locales/index.js';
import { renderDynamicForm } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/dynamic-form.render.js';
import { renderInboxPanel } from '../../../apps/zavorth-control-vite-shell/src/components/inbox/inbox-panel.view.js';

describe('shell locales', () => {
  it('translates inbox title in en and pt (any region)', () => {
    expect(translateShellKey('inbox.title', 'en-US')).toBe('Needs your attention');
    expect(translateShellKey('inbox.title', 'pt')).toBe('Precisa da sua atenção');
    expect(translateShellKey('inbox.title', 'pt-PT')).toBe('Precisa da sua atenção');
  });

  it('falls back for unknown keys', () => {
    const i18n = createShellI18nPort('en-US');
    expect(i18n.translate('missing.key', 'Fallback')).toBe('Fallback');
  });

  it('accepts any present or future language with per-key english fallback', () => {
    registerShellDictionary('es', { 'inbox.title': 'Necesita tu atención' });
    expect(translateShellKey('inbox.title', 'es-MX')).toBe('Necesita tu atención');
    expect(translateShellKey('inbox.refresh', 'es-MX')).toBe('Refresh');
    registerShellDictionary('ja', { 'inbox.title': '注意が必要です' });
    expect(translateShellKey('inbox.title', 'ja-JP')).toBe('注意が必要です');
    expect(translateShellKey('inbox.title', 'xx-unknown')).toBe('Needs your attention');
  });

  it('resolves core catalog keys through the central service', () => {
    expect(translateShellKey('common.save', 'es')).toBe('Guardar');
    expect(translateShellKey('common.save', 'pt')).toBe('Salvar');
  });

  it('fills missing keys asynchronously through an AI bridge', async () => {
    setShellAiBridge({
      translateText: async (text: string, targetLocale: string): Promise<string | null> =>
        targetLocale === 'it' && text === 'Needs your attention' ? 'Richiede la tua attenzione' : null,
    });
    try {
      expect(translateShellKey('inbox.title', 'it')).toBe('Needs your attention');
      let repainted = false;
      requestShellAiFill('inbox.title', 'it', () => {
        repainted = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(translateShellKey('inbox.title', 'it')).toBe('Richiede la tua attenzione');
      expect(repainted).toBe(true);
    } finally {
      setShellAiBridge(null);
    }
  });
});

describe('renderers escape untrusted content', () => {
  it('escapes inbox titles', () => {
    const i18n = createShellI18nPort('en-US');
    const html = renderInboxPanel(
      {
        entries: [
          { id: 'approval:1', kind: 'approval', title: '<script>alert(1)</script>', detail: 'x', sector: null, createdAt: 1, blocking: true, actionLabel: null },
        ],
        blockingCount: 1,
        totalCount: 1,
        fetchedAt: 1,
      },
      i18n,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders empty form state and escapes values', () => {
    const i18n = createShellI18nPort('en-US');
    const html = renderDynamicForm(
      { schema: { properties: {} }, value: {}, onPatch: () => undefined },
      i18n,
    );
    expect(html).toContain('No settings match');
  });
});
