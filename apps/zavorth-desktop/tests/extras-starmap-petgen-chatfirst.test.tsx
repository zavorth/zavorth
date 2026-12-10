// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { DomainInteractiveWidgets } from '../src/presentation/zones/settings/panels/DomainInteractiveWidgets';
import { PetDexModal } from '../src/presentation/zones/sidebar/PetDexModal';
import {
  $starmapGraph,
  fetchStarmapGraph,
  resetStarmapForTests,
  setPendingProposalsForTests,
  setStarmapGraphForTests,
} from '../src/core/starmap/starmapStore';
import { artifactsFilterStore } from '../src/core/artifacts/ArtifactsLibraryBus';
import { activeSurfaceStore, openSurface } from '../src/core/shell/SurfaceBus';
import {
  companionPresetStore,
  customPetsStore,
  deriveCustomPetName,
} from '../src/core/settings/DomainRuntimeConsumers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mountedRoots: Root[] = [];

function mountWithI18n(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mountedRoots.push(root);
  act(() => {
    root.render(<I18nProvider locale="pt">{ui}</I18nProvider>);
  });
  return container;
}

function setReactInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
}

describe('Phase 6 Extras: Cognitive Starmap & Custom AI Pet Generation', () => {
  beforeEach(() => {
    resetStarmapForTests();
    artifactsFilterStore.set('all');
    openSurface('workspace');
    customPetsStore.set([]);
    companionPresetStore.set('sentinel');
    localStorage.clear();
  });

  afterEach(() => {
    while (mountedRoots.length > 0) {
      const root = mountedRoots.pop();
      act(() => {
        root?.unmount();
      });
    }
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('mounts StarmapPanel inside memory settings and opens Constellation Graph in Artifacts', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/memory-graph')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              nodes: [
                {
                  id: 'mem-arch-1',
                  type: 'architecture',
                  label: 'Chat-First Architecture',
                  access_count: 4,
                },
              ],
              edges: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/experience/learning/prop-1/decision')) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/experience/learning')) {
        return new Response(
          JSON.stringify({
            proposals: [
              {
                id: 'prop-1',
                title: 'Use PrismUI Cards for Telemetry',
                type: 'skill',
                content: 'Render hardware metrics via metric-card template.',
                sourceSessionId: 'sess-alpha',
                timestamp: Date.now(),
                status: 'pending',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true, items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const container = mountWithI18n(<DomainInteractiveWidgets domainId="memory" />);
    await flushMicrotasks();

    expect(container.querySelector('[data-testid="memory-dreams-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="starmap-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="starmap-node-mem-arch-1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="learning-proposal-prop-1"]')).not.toBeNull();

    const approveBtn = container.querySelector(
      '[data-testid="proposal-approve-prop-1"]',
    ) as HTMLButtonElement;
    act(() => {
      approveBtn.click();
    });
    await flushMicrotasks();
    expect(container.querySelector('[data-testid="learning-proposal-prop-1"]')).toBeNull();

    const constellationBtn = container.querySelector(
      '[data-testid="starmap-open-constellation-btn"]',
    ) as HTMLButtonElement;
    act(() => {
      constellationBtn.click();
    });
    expect(artifactsFilterStore.get()).toBe('graph');
    expect(activeSurfaceStore.get()).toBe('artifacts');
  });

  it('normalizes MemoryGraphSnapshotService data envelope in starmapStore', async () => {
    setStarmapGraphForTests({ nodes: [], edges: [] });
    setPendingProposalsForTests([]);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            nodes: [
              { id: 'n1', label: 'Node Alpha', type: 'project_decision', access_count: 7 },
            ],
            edges: [{ source_id: 'n1', target_id: 'n2' }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await fetchStarmapGraph();
    const graph = $starmapGraph.get();
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0]?.label).toBe('Node Alpha');
    expect(graph.nodes[0]?.useCount).toBe(7);
    expect(graph.edges[0]).toEqual({ source: 'n1', target: 'n2' });
  });

  it('derives language-neutral pet names and handles honest errors + adopt flow in PetDexModal', async () => {
    expect(deriveCustomPetName('raposa cyberpunk azul elétrica')).toBe('Raposa Cyberpunk Azul');

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            code: 'PROVIDER_UNAVAILABLE',
            error: 'No image provider key configured.',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              artifactId: 'art-fox-1',
              storageRef: '/tmp/media-art-fox-1.png',
              contentType: 'image/png',
              previewDataUrl:
                'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const container = mountWithI18n(<PetDexModal isOpen onClose={vi.fn()} />);

    const genToggle = container.querySelector(
      '[data-testid="pet-dex-generate-toggle"]',
    ) as HTMLButtonElement;
    act(() => {
      genToggle.click();
    });
    expect(container.querySelector('[data-testid="pet-dex-gen-panel"]')).not.toBeNull();

    const promptInput = container.querySelector(
      '[data-testid="pet-dex-gen-prompt"]',
    ) as HTMLInputElement;
    act(() => {
      setReactInputValue(promptInput, 'raposa cyberpunk azul');
    });

    const submitBtn = container.querySelector(
      '[data-testid="pet-dex-gen-submit"]',
    ) as HTMLButtonElement;
    act(() => {
      submitBtn.click();
    });
    await flushMicrotasks();

    const errBanner = container.querySelector('[data-testid="pet-dex-gen-error"]');
    expect(errBanner).not.toBeNull();
    expect(errBanner?.textContent).toContain('No image provider key configured.');

    act(() => {
      submitBtn.click();
    });
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[data-testid="pet-dex-gen-preview"]')).not.toBeNull();

    const nameInput = container.querySelector(
      '[data-testid="pet-dex-gen-name"]',
    ) as HTMLInputElement;
    act(() => {
      setReactInputValue(nameInput, 'Zavorth Fox');
    });

    const adoptBtn = container.querySelector(
      '[data-testid="pet-dex-gen-adopt"]',
    ) as HTMLButtonElement;
    act(() => {
      adoptBtn.click();
    });
    await flushMicrotasks();

    const adopted = customPetsStore.get()[0];
    expect(customPetsStore.get()).toHaveLength(1);
    expect(adopted?.name).toBe('Zavorth Fox');
    expect(companionPresetStore.get()).toBe(adopted?.id);
    expect(container.querySelector(`[data-testid="pet-dex-card-${adopted?.id}"]`)).not.toBeNull();

    const removeBtn = container.querySelector(
      `[data-testid="pet-dex-card-remove-${adopted?.id}"]`,
    ) as HTMLButtonElement;
    act(() => {
      removeBtn.click();
    });
    expect(customPetsStore.get()).toHaveLength(0);
    expect(companionPresetStore.get()).toBe('sentinel');
  });
});
