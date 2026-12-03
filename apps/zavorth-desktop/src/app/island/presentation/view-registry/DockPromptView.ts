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
  /** Raw model id that produced this assistant row (e.g. 'claude-3-7-sonnet').
   *  Assistant rows only; displayed verbatim, no provider sniffing. */
  model?: string;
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

const CODE_FENCE_PATTERN = /```(\w*)\n?([\s\S]*?)```/g;
const INLINE_MARKUP_PATTERN = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
const LIST_ITEM_PATTERN = /^\s*[-*]\s+(.*)$/;
const COPY_FEEDBACK_MS = 1200;

/** First-render timestamp per message id (local clock; Frente C may replace). */
const bubbleTimestamps = new Map<number, string>();

function resolveBubbleTimestamp(id: number): string {
  let stamp = bubbleTimestamps.get(id);
  if (!stamp) {
    stamp = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    bubbleTimestamps.set(id, stamp);
  }
  return stamp;
}

/** Inline flavored text: **bold** and `inline code`. No HTML, only nodes. */
function renderInlineMarkup(container: HTMLElement, text: string): void {
  for (const part of text.split(INLINE_MARKUP_PATTERN)) {
    if (part.length === 0) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      container.append(createElement('strong', { text: part.slice(2, -2) }));
    } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      container.append(createElement('code', { class: 'z-dock-inline-code', text: part.slice(1, -1) }));
    } else {
      container.append(part);
    }
  }
}

/** Code fence with a copy affordance. */
function renderCodeBlock(code: string): HTMLElement {
  const pre = createElement('pre', { class: 'z-dock-fence-code', text: code.replace(/\n$/, '') });
  const copyButton = createElement(
    'button',
    { class: 'z-dock-fence-copy', type: 'button', text: 'Copy' },
  );
  copyButton.addEventListener('click', () => {
    const codeText = pre.textContent ?? '';
    const flashCopied = (): void => {
      const checkIcon = createSvgIcon(DOCK_ICON_PATHS.check, 10, { strokeWidth: 2.4 });
      checkIcon.style.display = 'inline-block';
      checkIcon.style.marginRight = '4px';
      checkIcon.style.verticalAlign = '-1px';
      clearChildren(copyButton);
      copyButton.append(checkIcon, document.createTextNode('Copied'));
      copyButton.classList.add('is-copied');
      window.setTimeout(() => {
        clearChildren(copyButton);
        copyButton.append(document.createTextNode('Copy'));
        copyButton.classList.remove('is-copied');
      }, COPY_FEEDBACK_MS);
    };
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      flashCopied();
      return;
    }
    clipboard.writeText(codeText).then(flashCopied).catch(() => {
      // Clipboard denied: still surface the feedback affordance honestly.
      copyButton.textContent = 'Copy failed';
      window.setTimeout(() => {
        copyButton.textContent = 'Copy';
      }, COPY_FEEDBACK_MS);
    });
  });
  return createElement('div', { class: 'z-dock-fence' }, copyButton, pre);
}

/** Minimal prose: paragraphs, simple -/* lists, inline markup. */
function renderProse(container: HTMLElement, text: string): void {
  const lines = text.split('\n');
  let list: HTMLElement | null = null;
  for (const rawLine of lines) {
    const line = rawLine;
    const itemMatch = LIST_ITEM_PATTERN.exec(line);
    if (itemMatch) {
      if (!list) {
        list = createElement('ul', { class: 'z-dock-bubble-list' });
        container.append(list);
      }
      const item = createElement('li', {});
      renderInlineMarkup(item, itemMatch[1]);
      list.append(item);
      continue;
    }
    list = null;
    if (line.trim().length === 0) continue;
    const paragraph = createElement('p', { class: 'z-dock-bubble-text' });
    renderInlineMarkup(paragraph, line);
    container.append(paragraph);
  }
}

function renderBubbleBody(content: string): HTMLElement {
  const body = createElement('div', { class: 'z-dock-bubble-body' });
  CODE_FENCE_PATTERN.lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = CODE_FENCE_PATTERN.exec(content)) !== null) {
    renderProse(body, content.slice(cursor, match.index));
    body.append(renderCodeBlock(match[2]));
    cursor = match.index + match[0].length;
  }
  renderProse(body, content.slice(cursor));
  return body;
}

function renderBubbleMeta(msg: PromptMessageItem): HTMLElement {
  // The model rides the reserved `data-model` slot as the raw string the
  // gateway reported — assistant rows only (a user row is the human's).
  // CSS (island.css ::before, attr(data-model)) paints it; JS never truncates.
  const model = msg.role === 'assistant' ? msg.model ?? '' : '';
  const status = createElement('span', {
    class: 'z-dock-bubble-status',
    'data-model': model,
    text: msg.role === 'user' ? 'Sent' : 'Delivered',
  });
  return createElement(
    'div',
    { class: 'z-dock-bubble-meta' },
    status,
    createElement('span', { class: 'z-dock-bubble-time', text: resolveBubbleTimestamp(msg.id) }),
  );
}

function renderChatBubble(msg: PromptMessageItem): HTMLElement {
  const isUser = msg.role === 'user';
  return createElement(
    'div',
    { class: `z-dock-chat-row ${isUser ? 'z-dock-chat-row--user' : ''}` },
    createElement(
      'div',
      { class: isUser ? 'z-dock-bubble-user' : 'z-dock-bubble-assistant' },
      renderBubbleBody(msg.content),
      renderBubbleMeta(msg),
    ),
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
