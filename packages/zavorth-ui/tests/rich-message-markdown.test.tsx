// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import React from 'react';
import {
  RichMessageBody,
  isSafeMediaUrl,
  resolveAttachmentSource,
  type ChatAttachment,
} from '../src/features/chat';
import { render } from './harness';

describe('RichMessageBody markdown robustness', () => {
  it('renders a table without leading pipes and honours alignment', async () => {
    const view = await render(
      <RichMessageBody
        content={['Name | Score', ':--- | ---:', 'Ada | 10', 'Grace | 9'].join('\n')}
      />,
    );

    const table = view.container.querySelector('table');
    expect(table).toBeTruthy();
    expect(view.container.querySelectorAll('th')).toHaveLength(2);
    expect(view.container.querySelectorAll('th')[0]?.className).toContain('text-left');
    expect(view.container.querySelectorAll('th')[1]?.className).toContain('text-right');
    expect(view.container.querySelectorAll('tbody tr')).toHaveLength(2);

    view.unmount();
  });

  it('keeps an escaped pipe inside a table cell', async () => {
    const view = await render(
      <RichMessageBody
        content={['| Pattern | Meaning |', '| --- | --- |', '| a \\| b | either |'].join('\n')}
      />,
    );

    const cells = view.container.querySelectorAll('td');
    expect(cells[0]?.textContent).toBe('a | b');
    expect(cells[1]?.textContent).toBe('either');

    view.unmount();
  });

  it('uses an image title as the alt fallback and does not treat it as part of the URL', async () => {
    const view = await render(
      <RichMessageBody content={'![diagram](https://example.com/diagram.png "Architecture")'} />,
    );

    const image = view.container.querySelector('img');
    expect(image?.getAttribute('src')).toBe('https://example.com/diagram.png');
    expect(image?.getAttribute('alt')).toBe('diagram');

    view.unmount();
  });

  it('renders reference links and hides their definitions', async () => {
    const view = await render(
      <RichMessageBody
        content={['See [the docs][docs].', '', '[docs]: https://example.com/docs'].join('\n')}
      />,
    );

    const link = view.container.querySelector('a[href="https://example.com/docs"]');
    expect(link?.textContent).toContain('the docs');
    expect(view.container.textContent).not.toContain('[docs]:');

    view.unmount();
  });

  it('never hands a raw Windows path to a media element', async () => {
    const attachment: ChatAttachment = {
      id: 'local-image',
      kind: 'image',
      name: 'photo.png',
      mimeType: 'image/png',
      filePath: 'C:\\Users\\ermys\\photo.png',
    };

    expect(isSafeMediaUrl('C:\\Users\\ermys\\photo.png')).toBe(false);
    expect(resolveAttachmentSource(attachment)).toBe('');
    expect(
      resolveAttachmentSource({ ...attachment, filePath: 'file:///C:/Users/ermys/photo.png' }),
    ).toBe('file:///C:/Users/ermys/photo.png');

    const view = await render(<RichMessageBody content="" attachments={[attachment]} />);
    expect(view.container.querySelector('img')).toBeNull();
    expect(view.container.querySelector('[data-testid="chat-inline-file-pill"]')).toBeTruthy();
    expect(view.container.textContent).toContain('photo.png');

    view.unmount();
  });
});
