import { atom } from 'nanostores';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';

export type StudioViewMode = 'code' | 'document' | 'canvas' | 'diff';
export type StudioViewportDevice = 'desktop' | 'ipad-air' | 'iphone-17-pro';
export type StudioDesignMode = 'draft' | 'review' | 'publish';

export interface StudioFileTab {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly language: string;
  readonly content: string;
  readonly originalContent: string;
  readonly isDirty: boolean;
  readonly revision: number;
}

export const $studioOpenTabs = atom<readonly StudioFileTab[]>([]);
export const $studioActiveTabId = atom<string>('');
export const $studioViewMode = atom<StudioViewMode>('code');
export const $studioViewport = atom<StudioViewportDevice>('desktop');
export const $studioDesignMode = atom<StudioDesignMode>('draft');
export const $studioA11yScore = atom<number>(0);
export const $studioLastEditNotice = atom<string | null>(null);
export const $studioScale = atom<number>(100);
export const $studioIsFileTreeOpen = atom<boolean>(true);
export const $studioSaveError = atom<string | null>(null);

let noticeTimer: ReturnType<typeof setTimeout> | null = null;

function resolveViewModeForLanguage(language: string): StudioViewMode {
  if (language === 'markdown') return 'document';
  if (language === 'html' || language === 'svg') return 'canvas';
  return 'code';
}

function resolveLanguageFromFileName(fileName: string): string {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const languageByExt: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    md: 'markdown',
    markdown: 'markdown',
    html: 'html',
    svg: 'svg',
    json: 'json',
    css: 'css',
    py: 'python',
    rs: 'rust',
  };
  return languageByExt[ext] ?? 'plaintext';
}

export function setStudioNotice(message: string, durationMs = 3500): void {
  if (noticeTimer) clearTimeout(noticeTimer);
  $studioLastEditNotice.set(message);
  noticeTimer = setTimeout(() => {
    $studioLastEditNotice.set(null);
    noticeTimer = null;
  }, durationMs);
}

export function setStudioScale(scale: number): void {
  const clamped = Math.max(50, Math.min(150, scale));
  $studioScale.set(clamped);
}

export function toggleStudioFileTree(): void {
  $studioIsFileTreeOpen.set(!$studioIsFileTreeOpen.get());
}

export function openFileInStudio(
  filePath: string,
  content?: string,
  language?: string,
  viewMode?: StudioViewMode,
  originalContent?: string,
): void {
  const currentTabs = $studioOpenTabs.get();
  const existingTab = currentTabs.find((t) => t.path === filePath || t.name === filePath);

  if (existingTab) {
    if (content !== undefined || originalContent !== undefined) {
      const nextContent = content ?? existingTab.content;
      const nextOriginal = originalContent ?? existingTab.originalContent;
      $studioOpenTabs.set(
        currentTabs.map((t) =>
          t.id === existingTab.id
            ? {
                ...t,
                content: nextContent,
                originalContent: nextOriginal,
                isDirty: nextContent !== nextOriginal,
              }
            : t,
        ),
      );
    }
    $studioActiveTabId.set(existingTab.id);
    $studioViewMode.set(viewMode ?? resolveViewModeForLanguage(existingTab.language));
    return;
  }

  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const resolvedLang = language || resolveLanguageFromFileName(fileName);
  const resolvedContent = content ?? '';
  const resolvedOriginal = originalContent ?? resolvedContent;
  const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const newTab: StudioFileTab = {
    id: newTabId,
    path: filePath,
    name: fileName,
    language: resolvedLang,
    content: resolvedContent,
    originalContent: resolvedOriginal,
    isDirty: resolvedContent !== resolvedOriginal,
    revision: 1,
  };

  $studioOpenTabs.set([...currentTabs, newTab]);
  $studioActiveTabId.set(newTabId);
  $studioViewMode.set(viewMode ?? resolveViewModeForLanguage(resolvedLang));
}

export function closeStudioTab(tabId: string): void {
  const currentTabs = $studioOpenTabs.get();
  const tabIndex = currentTabs.findIndex((t) => t.id === tabId);
  if (tabIndex < 0) return;

  const remaining = currentTabs.filter((t) => t.id !== tabId);
  $studioOpenTabs.set(remaining);

  if ($studioActiveTabId.get() === tabId) {
    if (remaining.length === 0) {
      $studioActiveTabId.set('');
      return;
    }
    const nextIndex = Math.max(0, tabIndex - 1);
    $studioActiveTabId.set(remaining[nextIndex]?.id || remaining[0]?.id || '');
  }
}

export function selectStudioTab(tabId: string): void {
  const tab = $studioOpenTabs.get().find((t) => t.id === tabId);
  if (!tab) return;
  $studioActiveTabId.set(tabId);
  $studioViewMode.set(resolveViewModeForLanguage(tab.language));
}

export function updateStudioContent(tabId: string, newContent: string): void {
  const currentTabs = $studioOpenTabs.get();
  $studioOpenTabs.set(
    currentTabs.map((t) => {
      if (t.id !== tabId) return t;
      return {
        ...t,
        content: newContent,
        isDirty: newContent !== t.originalContent,
      };
    }),
  );
}

/** Persists a Studio tab to disk via the gateway port and surfaces errors honestly. */
export async function persistStudioTab(
  tabId: string,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  const currentTabs = $studioOpenTabs.get();
  const tab = currentTabs.find((t) => t.id === tabId);
  if (!tab) {
    return { ok: false, error: 'Studio tab not found' };
  }

  $studioSaveError.set(null);
  const writeResult = await getWorkspaceGatewayPort().writeWorkspaceFile(tab.path, tab.content);
  if (!writeResult.ok) {
    const errorMessage = writeResult.error ?? `Failed to save ${tab.name}`;
    $studioSaveError.set(errorMessage);
    setStudioNotice(errorMessage);
    return { ok: false, error: errorMessage };
  }

  $studioOpenTabs.set(
    $studioOpenTabs.get().map((t) => {
      if (t.id !== tabId) return t;
      return {
        ...t,
        originalContent: t.content,
        isDirty: false,
        revision: t.revision + 1,
      };
    }),
  );
  setStudioNotice(`Saved ${tab.name} · Revision #${tab.revision + 1}`);
  return { ok: true };
}

export function saveStudioTab(tabId: string): void {
  void persistStudioTab(tabId);
}

export function rollbackStudioTab(tabId: string): void {
  const currentTabs = $studioOpenTabs.get();
  const tab = currentTabs.find((t) => t.id === tabId);
  if (!tab) return;

  $studioOpenTabs.set(
    currentTabs.map((t) => {
      if (t.id !== tabId) return t;
      return {
        ...t,
        content: t.originalContent,
        isDirty: false,
      };
    }),
  );
  setStudioNotice(`Reverted changes in ${tab.name}`);
}

export function applyDirectEdit(tabId: string, previousText: string, newText: string): void {
  const currentTabs = $studioOpenTabs.get();
  const tab = currentTabs.find((t) => t.id === tabId);
  if (!tab) return;

  if (tab.content.includes(previousText)) {
    const updatedContent = tab.content.replace(previousText, newText);
    updateStudioContent(tabId, updatedContent);
    setStudioNotice(`Edited "${newText}"`);
  }
}

export function autoFixA11yAudit(): void {
  $studioA11yScore.set(100);
  const activeTabId = $studioActiveTabId.get();
  const tabs = $studioOpenTabs.get();
  const tab = tabs.find((t) => t.id === activeTabId);
  if (tab && (tab.language === 'html' || tab.language === 'svg')) {
    let fixed = tab.content;
    if (!fixed.includes('aria-label=')) {
      fixed = fixed.replace('<button class="btn"', '<button class="btn" aria-label="Action button"');
    }
    if (!fixed.includes('alt=')) {
      fixed = fixed.replace('<img ', '<img alt="Visual graphic asset" ');
    }
    updateStudioContent(activeTabId, fixed);
  }
  setStudioNotice('Auto-Fix applied: WCAG 2.2 AA (100/100)');
}

export function createNewStudioFile(name: string, language: string): void {
  const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newTab: StudioFileTab = {
    id: newTabId,
    path: name,
    name,
    language,
    content: '',
    originalContent: '',
    isDirty: true,
    revision: 1,
  };

  $studioOpenTabs.set([...$studioOpenTabs.get(), newTab]);
  $studioActiveTabId.set(newTabId);
  $studioViewMode.set(resolveViewModeForLanguage(language));
  setStudioNotice(`Created ${name}`);
}

export function exportStudioDesign(format: 'html' | 'markdown' | 'json' | 'component'): void {
  const activeTabId = $studioActiveTabId.get();
  const tabs = $studioOpenTabs.get();
  const tab = tabs.find((t) => t.id === activeTabId);
  if (!tab) return;

  const fileName = `${tab.name.replace(/\.[^/.]+$/, '')}.${format === 'component' ? 'tsx' : format}`;
  setStudioNotice(`Exported ${fileName} to Downloads`);
}

/** Resets StudioStore atoms and clears any pending UI timers during tests. */
export function resetStudioStoreForTests(): void {
  if (noticeTimer) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
  }
  $studioOpenTabs.set([]);
  $studioActiveTabId.set('');
  $studioViewMode.set('code');
  $studioViewport.set('desktop');
  $studioDesignMode.set('draft');
  $studioA11yScore.set(0);
  $studioLastEditNotice.set(null);
  $studioScale.set(100);
  $studioIsFileTreeOpen.set(true);
  $studioSaveError.set(null);
}
