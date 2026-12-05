// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { click, render } from './harness';
import { AssistantAvatar, AssistantAvatarPicker } from '../src/features/avatar';

describe('AssistantAvatar', () => {
  it('renders an emoji with the assistant name as its accessible label', async () => {
    const view = await render(<AssistantAvatar value="emoji:🦊" name="Zavorth" size={32} />);
    const glyph = view.container.querySelector('[role="img"]');

    expect(glyph?.textContent).toBe('🦊');
    expect(glyph?.getAttribute('aria-label')).toBe('Zavorth');
    view.unmount();
  });

  it('renders a bundled design instead of the initials', async () => {
    const view = await render(<AssistantAvatar value="preset:aurora" name="Zavorth" />);

    expect(view.container.querySelector('.zv-assistant-avatar__preset')).not.toBeNull();
    expect(view.container.querySelector('.zv-assistant-avatar__initials')).toBeNull();
    view.unmount();
  });

  it('falls back to the initials when the design is unknown', async () => {
    const view = await render(<AssistantAvatar value="preset:missing" name="Zavorth" />);

    expect(view.container.querySelector('.zv-assistant-avatar__initials')?.textContent).toBe('Z');
    view.unmount();
  });

  it('renders an image only when the host resolves the artifact', async () => {
    const resolved = await render(
      <AssistantAvatar
        value="image:artifact-1"
        name="Zavorth"
        resolveImage={() => 'data:image/png;base64,AAAA'}
      />,
    );
    const image = resolved.container.querySelector('img');

    expect(image?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(image?.getAttribute('alt')).toBe('Zavorth');
    resolved.unmount();

    const unresolved = await render(
      <AssistantAvatar value="image:artifact-1" name="Zavorth" />,
    );

    expect(unresolved.container.querySelector('img')).toBeNull();
    expect(
      unresolved.container.querySelector('.zv-assistant-avatar__initials')?.textContent,
    ).toBe('Z');
    unresolved.unmount();
  });
});

describe('AssistantAvatarPicker', () => {
  it('offers the three sources and reports the chosen design', async () => {
    const onChange = vi.fn();
    const view = await render(
      <AssistantAvatarPicker value={null} name="Zavorth" onChange={onChange} />,
    );

    const tabs = [...view.container.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Emoji', 'Designs', 'Image']);

    const designs = tabs.find((tab) => tab.textContent === 'Designs');
    await click(designs as Element);

    const aurora = view.container.querySelector('button[aria-label="Aurora"]');
    expect(aurora).not.toBeNull();
    await click(aurora as Element);

    expect(onChange).toHaveBeenCalledWith('preset:aurora');
    view.unmount();
  });

  it('reports the chosen emoji through the same contract', async () => {
    const onChange = vi.fn();
    const view = await render(
      <AssistantAvatarPicker value={null} name="Zavorth" onChange={onChange} />,
    );

    const options = [...view.container.querySelectorAll('.zv-avatar-picker__option')];
    expect(options.length).toBeGreaterThan(0);

    const first = options[0] as Element;
    const emoji = first.getAttribute('aria-label');
    expect(emoji).toBeTruthy();
    await click(first);

    expect(onChange).toHaveBeenCalledWith(`emoji:${emoji}`);
    view.unmount();
  });
});
