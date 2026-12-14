// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { RichMessageBody } from '../src/features/chat';
import { render, click, changeInput } from './harness';

const DIFF = [
  'diff --git a/src/index.ts b/src/index.ts',
  '--- a/src/index.ts',
  '+++ b/src/index.ts',
  '@@ -1,3 +1,3 @@',
  '-const total = 41;',
  '+const total = 42;',
  ' export const label = "ready";',
].join('\n');

describe('new rich embeds (diff, timeline, sheet, map)', () => {
  it('renders a unified diff fence as a collapsible hunk embed with counts', async () => {
    const view = await render(<RichMessageBody content={'Change:\n\n```diff\n' + DIFF + '\n```'} />);

    const embed = view.container.querySelector('[data-testid="rich-embed-diff-hunk"]');
    expect(embed).toBeTruthy();
    expect(embed?.textContent).toContain('index.ts');
    expect(embed?.textContent).toContain('+1');
    expect(embed?.textContent).toContain('-1');
    // Collapsed by default: changed lines appear after expanding.
    expect(view.container.querySelector('[data-testid="diff-embed-expanded-body"]')).toBeNull();

    const toggle = view.container.querySelector('[data-testid="diff-embed-toggle"]') as HTMLButtonElement;
    await click(toggle);
    const body = view.container.querySelector('[data-testid="diff-embed-expanded-body"]');
    expect(body).toBeTruthy();
    expect(body?.textContent).toContain('const total = 42;');
    expect(body?.textContent).toContain('const total = 41;');

    view.unmount();
  });

  it('renders a timeline fence as a chronological event list', async () => {
    const payload = JSON.stringify({
      title: 'Release',
      events: [
        { time: '09:00', title: 'Freeze', description: 'Branch cut' },
        { time: '11:30', title: 'Ship', description: 'Binary published' },
      ],
    });
    const view = await render(<RichMessageBody content={'```zv-timeline\n' + payload + '\n```'} />);

    const embed = view.container.querySelector('[data-testid="rich-embed-timeline"]');
    expect(embed).toBeTruthy();
    expect(embed?.textContent).toContain('Release');
    expect(embed?.textContent).toContain('Freeze');
    expect(embed?.textContent).toContain('Ship');
    expect(embed?.textContent).toContain('09:00');

    view.unmount();
  });

  it('lets the operator edit sheet cells, recomputes sums live, and sends values back', async () => {
    const onSelectFollowUp = vi.fn();
    const payload = JSON.stringify({
      title: 'Budget',
      columns: ['Item', 'Cost'],
      rows: [
        ['Server', '100'],
        ['Domain', '40'],
      ],
      editableColumns: [1],
      sumColumns: [1],
    });
    const view = await render(
      <RichMessageBody content={'```zv-sheet\n' + payload + '\n```'} onSelectFollowUp={onSelectFollowUp} />,
    );

    const embed = view.container.querySelector('[data-testid="rich-embed-sheet"]');
    expect(embed).toBeTruthy();
    expect(embed?.textContent).toContain('140');

    const costInput = embed?.querySelector('tbody input') as HTMLInputElement;
    expect(costInput).toBeTruthy();
    await changeInput(costInput, '160');
    expect(embed?.textContent).toContain('200');

    const send = view.container.querySelector('[data-testid="sheet-send-values"]') as HTMLButtonElement;
    expect(send).toBeTruthy();
    await click(send);
    expect(onSelectFollowUp).toHaveBeenCalledTimes(1);
    const prompt = String(onSelectFollowUp.mock.calls[0]?.[0] ?? '');
    expect(prompt).toContain('160');
    expect(prompt).toContain('| Item | Cost |');

    view.unmount();
  });

  it('renders map markers and links the selected one to OpenStreetMap', async () => {
    const payload = JSON.stringify({
      title: 'Offices',
      region: 'Brazil',
      markers: [
        { label: 'Lisbon', lat: 38.7223, lng: -9.1393, description: 'HQ' },
        { label: 'Nowhere', lat: 999, lng: 0 },
      ],
    });
    const view = await render(<RichMessageBody content={'```zv-map\n' + payload + '\n```'} />);

    const embed = view.container.querySelector('[data-testid="rich-embed-map"]');
    expect(embed).toBeTruthy();
    expect(embed?.textContent).toContain('Lisbon');
    // The out-of-range marker is dropped by the parser, not rendered.
    expect(embed?.textContent).not.toContain('Nowhere');
    expect(embed?.querySelectorAll('[aria-pressed]').length).toBe(1);

    const link = embed?.querySelector('[data-testid="map-marker-open"]') as HTMLAnchorElement;
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toContain('openstreetmap.org');
    expect(link.getAttribute('href')).toContain('mlat=38.7223');

    view.unmount();
  });

  it('falls back to a plain code block for malformed embed payloads', async () => {
    const view = await render(<RichMessageBody content={'```zv-timeline\n{not json\n```'} />);

    expect(view.container.querySelector('[data-testid="rich-embed-timeline"]')).toBeNull();
    expect(view.container.textContent).toContain('{not json');

    view.unmount();
  });
});
