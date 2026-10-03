// Chat view for Zavorth Dynamic Island.
// Precision ported from Coucou PromptView with responsive growing height.

import { Sound } from '../core/sound';
import { State, type ChatMessage } from '../core/state';
import { clear, h, svg } from './dom';
import { ICONS } from './icons';
import type { ViewHost } from './views';

let nextId = 1;

function bubble(message: ChatMessage): HTMLElement {
  if (message.role === 'user') {
    return h(
      'div',
      { class: 'chat-row user' },
      h('div', { class: 'bubble', text: message.content }),
    );
  }
  return h('div', { class: 'chat-row' }, h('div', { class: 'reply', text: message.content }));
}

function typingDots(): HTMLElement {
  return h(
    'div',
    { class: 'chat-row' },
    h('div', { class: 'typing' }, h('i'), h('i'), h('i')),
  );
}

function contextChip(label: string): HTMLElement {
  const chip = h(
    'div',
    { class: 'chip' },
    h('i', { class: 'chip-dot' }),
    h('span', { text: label }),
  );
  requestAnimationFrame(() => chip.classList.add('settled'));
  return chip;
}

export function buildPrompt(onHeightChange: () => void): ViewHost {
  const chipRow = h('div', { class: 'chip-row' });
  const log = h('div', { class: 'chat-log' });
  const input = h('input', {
    type: 'text',
    class: 'chat-input',
    placeholder: 'Ask Zavorth anything…',
    spellcheck: 'false',
  }) as HTMLInputElement;
  const send = h('button', { class: 'send-btn', title: 'Send' }, svg(ICONS.arrowUp, 11));
  const bar = h('div', { class: 'chat-bar' }, input, send);

  const el = h(
    'div',
    { class: 'view' },
    h('div', { class: 'card wash chat-card' }, h('div', { class: 'chat-body' }, chipRow, log, bar)),
  );
  (el.querySelector('.card') as HTMLElement).style.setProperty(
    '--wash',
    'rgba(16, 185, 129, 0.45)',
  );

  let sending = false;
  let renderedCount = -1;

  async function submit(): Promise<void> {
    const query = input.value.trim();
    if (!query || sending) return;
    input.value = '';
    sending = true;
    Sound.play('send');

    State.chatHistory.push({ id: nextId++, role: 'user', content: query });
    State.stateOverride = 'thinking';
    State.notify();
    onHeightChange();

    try {
      // Send turn to active desktop session bridge
      const island = window.zavorthDesktop?.island;
      if (island) {
        island.sendControl({
          type: 'chat-query',
          query,
          fileContext: State.droppedFile ? State.droppedFile.path : undefined,
        });
      }

      // Fallback or interactive acknowledgement
      setTimeout(() => {
        State.chatHistory.push({
          id: nextId++,
          role: 'assistant',
          content: `Task dispatched to active ensemble: "${query}"`,
        });
        State.stateOverride = null;
        Sound.play('finish');
        sending = false;
        State.notify();
        onHeightChange();
        input.focus();
      }, 750);
    } catch (err) {
      State.stateOverride = null;
      State.noteMessage = String(err).replace(/^Error:\s*/, '');
      State.view = 'note';
      Sound.play('error');
      sending = false;
      State.notify();
      onHeightChange();
      input.focus();
    }
  }

  send.addEventListener('click', () => void submit());
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') {
      e.preventDefault();
      void submit();
    }
    e.stopPropagation();
  });

  return {
    el,
    sync(): void {
      const file = State.droppedFile;
      const wantChip = file?.name ?? '';
      if (chipRow.dataset.label !== wantChip) {
        chipRow.dataset.label = wantChip;
        clear(chipRow);
        if (wantChip) chipRow.append(contextChip(wantChip));
      }

      const thinking = State.stateOverride === 'thinking';
      const count = State.chatHistory.length + (thinking ? 0.5 : 0);
      if (count !== renderedCount) {
        renderedCount = count;
        clear(log);
        for (const m of State.chatHistory) log.append(bubble(m));
        if (thinking) log.append(typingDots());
        log.scrollTop = log.scrollHeight;
      }

      input.placeholder = State.chatHistory.length === 0 ? 'Ask Zavorth anything…' : 'Continue…';
      input.disabled = sending;
    },
    focus(): void {
      input.focus();
      input.select();
    },
  };
}
