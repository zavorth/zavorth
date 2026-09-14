export type HovercardRendererOptions = {
  translate?: (value: string) => string;
};

const CARD_ID = 'zv-hovercard';

export function createHovercardRenderer(root: ParentNode, options: HovercardRendererOptions = {}) {
  let card: HTMLElement | null = null;
  let timer = 0;

  const ensureCard = (): HTMLElement => {
    if (card?.isConnected) return card;
    card = document.createElement('aside');
    card.id = CARD_ID;
    card.setAttribute('role', 'tooltip');
    card.hidden = true;
    card.className = 'zv-hovercard';
    document.body.append(card);
    return card;
  };
  const hide = (): void => {
    window.clearTimeout(timer);
    if (card) card.hidden = true;
  };
  const show = (target: Element): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const content = target.getAttribute('data-hovercard');
      if (!content) return;
      const node = ensureCard();
      const title = target.getAttribute('data-hovercard-title') || 'Details';
      node.innerHTML = `<strong>${escapeHtml(options.translate?.(title) || title)}</strong><span>${escapeHtml(content)}</span>`;
      node.hidden = false;
      const bounds = target.getBoundingClientRect();
      const width = node.getBoundingClientRect().width;
      node.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, bounds.left))}px`;
      node.style.top = `${Math.min(window.innerHeight - node.getBoundingClientRect().height - 8, bounds.bottom + 8)}px`;
    }, 240);
  };
  const handleOver = (event: Event): void => {
    const target = event.target instanceof Element ? event.target.closest('[data-hovercard]') : null;
    if (target) show(target);
  };
  const handleOut = (): void => hide();
  const handleFocus = (event: FocusEvent): void => {
    const target = event.target instanceof Element ? event.target.closest('[data-hovercard]') : null;
    if (target) show(target);
  };
  const handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') hide();
  };
  root.addEventListener('pointerover', handleOver);
  root.addEventListener('pointerenter', handleOver, true);
  root.addEventListener('mouseover', handleOver);
  root.addEventListener('pointerout', handleOut);
  root.addEventListener('mouseout', handleOut);
  root.addEventListener('focusin', handleFocus as EventListener);
  root.addEventListener('focusout', handleOut);
  root.addEventListener('keydown', handleKeydown as EventListener);
  window.addEventListener('keydown', handleKeydown as EventListener);
  return () => {
    hide();
    root.removeEventListener('pointerover', handleOver);
    root.removeEventListener('pointerenter', handleOver, true);
    root.removeEventListener('mouseover', handleOver);
    root.removeEventListener('pointerout', handleOut);
    root.removeEventListener('mouseout', handleOut);
    root.removeEventListener('focusin', handleFocus as EventListener);
    root.removeEventListener('focusout', handleOut);
    root.removeEventListener('keydown', handleKeydown as EventListener);
    window.removeEventListener('keydown', handleKeydown as EventListener);
    card?.remove();
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
