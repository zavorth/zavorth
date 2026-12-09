// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider, EN_MESSAGES } from '@zavorth/ui';
import { TypedWidgetCard } from '../../../packages/zavorth-ui/src/features/dashboard/TypedWidgetCard';
import {
  allocateWholePercentages,
  assembleStreamingSandboxedDocument,
  stabilizeStreamingArgs,
  withoutIncompleteTrailingRow,
} from '../src/core/prism/streamingStabilizer';
import { translateA2uiToPrismTree } from '../src/core/prism/a2uiAdapter';
import { PrismDecisionBridge } from '../src/core/prism/prismDecisionBridge';
import { PrismBlockRenderer } from '../src/presentation/zones/workspace/prism/PrismBlockRenderer';
import { resolveModelEffortProfile } from '../src/core/composer/modelEffortCapabilities';
import { PermissionPopover } from '../src/presentation/zones/composer/PermissionPopover';
import { EffortPopover } from '../src/presentation/zones/composer/EffortPopover';

describe('Universal PrismUI Upgrade & Model-Aware Composer Popovers', () => {
  it('stabilizes streaming partial JSON args and trailing rows', () => {
    const stabilized = stabilizeStreamingArgs(
      { label: 'Revenue', color: '#ff', value: 123 },
      true,
    );
    expect(stabilized.label).toBe('Revenue');
    expect(stabilized.value).toBeUndefined();

    expect(withoutIncompleteTrailingRow([{ a: 1 }, { a: 2 }, { a: 3 }], true)).toHaveLength(2);
    expect(allocateWholePercentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(
      assembleStreamingSandboxedDocument({ html: '<p>Hi</p>', css: 'p{}', jsFunctions: 'void 0;' }),
    ).toContain('<script>');
  });

  it('translates A2UI 1.0 components (Tabs, Modal, Breakdown, DateTimeInput, CheckBox) and renders interactively', () => {
    const doc = translateA2uiToPrismTree({
      components: [
        {
          component: 'Tabs',
          props: {
            tabs: [
              {
                id: 't1',
                label: 'Budget',
                children: [
                  {
                    component: 'Breakdown',
                    props: {
                      bind: '@budget.total',
                      title: 'Monthly Budget',
                      parts: [
                        { key: 'rent', label: 'Rent', value: 1000 },
                        { key: 'food', label: 'Food', value: 500 },
                      ],
                    },
                  },
                ],
              },
              {
                id: 't2',
                label: 'Options',
                children: [
                  { component: 'DateTimeInput', props: { bind: '@due', label: 'Due Date', value: '2026-12-20' } },
                  { component: 'CheckBox', props: { bind: '@notify', label: 'Notify me', checked: true } },
                ],
              },
            ],
          },
        },
        {
          component: 'Modal',
          props: {
            triggerLabel: 'Details',
            title: 'Details Dialog',
            children: [{ component: 'Text', props: { text: 'Extra breakdown notes' } }],
          },
        },
      ],
    });

    expect(doc).not.toBeNull();
    expect(doc?.blocks).toHaveLength(2);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <PrismBlockRenderer
            widget={{
              id: 'w-a2ui',
              title: 'A2UI Test',
              template: 'ui-tree',
              createdAt: 1,
              updatedAt: 1,
              report: { blocks: doc?.blocks, state: doc?.initialState },
            }}
            onSendIntent={vi.fn()}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="prism-block-tabs"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="prism-block-breakdown"]')).not.toBeNull();
    expect(container.textContent).toContain('67%');
    expect(container.textContent).toContain('33%');

    const detailsBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Details',
    );
    act(() => detailsBtn?.click());
    expect(container.textContent).toContain('Extra breakdown notes');

    act(() => root.unmount());
    container.remove();
  });

  it('tracks concurrent multi-thread HITL decisions by toolCallId', async () => {
    const bridge = new PrismDecisionBridge();
    const p1 = bridge.suspend<{ choice: string }>({
      toolCallId: 'tc-1',
      conversationId: 'conv-a',
      kind: 'choice',
      title: 'Pick rollout',
    });
    const p2 = bridge.suspend<{ approved: boolean }>({
      toolCallId: 'tc-2',
      conversationId: 'conv-b',
      kind: 'approval',
      title: 'Approve deploy',
    });

    expect(bridge.listPending()).toHaveLength(2);
    expect(bridge.listPending('conv-a')).toHaveLength(1);

    bridge.resolveDecision('tc-2', { approved: true });
    bridge.resolveDecision('tc-1', { choice: 'canary' });

    await expect(p1).resolves.toEqual({ choice: 'canary' });
    await expect(p2).resolves.toEqual({ approved: true });
    expect(bridge.listPending()).toHaveLength(0);
  });

  it('renders provenance chips and amber own-knowledge notice on TypedWidgetCard', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <TypedWidgetCard
          spec={{
            id: 'kpi-prov',
            kind: 'kpi',
            title: 'Estimated Cost',
            value: '$120',
            provenance: {
              basis: 'own-knowledge',
              asOf: '2026-12',
              sources: [{ label: 'Estimate note' }],
            },
          }}
        />,
      );
    });

    const prov = container.querySelector('[data-testid="typed-widget-provenance-kpi-prov"]');
    expect(prov?.getAttribute('data-provenance-basis')).toBe('own-knowledge');
    expect(prov?.textContent).toContain('Unverified estimate');

    act(() => root.unmount());
    container.remove();
  });

  it('resolves effort capabilities dynamically by selected model and renders sleek Permission/Effort popovers', () => {
    expect(resolveModelEffortProfile({ id: 'mistralai/mistral-large-4-1t-a52b' }).supported).toBe(true);
    expect(resolveModelEffortProfile({ id: 'meta/llama-3.1-8b-instruct' }).supported).toBe(false);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <PermissionPopover currentMode="Workspace Auto" onSelectMode={vi.fn()} onClose={vi.fn()} />
          <EffortPopover
            currentEffort="High"
            selectedModel={{ id: 'mistralai/mistral-large-4-1t-a52b' }}
            onSelectEffort={vi.fn()}
            onClose={vi.fn()}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="permission-popover"]')?.textContent).not.toContain('Sandbox');
    expect(container.querySelector('[data-testid="effort-popover"]')?.textContent).not.toContain('~16k tok');

    act(() => root.unmount());
    container.remove();
  });
});
