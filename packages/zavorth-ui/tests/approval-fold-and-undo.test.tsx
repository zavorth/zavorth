// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../src/i18n/react';
import { DecisionCard } from '../src/features/decision/DecisionCard';
import { ActionUndoReceipt } from '../src/features/chat/ActionUndoReceipt';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Etapa 1 — 1-Line Folded DecisionCard & ActionUndoReceipt', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('auto-folds decided DecisionCard into a 1-line summary and unfolds on click', async () => {
    await act(async () => {
      root.render(
        <I18nProvider locale="pt">
          <DecisionCard
            id="apr-1"
            title="Executar git push origin main"
            description="Publicar commits validados"
            status="approved"
            statusLabel="Aprovado"
          />
        </I18nProvider>,
      );
    });

    const card = container.querySelector('[data-testid="decision-card-apr-1"]');
    expect(card?.getAttribute('data-folded')).toBe('true');

    await act(async () => {
      (container.querySelector('[data-testid="decision-unfold-apr-1"]') as HTMLButtonElement).click();
    });

    const expandedCard = container.querySelector('[data-testid="decision-card-apr-1"]');
    expect(expandedCard?.getAttribute('data-folded')).toBeNull();
    expect(expandedCard?.textContent).toContain('Publicar commits validados');
  });

  it('renders quiet ActionUndoReceipt with details toggle and 1-click Undo', async () => {
    const onUndo = vi.fn();

    await act(async () => {
      root.render(
        <I18nProvider locale="pt">
          <ActionUndoReceipt
            id="rcpt-1"
            summary="Instruções do agente atualizadas"
            details="+ Responder sempre de forma objetiva em português"
            undoLabel="Desfazer"
            undoneLabel="Desfeito"
            onUndo={onUndo}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="action-undo-receipt-rcpt-1"]')).not.toBeNull();

    await act(async () => {
      (container.querySelector('[data-testid="action-undo-details-toggle-rcpt-1"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="action-undo-details-rcpt-1"]')?.textContent).toContain(
      'Responder sempre de forma objetiva',
    );

    await act(async () => {
      (container.querySelector('[data-testid="action-undo-btn-rcpt-1"]') as HTMLButtonElement).click();
    });
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('[data-testid="action-undo-receipt-rcpt-1"]')?.getAttribute('data-undone'),
    ).toBe('true');
  });
});
