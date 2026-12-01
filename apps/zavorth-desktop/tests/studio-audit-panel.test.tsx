// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import { StudioAuditPanel } from '../src/presentation/zones/studio/StudioAuditPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderAudit(html: string | null): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(
    <I18nProvider locale="en">
      <StudioAuditPanel html={html} />
    </I18nProvider>,
  ));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('StudioAuditPanel', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('refuses to audit an empty state and says so', () => {
    const view = renderAudit(null);

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.audit.empty']);
    expect(view.container.querySelector('[data-testid="studio-audit-findings"]')).toBeNull();
    expect(view.container.textContent).not.toContain(EN_MESSAGES['studio.audit.clean']);

    view.unmount();
  });

  it('lists one real finding per rule for a document with four problems', () => {
    const view = renderAudit(`
      <html><body>
        <img src="hero.png">
        <button></button>
        <h1>Title</h1><h3>Skipped level</h3>
      </body></html>
    `);

    const findings = view.container.querySelectorAll('[data-testid="studio-audit-findings"] li');
    expect(findings).toHaveLength(4);
    expect(findings[0]?.textContent).toContain(EN_MESSAGES['studio.audit.rule.documentLanguage']);
    expect(findings[1]?.textContent).toContain(EN_MESSAGES['studio.audit.rule.imageAlt']);
    expect(findings[2]?.textContent).toContain(EN_MESSAGES['studio.audit.rule.controlName']);
    expect(findings[3]?.textContent).toContain(EN_MESSAGES['studio.audit.rule.headingOrder']);
    expect(view.container.textContent).not.toMatch(/score|\/100|auto-fix|WCAG 2\.2 AA compliant/i);

    view.unmount();
  });

  it('says a clean document has no findings without claiming compliance', () => {
    const view = renderAudit('<html lang="pt"><body><h1>Title</h1><h2>Section</h2></body></html>');

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.audit.clean']);
    expect(view.container.textContent).not.toMatch(/WCAG/i);
    expect(view.container.querySelector('[data-testid="studio-audit-findings"]')).toBeNull();

    view.unmount();
  });

  it('names the processing bound instead of auditing a huge document', () => {
    const view = renderAudit('x'.repeat(2_000_001));

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.audit.tooLarge']);
    expect(view.container.querySelector('[data-testid="studio-audit-findings"]')).toBeNull();

    view.unmount();
  });
});
