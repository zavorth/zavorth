import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { ClarifyDock } from '../src/presentation/zones/composer/ClarifyDock';

/**
 * Phase 5 desktop proof for /grill-me: the clarify dock must render the
 * questions, step through them one at a time, and return the operator's
 * answers in question order (options or write-in), or skip.
 */
function mount(node: React.ReactNode): { container: HTMLDivElement; root: ReturnType<typeof createRoot> } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<I18nProvider locale="en">{node}</I18nProvider>);
  });
  return { container, root };
}

function unmount(container: HTMLDivElement, root: ReturnType<typeof createRoot>): void {
  act(() => {
    root.unmount();
  });
  container.remove();
}

function buttonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find((entry) =>
    (entry.textContent || '').includes(text),
  );
  if (!button) throw new Error(`button containing ${JSON.stringify(text)} not found`);
  return button as HTMLButtonElement;
}

function primaryAction(container: HTMLElement): HTMLButtonElement {
  const actions = container.querySelector('[data-testid^="decision-actions-"]');
  const buttons = actions ? Array.from(actions.querySelectorAll('button')) : [];
  const last = buttons[buttons.length - 1];
  if (!last) throw new Error('primary action not found');
  return last as HTMLButtonElement;
}

function typeInto(textarea: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('ClarifyDock (/grill-me)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders a single question and returns the selected option', () => {
    const onSubmit = vi.fn();
    const { container, root } = mount(
      <ClarifyDock
        id="clarify-1"
        question="Which database should the project use?"
        options={['PostgreSQL', 'SQLite']}
        onSubmit={onSubmit}
      />,
    );
    try {
      expect(container.querySelector('[data-testid="clarify-dock"]')).toBeTruthy();
      expect(container.textContent).toContain('Which database should the project use?');

      act(() => {
        buttonByText(container, 'PostgreSQL').click();
      });
      act(() => {
        primaryAction(container).click();
      });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith('PostgreSQL');
    } finally {
      unmount(container, root);
    }
  });

  it('returns a write-in answer when the operator types a custom reply', () => {
    const onSubmit = vi.fn();
    const { container, root } = mount(
      <ClarifyDock
        id="clarify-2"
        question="Which database should the project use?"
        options={['PostgreSQL', 'SQLite']}
        onSubmit={onSubmit}
      />,
    );
    try {
      // The write-in row is the option button whose keycap follows the list.
      const writeInButton = Array.from(container.querySelectorAll('button')).find((entry) =>
        entry.querySelector('kbd')?.textContent?.trim() === 'C',
      ) as HTMLButtonElement | undefined;
      expect(writeInButton).toBeTruthy();
      act(() => {
        writeInButton?.click();
      });

      const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
      expect(textarea).toBeTruthy();
      typeInto(textarea, 'DuckDB for analytics');

      act(() => {
        primaryAction(container).click();
      });

      expect(onSubmit).toHaveBeenCalledWith('DuckDB for analytics');
    } finally {
      unmount(container, root);
    }
  });

  it('steps through three grill questions and returns every answer in order', () => {
    const onSubmit = vi.fn();
    const { container, root } = mount(
      <ClarifyDock
        id="clarify-3"
        question="Scope?"
        options={[]}
        questions={[
          { id: 'q-scope', question: 'What is the scope?', isMultiSelect: false, options: [{ id: 'scope-small', label: 'Small fix' }, { id: 'scope-big', label: 'Whole system' }], allowWriteIn: true },
          { id: 'q-risk', question: 'What is the risk?', isMultiSelect: false, options: [{ id: 'risk-low', label: 'Low risk' }, { id: 'risk-high', label: 'High risk' }], allowWriteIn: true },
          { id: 'q-style', question: 'What style?', isMultiSelect: true, options: [{ id: 'style-tests', label: 'Add tests' }, { id: 'style-doc', label: 'Add docs' }], allowWriteIn: false },
        ]}
        onSubmit={onSubmit}
      />,
    );
    try {
      // Q1
      act(() => {
        buttonByText(container, 'Whole system').click();
      });
      act(() => {
        primaryAction(container).click();
      });
      // Q2
      act(() => {
        buttonByText(container, 'High risk').click();
      });
      act(() => {
        primaryAction(container).click();
      });
      // Q3 (multi-select) then final confirm
      act(() => {
        buttonByText(container, 'Add tests').click();
      });
      act(() => {
        buttonByText(container, 'Add docs').click();
      });
      act(() => {
        primaryAction(container).click();
      });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const answers = onSubmit.mock.calls[0][0] as Array<{ questionId: string; selectedOptionIds: string[] }>;
      expect(answers.map((answer) => answer.questionId)).toEqual(['q-scope', 'q-risk', 'q-style']);
      expect(answers[0]?.selectedOptionIds).toEqual(['scope-big']);
      expect(answers[1]?.selectedOptionIds).toEqual(['risk-high']);
      expect(answers[2]?.selectedOptionIds.sort()).toEqual(['style-doc', 'style-tests']);
    } finally {
      unmount(container, root);
    }
  });

  it('lets the operator skip the grill', () => {
    const onSubmit = vi.fn();
    const onSkip = vi.fn();
    const { container, root } = mount(
      <ClarifyDock
        id="clarify-4"
        question="Proceed?"
        options={['Yes', 'No']}
        onSubmit={onSubmit}
        onSkip={onSkip}
      />,
    );
    try {
      const actions = container.querySelector('[data-testid^="decision-actions-"]');
      const reject = actions ? Array.from(actions.querySelectorAll('button'))[0] as HTMLButtonElement : null;
      act(() => {
        reject?.click();
      });
      expect(onSkip).toHaveBeenCalledTimes(1);
      expect(onSubmit).not.toHaveBeenCalled();
    } finally {
      unmount(container, root);
    }
  });
});
