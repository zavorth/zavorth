import { describe, expect, it } from 'vitest';
import { shouldIgnorePlaybackHotkey } from '@/app/starmap/playback-hotkey';

function spaceEvent(target: Element | null, defaultPrevented = false) {
  return { code: 'Space', key: ' ', defaultPrevented, target } as unknown as KeyboardEvent;
}

describe('shouldIgnorePlaybackHotkey', () => {
  it('claims Space on neutral background, where playback lives', () => {
    expect(shouldIgnorePlaybackHotkey(spaceEvent(document.body), document.body)).toBe(false);
  });

  it('leaves Space alone when it is not the Space key', () => {
    const event = { code: 'KeyA', key: 'a', defaultPrevented: false, target: document.body };
    expect(shouldIgnorePlaybackHotkey(event, document.body)).toBe(true);
  });

  it('leaves Space alone when another handler already consumed it', () => {
    expect(shouldIgnorePlaybackHotkey(spaceEvent(document.body, true), document.body)).toBe(true);
  });

  it('never steals Space from a text field, a button, or editable content', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const button = document.createElement('button');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.contentEditable = 'true';
    document.body.append(input, textarea, button, editable);

    try {
      for (const element of [input, textarea, button, editable]) {
        expect(shouldIgnorePlaybackHotkey(spaceEvent(element), element)).toBe(true);
      }
    } finally {
      input.remove();
      textarea.remove();
      button.remove();
      editable.remove();
    }
  });

  it('yields to an open context menu', () => {
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    const item = document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.tabIndex = -1;
    menu.append(item);
    document.body.append(menu);

    try {
      expect(shouldIgnorePlaybackHotkey(spaceEvent(item), item)).toBe(true);
      expect(shouldIgnorePlaybackHotkey(spaceEvent(item), document.body)).toBe(true);
    } finally {
      menu.remove();
    }
  });
});
