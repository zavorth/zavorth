import { atom } from 'nanostores';

export type AnnotatePinKind = 'area' | 'element';

export interface AnnotateRect {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface AnnotateIdentity {
  readonly compact?: string;
  readonly selector?: string;
  readonly xpath?: string;
  readonly tagName?: string;
  readonly elementText?: string;
  readonly htmlSnippet?: string;
  readonly computedStyles?: Readonly<Record<string, string>>;
  readonly elementBounds?: AnnotateRect;
}

export interface AnnotatePin {
  readonly id: string;
  readonly number: number;
  readonly note: string;
  readonly kind?: AnnotatePinKind;
  readonly rect?: AnnotateRect;
  readonly pageTitle?: string;
  readonly pageUrl?: string;
  readonly imageDataUrl?: string;
  readonly identity?: AnnotateIdentity;
}

export type AnnotatePinDraft = Omit<AnnotatePin, 'id' | 'number'> & {
  readonly id?: string;
  readonly number?: number;
};

export interface AnnotateStack {
  readonly nextNumber: number;
  readonly pins: readonly AnnotatePin[];
}

export interface ActiveSideQuery {
  readonly id: string;
  readonly query: string;
  readonly answer: string;
  readonly status: 'loading' | 'ready' | 'error';
  readonly error?: string;
}

// ============================================================================
// Atoms
// ============================================================================

export const $isRewindModalOpen = atom<boolean>(false);
export const $isWorktreeDialogOpen = atom<boolean>(false);
export const $annotationMode = atom<boolean>(false);
export const $annotateStack = atom<AnnotateStack>({ nextNumber: 1, pins: [] });
export const $pendingPinAttachments = atom<readonly AnnotatePin[]>([]);
export const $activeSideQuery = atom<ActiveSideQuery | null>(null);

// ============================================================================
// Modal & Mode Controls
// ============================================================================

export function openRewindModal(): void {
  $isRewindModalOpen.set(true);
}

export function closeRewindModal(): void {
  $isRewindModalOpen.set(false);
}

export function openWorktreeDialog(): void {
  $isWorktreeDialogOpen.set(true);
}

export function closeWorktreeDialog(): void {
  $isWorktreeDialogOpen.set(false);
}

export function setAnnotationMode(enabled: boolean): void {
  $annotationMode.set(enabled);
}

export function toggleAnnotationMode(): void {
  $annotationMode.set(!$annotationMode.get());
}

// ============================================================================
// Annotate Stack Operations (Pure & Store-Mutating Overloads)
// ============================================================================

export function emptyAnnotateStack(): AnnotateStack {
  return { nextNumber: 1, pins: [] };
}

export function addAnnotatePin(draft: AnnotatePinDraft): AnnotatePin;
export function addAnnotatePin(stack: AnnotateStack, draft: AnnotatePinDraft): AnnotateStack;
export function addAnnotatePin(
  stackOrDraft: AnnotateStack | AnnotatePinDraft,
  maybeDraft?: AnnotatePinDraft,
): AnnotatePin | AnnotateStack {
  if (maybeDraft !== undefined && 'pins' in stackOrDraft) {
    const stack = stackOrDraft as AnnotateStack;
    const pin: AnnotatePin = {
      ...maybeDraft,
      id: maybeDraft.id || `annotate-${stack.nextNumber}`,
      number: maybeDraft.number ?? stack.nextNumber,
      note: maybeDraft.note ?? '',
    };
    return {
      nextNumber: stack.nextNumber + 1,
      pins: [...stack.pins, pin],
    };
  }

  const draft = stackOrDraft as AnnotatePinDraft;
  const current = $annotateStack.get();
  const pin: AnnotatePin = {
    ...draft,
    id: draft.id || `annotate-${current.nextNumber}`,
    number: draft.number ?? current.nextNumber,
    note: draft.note ?? '',
  };
  $annotateStack.set({
    nextNumber: current.nextNumber + 1,
    pins: [...current.pins, pin],
  });
  return pin;
}

export function updateAnnotatePinNote(id: string, note: string): void;
export function updateAnnotatePinNote(stack: AnnotateStack, id: string, note: string): AnnotateStack;
export function updateAnnotatePinNote(
  stackOrId: AnnotateStack | string,
  idOrNote: string,
  maybeNote?: string,
): void | AnnotateStack {
  if (typeof stackOrId === 'object' && 'pins' in stackOrId && maybeNote !== undefined) {
    const stack = stackOrId as AnnotateStack;
    const id = idOrNote;
    const note = maybeNote;
    return {
      ...stack,
      pins: stack.pins.map((pin) => (pin.id === id ? { ...pin, note } : pin)),
    };
  }

  const id = stackOrId as string;
  const note = idOrNote;
  const current = $annotateStack.get();
  $annotateStack.set({
    ...current,
    pins: current.pins.map((pin) => (pin.id === id ? { ...pin, note } : pin)),
  });
}

export function removeAnnotatePin(id: string): void;
export function removeAnnotatePin(stack: AnnotateStack, id: string): AnnotateStack;
export function removeAnnotatePin(
  stackOrId: AnnotateStack | string,
  maybeId?: string,
): void | AnnotateStack {
  if (typeof stackOrId === 'object' && 'pins' in stackOrId && maybeId !== undefined) {
    const stack = stackOrId as AnnotateStack;
    return {
      ...stack,
      pins: stack.pins.filter((pin) => pin.id !== maybeId),
    };
  }

  const id = stackOrId as string;
  const current = $annotateStack.get();
  $annotateStack.set({
    ...current,
    pins: current.pins.filter((pin) => pin.id !== id),
  });
}

export function clearAnnotatePins(): void;
export function clearAnnotatePins(stack: AnnotateStack): AnnotateStack;
export function clearAnnotatePins(stack?: AnnotateStack): void | AnnotateStack {
  if (stack !== undefined) {
    return {
      ...stack,
      pins: [],
    };
  }
  const current = $annotateStack.get();
  $annotateStack.set({
    ...current,
    pins: [],
  });
}

// ============================================================================
// Pin Attachments for Composer
// ============================================================================

export function attachPinToComposer(pin: AnnotatePin): void {
  const current = $pendingPinAttachments.get();
  $pendingPinAttachments.set([...current, pin]);
}

/** Formats a DOM-rich annotation pin into a concise summary for composer attachment. */
export function formatPinSummary(pin: AnnotatePin): string {
  const parts: string[] = [];
  if (pin.identity?.tagName) {
    parts.push(`<${pin.identity.tagName.toLowerCase()}>`);
  }
  if (pin.identity?.selector) {
    parts.push(pin.identity.selector);
  }
  if (pin.note.trim()) {
    parts.push(`Note: ${pin.note.trim()}`);
  }
  if (pin.identity?.elementText) {
    parts.push(`Text: "${pin.identity.elementText.slice(0, 100)}"`);
  }
  if (pin.identity?.elementBounds && pin.identity.elementBounds.width > 0 && pin.identity.elementBounds.height > 0) {
    const b = pin.identity.elementBounds;
    parts.push(`Box: ${Math.round(b.width)}x${Math.round(b.height)}`);
  }
  if (pin.identity?.computedStyles) {
    const styleEntries = Object.entries(pin.identity.computedStyles)
      .filter(([, value]) => typeof value === 'string' && value.trim().length > 0)
      .slice(0, 8)
      .map(([key, value]) => `${key}:${value.trim()}`);
    if (styleEntries.length > 0) {
      parts.push(`CSS: ${styleEntries.join('; ')}`);
    }
  }
  if (pin.pageUrl) {
    parts.push(`URL: ${pin.pageUrl}`);
  }
  return parts.join(' | ');
}

export function consumePendingPinAttachments(): readonly AnnotatePin[] {
  const pins = $pendingPinAttachments.get();
  $pendingPinAttachments.set([]);
  return pins;
}

// ============================================================================
// Side Query (/btw) Controls
// ============================================================================

export function setActiveSideQuery(query: ActiveSideQuery | null): void {
  $activeSideQuery.set(query);
}

export function clearActiveSideQuery(): void {
  $activeSideQuery.set(null);
}

// ============================================================================
// Test Lifecycle Helper
// ============================================================================

export function resetPreviewOverlayStoreForTests(): void {
  $isRewindModalOpen.set(false);
  $isWorktreeDialogOpen.set(false);
  $annotationMode.set(false);
  $annotateStack.set({ nextNumber: 1, pins: [] });
  $pendingPinAttachments.set([]);
  $activeSideQuery.set(null);
}
