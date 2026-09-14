export type KeyboardShortcutContext = {
  target: EventTarget | null;
  isEditing: boolean;
};

export type KeyboardShortcut = {
  combo: string;
  description: string;
  allowWhileEditing?: boolean;
  action: () => void;
};

export type KeyboardShortcutsOptions = {
  root?: Document;
  onOpenPalette: () => void;
  onActivateSector: (sectorId: string) => void;
  onFocusSearch: () => void;
  onNewSession: () => void;
  onOpenHelp: () => void;
};

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable
      || target.matches('input, textarea, select, [contenteditable="true"]'));
}

export function matchesCombo(event: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split('+');
  const key = parts.pop() || '';
  const wantsCtrl = parts.includes('ctrl') || parts.includes('cmd');
  const wantsShift = parts.includes('shift');
  const wantsAlt = parts.includes('alt');
  const wantsMeta = parts.includes('meta') || parts.includes('cmd');
  const actualKey = event.key.toLowerCase();
  const keyMatches = actualKey === key || (key === '/' && actualKey === '?') || (key === '?' && actualKey === '/');
  const modifierMatches = wantsCtrl
    ? event.ctrlKey || event.metaKey
    : event.ctrlKey === false && event.metaKey === false;

  return keyMatches
    && modifierMatches
    && event.shiftKey === wantsShift
    && event.altKey === wantsAlt
    && (wantsMeta ? event.metaKey : true);
}

export function createKeyboardShortcuts(options: KeyboardShortcutsOptions) {
  const root = options.root ?? document;
  const shortcuts: KeyboardShortcut[] = [
    { combo: 'ctrl+k', description: 'Open command palette', action: options.onOpenPalette },
    { combo: 'g+d', description: 'Open dashboard', action: () => options.onActivateSector('overview') },
    { combo: 'g+c', description: 'Open chat', action: () => options.onActivateSector('terminal') },
    { combo: 'g+m', description: 'Open memory', action: () => options.onActivateSector('nodes') },
    { combo: '/', description: 'Focus search', action: options.onFocusSearch },
    { combo: 'n', description: 'Start a new session', action: options.onNewSession },
    { combo: 'shift+/', description: 'Show keyboard shortcuts', action: options.onOpenHelp },
  ];
  let sequence = '';
  let sequenceTimer = 0;

  function clearSequence(): void {
    sequence = '';
    window.clearTimeout(sequenceTimer);
    sequenceTimer = 0;
  }

  function handleKeydown(event: KeyboardEvent): void {
    const context: KeyboardShortcutContext = {
      target: event.target,
      isEditing: isEditableTarget(event.target),
    };
    const key = event.key.toLowerCase();
    const single = shortcuts.find((shortcut) => !shortcut.combo.startsWith('g+') && matchesCombo(event, shortcut.combo));
    if (single && (!context.isEditing || single.allowWhileEditing)) {
      event.preventDefault();
      clearSequence();
      single.action();
      return;
    }

    if (context.isEditing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === 'g') {
      event.preventDefault();
      sequence = 'g';
      window.clearTimeout(sequenceTimer);
      sequenceTimer = window.setTimeout(clearSequence, 900);
      return;
    }
    if (!sequence) return;

    const combo = `g+${key}`;
    const matched = shortcuts.find((shortcut) => shortcut.combo === combo);
    clearSequence();
    if (!matched) return;
    event.preventDefault();
    matched.action();
  }

  root.addEventListener('keydown', handleKeydown);
  return {
    shortcuts: shortcuts.slice(),
    destroy: () => {
      clearSequence();
      root.removeEventListener('keydown', handleKeydown);
    },
  };
}
