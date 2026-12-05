// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { click, press, render } from './harness';
import {
  AssistantAvatar,
  AssistantAvatarPicker,
  AVATAR_EMOJI,
  AVATAR_PRESETS,
  AVATAR_PRESET_IDS,
  assistantAvatarInitials,
  avatarToneIndex,
  findAvatarPreset,
  parseAssistantAvatarValue,
} from '../src/features/avatar';

describe('the compact avatar value', () => {
  it('reads the three kinds the contract accepts', () => {
    expect(parseAssistantAvatarValue('emoji:🦊')).toEqual({ kind: 'emoji', payload: '🦊' });
    expect(parseAssistantAvatarValue('preset:aurora')).toEqual({ kind: 'preset', payload: 'aurora' });
    expect(parseAssistantAvatarValue('image:artifact-7')).toEqual({ kind: 'image', payload: 'artifact-7' });
  });

  it('refuses a value it cannot read', () => {
    expect(parseAssistantAvatarValue('')).toBeNull();
    expect(parseAssistantAvatarValue(null)).toBeNull();
    expect(parseAssistantAvatarValue('nonsense')).toBeNull();
    expect(parseAssistantAvatarValue('unknown:thing')).toBeNull();
    expect(parseAssistantAvatarValue('emoji:')).toBeNull();
  });

  it('refuses a payload that tries to smuggle markup', () => {
    expect(parseAssistantAvatarValue('emoji:<img src=x onerror=alert(1)>')).toBeNull();
    expect(parseAssistantAvatarValue('preset:"onload="x')).toBeNull();
  });

  it('takes the initials of a name', () => {
    expect(assistantAvatarInitials('Nova')).toBe('N');
    expect(assistantAvatarInitials('Ada Lovelace')).toBe('AL');
    expect(assistantAvatarInitials('  ')).toBe('');
  });

  it('gives the same seed the same background, every time', () => {
    expect(avatarToneIndex('🦊', 8)).toBe(avatarToneIndex('🦊', 8));
    expect(avatarToneIndex('🦊', 8)).toBeLessThan(8);
    expect(avatarToneIndex('🦊', 8)).toBeGreaterThanOrEqual(0);
  });
});

describe('the assistant face', () => {
  it('draws an emoji on a curated background', async () => {
    const view = await render(<AssistantAvatar value="emoji:🦊" name="Nova" size={40} />);
    const face = view.container.querySelector('[role="img"]');

    expect(face?.getAttribute('aria-label')).toBe('Nova');
    expect(face?.textContent).toBe('🦊');
    expect(view.container.querySelector('.zv-assistant-avatar--40')).not.toBeNull();
    view.unmount();
  });

  it('draws a bundled design', async () => {
    const view = await render(<AssistantAvatar value="preset:aurora" name="Nova" size={32} />);

    expect(view.container.querySelector('svg')).not.toBeNull();
    expect(view.container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Nova');
    view.unmount();
  });

  it('shows the image the host resolves, and says who it is', async () => {
    const view = await render(
      <AssistantAvatar
        value="image:artifact-7"
        name="Nova"
        size={32}
        resolveImage={(artifactId) => (artifactId === 'artifact-7' ? 'file:///face.png' : null)}
      />,
    );
    const image = view.container.querySelector('img');

    expect(image?.getAttribute('src')).toBe('file:///face.png');
    expect(image?.getAttribute('alt')).toBe('Nova');
    view.unmount();
  });

  it('falls back to the initials when the image cannot be resolved', async () => {
    const view = await render(
      <AssistantAvatar value="image:artifact-7" name="Ada Lovelace" size={32} resolveImage={() => null} />,
    );

    expect(view.container.querySelector('img')).toBeNull();
    expect(view.container.querySelector('[role="img"]')?.textContent).toBe('AL');
    view.unmount();
  });

  it('falls back to the initials for a value it cannot read', async () => {
    const view = await render(<AssistantAvatar value="preset:unknown" name="Nova" size={32} />);

    expect(view.container.querySelector('svg')).toBeNull();
    expect(view.container.querySelector('[role="img"]')?.textContent).toBe('N');
    view.unmount();
  });

  it('offers a curated set of faces, none of them a plain circle', () => {
    expect(AVATAR_EMOJI.length).toBeGreaterThanOrEqual(20);
    expect(AVATAR_EMOJI.length).toBeLessThanOrEqual(30);
    expect(AVATAR_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(AVATAR_PRESETS.length).toBeLessThanOrEqual(8);
  });

  it('names every design with an identifier the contract accepts', () => {
    for (const id of AVATAR_PRESET_IDS) {
      expect(id).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
    }
    expect(findAvatarPreset('aurora')?.name).toBe('Aurora');
    expect(findAvatarPreset('nothing')).toBeNull();
  });
});

describe('the avatar picker', () => {
  it('offers the three sources as tabs', async () => {
    const view = await render(
      <AssistantAvatarPicker value={null} name="Nova" onChange={() => undefined} />,
    );
    const tabs = [...view.container.querySelectorAll('[role="tab"]')];

    expect(tabs.map((tab) => tab.textContent)).toEqual(['Emoji', 'Designs', 'Image']);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    view.unmount();
  });

  it('previews the chosen face at every size the product renders it', async () => {
    const view = await render(
      <AssistantAvatarPicker value="emoji:🦊" name="Nova" onChange={() => undefined} />,
    );
    const sizes = [...view.container.querySelectorAll('.zv-assistant-avatar')].map((node) =>
      node.className.match(/zv-assistant-avatar--(\d+)/)?.[1],
    );

    expect(new Set(sizes)).toEqual(new Set(['64', '40', '32', '24']));
    view.unmount();
  });

  it('reports the face the operator chose', async () => {
    const onChange = vi.fn();
    const view = await render(
      <AssistantAvatarPicker value={null} name="Nova" onChange={onChange} />,
    );
    const option = view.container.querySelector('.zv-avatar-picker__option');

    await click(option as Element);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toMatch(/^emoji:/);
    view.unmount();
  });

  it('moves between the tabs with the arrow keys', async () => {
    const view = await render(
      <AssistantAvatarPicker value={null} name="Nova" onChange={() => undefined} />,
    );
    const tabs = [...view.container.querySelectorAll('[role="tab"]')];
    const tablist = view.container.querySelector('[role="tablist"]');

    await press(tablist as Element, 'ArrowRight');

    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs[1]?.getAttribute('tabindex')).toBe('0');
    view.unmount();
  });

  it('says honestly that an image is not available yet', async () => {
    const view = await render(
      <AssistantAvatarPicker value={null} name="Nova" onChange={() => undefined} />,
    );
    const imageTab = view.container.querySelectorAll('[role="tab"]')[2];

    await click(imageTab as Element);

    const actions = [...view.container.querySelectorAll('.zv-avatar-picker__action')];
    expect(actions.length).toBe(2);
    for (const action of actions) {
      expect((action as HTMLButtonElement).disabled).toBe(true);
    }
    view.unmount();
  });

  it('shows the image the assistant already carries', async () => {
    const view = await render(
      <AssistantAvatarPicker value="image:artifact-7" name="Nova" onChange={() => undefined} />,
    );
    const imageTab = view.container.querySelectorAll('[role="tab"]')[2];

    await click(imageTab as Element);

    expect(view.container.querySelector('.zv-avatar-picker__current-image-id')?.textContent).toBe(
      'artifact-7',
    );
    view.unmount();
  });

  it('enables image artifact selection and upload when host callbacks are provided', async () => {
    const onChange = vi.fn();
    const onUpload = vi.fn();
    const view = await render(
      <AssistantAvatarPicker
        value={null}
        name="Nova"
        onChange={onChange}
        onUploadImageFile={onUpload}
        imageOptions={[{ artifactId: 'art-42', title: 'Portrait 42' }]}
      />,
    );
    const imageTab = view.container.querySelectorAll('[role="tab"]')[2];
    await click(imageTab as Element);

    const actions = [...view.container.querySelectorAll('.zv-avatar-picker__action')] as HTMLButtonElement[];
    expect(actions.length).toBe(2);
    expect(actions[0]?.disabled).toBe(false);
    expect(actions[1]?.disabled).toBe(false);

    await click(actions[1] as Element);
    const imagePanel = view.container.querySelector('[id$="-panel-image"]');
    const option = imagePanel?.querySelector('.zv-avatar-picker__option--preset') ?? null;
    expect(option).not.toBeNull();
    await click(option as Element);
    expect(onChange).toHaveBeenCalledWith('image:art-42');
    view.unmount();
  });

  it('lets the operator clear the choice', async () => {
    const onReset = vi.fn();
    const view = await render(
      <AssistantAvatarPicker
        value="emoji:🦊"
        name="Nova"
        onChange={() => undefined}
        onReset={onReset}
      />,
    );
    const reset = view.container.querySelector('.zv-avatar-picker__reset');

    await click(reset as Element);

    expect(onReset).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
