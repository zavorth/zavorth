import { DockAudioFeedback } from '../../infrastructure/WebAudioFeedbackAdapter';
import {
  clearChildren,
  createElement,
  createSvgIcon,
} from '../components/ElementBuilder';
import { DOCK_ICON_PATHS } from '../components/DockIcons';

export interface PromptMessageItem {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

export interface DockPromptViewActions {
  onHeightChanged(): void;
  onSubmitPrompt(query: string, fileContext?: string): Promise<void> | void;
}

export interface DockPromptViewHost {
  element: HTMLElement;
  sync(messages: readonly PromptMessageItem[], isThinking: boolean, activeFileName?: string): void;
  focus(): void;
}

let promptMessageCounter = 1;

function renderChatBubble(msg: PromptMessageItem): HTMLElement {
  const isUser = msg.role === 'user';
  return createElement(
    'div',
    { class: `z-dock-chat-row ${isUser ? 'z-dock-chat-row--user' : ''}` },
    createElement('div', {
      class: isUser ? 'z-dock-bubble-user' : 'z-dock-bubble-assistant',
      text: msg.content,
    }),
  );
}

function renderTypingIndicator(): HTMLElement {
  return createElement(
    'div',
    { class: 'z-dock-chat-row' },
    createElement(
      'div',
      { class: 'z-dock-typing' },
      createElement('i'),
      createElement('i'),
      createElement('i'),
    ),
  );
}

function renderContextFileChip(fileName: string): HTMLElement {
  return createElement(
    'div',
    { class: 'z-dock-context-chip' },
    createElement('i', { class: 'z-dock-chip-dot' }),
    createElement('span', { text: fileName }),
  );
}

export function buildDockPromptView(actions: DockPromptViewActions): DockPromptViewHost {
  const chipContainer = createElement('div', { class: 'z-dock-chip-row' });
  const messageLog = createElement('div', { class: 'z-dock-chat-log' });
  const textInput = createElement('input', {
    type: 'text',
    class: 'z-dock-chat-input',
    placeholder: 'Ask Zavorth anything…',
    spellcheck: 'false',
  }) as HTMLInputElement;

  const sendButton = createElement(
    'button',
    { class: 'z-dock-send-btn', title: 'Dispatch prompt to Zavorth' },
    createSvgIcon(DOCK_ICON_PATHS.arrowUp, 11),
  );

  const inputBar = createElement('div', { class: 'z-dock-chat-bar' }, textInput, sendButton);
  const cardBody = createElement('div', { class: 'z-dock-chat-body' }, chipContainer, messageLog, inputBar);
  const mainCard = createElement('div', { class: 'z-dock-card z-dock-card--chat' }, cardBody);
  const viewRoot = createElement('div', { class: 'z-dock-view' }, mainCard);

  let isSubmitting = false;
  let lastMessageCount = -1;

  async function handleSend(): Promise<void> {
    const rawQuery = textInput.value.trim();
    if (!rawQuery || isSubmitting) return;

    textInput.value = '';
    isSubmitting = true;
    DockAudioFeedback.playCue('send');

    actions.onHeightChanged();
    try {
      await actions.onSubmitPrompt(rawQuery);
    } finally {
      isSubmitting = false;
      textInput.focus();
    }
  }

  sendButton.addEventListener('click', () => void handleSend());
  textInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleSend();
    }
    event.stopPropagation();
  });

  return {
    element: viewRoot,
    sync(messages: readonly PromptMessageItem[], isThinking: boolean, activeFileName?: string): void {
      const targetLabel = activeFileName ?? '';
      if (chipContainer.dataset.label !== targetLabel) {
        chipContainer.dataset.label = targetLabel;
        clearChildren(chipContainer);
        if (targetLabel) {
          chipContainer.append(renderContextFileChip(targetLabel));
        }
      }

      const totalItems = messages.length + (isThinking ? 0.5 : 0);
      if (totalItems !== lastMessageCount) {
        lastMessageCount = totalItems;
        clearChildren(messageLog);
        for (const msg of messages) {
          messageLog.append(renderChatBubble(msg));
        }
        if (isThinking) {
          messageLog.append(renderTypingIndicator());
        }
        messageLog.scrollTop = messageLog.scrollHeight;
      }

      textInput.placeholder = messages.length === 0 ? 'Ask Zavorth anything…' : 'Continue conversation…';
      textInput.disabled = isSubmitting;
    },
    focus(): void {
      textInput.focus();
      textInput.select();
    },
  };
}
