// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { ValueHubTransactionCard } from '../src/presentation/zones/chat/ValueHubTransactionCard';
import { useStudioCollabDoc } from '../src/core/studio/useStudioCollabDoc';

vi.mock('@/core/gateway/gatewayHttpClient', () => ({
  fetchGatewayHttpJson: vi.fn(async () => ({ ok: true, data: {} })),
}));

describe('Onda F3 & F4 Desktop UI: ValueHubTransactionCard & Studio Collab Doc', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders PIX Copia-e-Cola card and confirms payment', async () => {
    const onStatusChange = vi.fn();
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ValueHubTransactionCard
            payload={{
              kind: 'pix',
              txid: 'tx-123',
              amount: 42.5,
              currency: 'BRL',
              merchantName: 'Zavorth Ops',
              copiaECola: '00020101021126360014br.gov.bcb.pix',
              qrVisual: '[QR]',
              status: 'pending',
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            }}
            onStatusChange={onStatusChange}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="value-hub-pix-card"]')).not.toBeNull();
    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Paid'),
    );
    expect(confirmBtn).toBeTruthy();

    await act(async () => {
      confirmBtn!.click();
    });

    expect(onStatusChange).toHaveBeenCalledWith('paid');
  });

  it('masks surrogate virtual card token by default and reveals/burns on click', async () => {
    const onStatusChange = vi.fn();
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ValueHubTransactionCard
            payload={{
              kind: 'virtual_card',
              grantId: 'vc-1',
              merchantDomain: 'api.example.com',
              maxAmount: 120,
              currency: 'BRL',
              surrogateCardToken: 'surrogate:card:1234567890abcdef',
              burned: false,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            }}
            onStatusChange={onStatusChange}
          />
        </I18nProvider>,
      );
    });

    expect(container.textContent).not.toContain('surrogate:card:1234567890abcdef');
    const revealBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reveal'),
    );
    expect(revealBtn).toBeTruthy();

    await act(async () => {
      revealBtn!.click();
    });
    expect(container.textContent).toContain('surrogate:card:1234567890abcdef');

    const burnBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Burn'),
    );
    expect(burnBtn).toBeTruthy();

    await act(async () => {
      burnBtn!.click();
    });
    expect(onStatusChange).toHaveBeenCalledWith('burned');
  });

  it('synchronizes Studio collaborative text state via Yjs CRDT hook', async () => {
    let latestUpdate: ((next: string) => void) | null = null;
    const Probe: React.FC = () => {
      const { text, updateText } = useStudioCollabDoc('default', 'doc-1', 'Initial Studio Content');
      latestUpdate = updateText;
      return <div data-testid="collab-probe">{text}</div>;
    };

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.querySelector('[data-testid="collab-probe"]')?.textContent).toBe(
      'Initial Studio Content',
    );

    await act(async () => {
      latestUpdate?.('Updated CRDT Content');
    });
    expect(container.querySelector('[data-testid="collab-probe"]')?.textContent).toBe(
      'Updated CRDT Content',
    );
  });
});
