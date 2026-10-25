import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RunTimeline } from '../../../apps/zavorth-desktop/src/thread/RunTimeline.tsx';
import type { TimelineItem } from '../../../apps/zavorth-desktop/src/thread/runTimeline';
import { t } from '../../../apps/zavorth-desktop/src/i18n';

describe('RunTimeline Trajectory Scrubber (16.1.5)', () => {
  const mockItems: TimelineItem[] = [
    {
      id: 'step-1',
      kind: 'message',
      title: 'Initial user objective',
      at: 1700000000000,
      status: 'info',
    },
    {
      id: 'step-2',
      kind: 'tool',
      title: 'list_dir executed',
      at: 1700000010000,
      status: 'success',
      detail: 'found 14 files',
    },
    {
      id: 'step-3',
      kind: 'approval',
      title: 'Approval requested for file write',
      at: 1700000020000,
      status: 'approved',
    },
    {
      id: 'step-4',
      kind: 'receipt',
      title: 'Write verified and signed',
      at: 1700000030000,
      status: 'success',
    },
  ];

  it('renders trajectory scrubber bar when multiple timeline steps exist', () => {
    const markup = renderToStaticMarkup(
      React.createElement(RunTimeline, {
        items: mockItems,
      })
    );

    // Scrubber header
    expect(markup).toContain(t('thread.timeline.scrubber'));
    expect(markup).toContain('type="range"');
    expect(markup).toContain('min="0"');
    expect(markup).toContain('max="3"');

    // Controls
    expect(markup).toContain('|◀');
    expect(markup).toContain('◀');
    expect(markup).toContain('▶');
    expect(markup).toContain('▶|');

    // All items rendered in order
    expect(markup).toContain('Initial user objective');
    expect(markup).toContain('list_dir executed');
    expect(markup).toContain('Approval requested for file write');
    expect(markup).toContain('Write verified and signed');
  });

  it('does not render scrubber controls when only 1 item exists', () => {
    const singleItem: TimelineItem[] = [
      {
        id: 'step-single',
        kind: 'message',
        title: 'Single greeting',
        at: 1700000000000,
        status: 'info',
      },
    ];

    const markup = renderToStaticMarkup(
      React.createElement(RunTimeline, {
        items: singleItem,
      })
    );

    expect(markup).toContain('Single greeting');
    expect(markup).not.toContain(t('thread.timeline.scrubber'));
    expect(markup).not.toContain('type="range"');
  });
});
