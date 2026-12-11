import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { Menu, MenuItem, MenuSeparator, useTranslator } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { openSurface } from '@/core/shell/SurfaceBus';
import { commandPaletteOpenStore } from '@/core/shell/LayoutBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { checkForUpdates } from '@/core/settings/updaterClient';
import { rendererLogger } from '@/core/logging/rendererLogger';
import {
  $contextMenu,
  closeContextMenu,
  openDomContextMenu,
  type OpenContextMenu,
} from '@/core/context-menu/store';
import { isWebUrl, resolveDomTarget } from '@/core/context-menu/target';

/** Marks a surface that owns PLAIN right-clicks itself. Owned targets inside
 *  it — links, images, editables, selections — still get the app menu. */
export const CONTEXT_MENU_SKIP_ATTR = 'data-context-menu-skip';

const SHORTCUT_MOD = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';

// Accelerators shown beside the edit verbs. Display only — Chromium's
// before-input-event handling already executes the chords; the menu just
// advertises them the way the native menu did.
const editShortcut = (key: string): string => `${SHORTCUT_MOD}+${key}`;

function MenuActionItem({
  disabled = false,
  label,
  onSelect,
  shortcut,
}: {
  disabled?: boolean;
  label: string;
  onSelect: () => void;
  shortcut?: string;
}) {
  return (
    <MenuItem disabled={disabled} onSelect={onSelect}>
      <span className="flex w-full items-center justify-between gap-6">
        <span>{label}</span>
        {shortcut ? <span className="text-zv-muted">{shortcut}</span> : null}
      </span>
    </MenuItem>
  );
}

async function writeClipboardText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    rendererLogger.debug('ContextMenu: clipboard write failed', error);
  }
}

function downloadImage(imageUrl: string): void {
  void fetch(imageUrl)
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = imageUrl.split('/').pop()?.split('?')[0] || 'image';
      anchor.click();
      URL.revokeObjectURL(url);
    })
    .catch((error: unknown) => {
      rendererLogger.debug('ContextMenu: save image failed', error);
    });
}

async function copyImageToClipboard(imageUrl: string): Promise<void> {
  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Canvas produced no image data');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } catch (error) {
    rendererLogger.debug('ContextMenu: copy image failed', error);
  }
}

type Translator = ReturnType<typeof useTranslator>;

function domSections(open: Extract<OpenContextMenu, { kind: 'dom' }>, t: Translator): React.ReactNode[][] {
  const { target } = open;
  const sections: React.ReactNode[][] = [];
  const linkUrl = target.linkUrl;

  // The edit verbs act on the sender's FOCUSED element. Focus cannot be
  // restored while the menu is open: the menu traps focus, so a focus() here
  // is immediately stolen back, the command then runs against `body`, and
  // select-all grabs the WHOLE transcript instead of the field. Close the
  // menu first, then focus and dispatch on the next frame.
  const withEditableFocus = (action: () => void): void => {
    const editable = target.editable;
    closeContextMenu();
    requestAnimationFrame(() => {
      editable?.focus();
      action();
    });
  };

  const formField =
    target.editable instanceof HTMLInputElement || target.editable instanceof HTMLTextAreaElement
      ? target.editable
      : null;
  const fieldText = formField ? formField.value : (target.editable?.textContent ?? '');
  const hasFieldText = fieldText.length > 0;
  const canCutCopy = formField
    ? (formField.selectionStart ?? 0) !== (formField.selectionEnd ?? 0)
    : target.selectionText.length > 0;

  const selectedText = (): string => {
    if (formField) {
      const start = formField.selectionStart ?? 0;
      const end = formField.selectionEnd ?? 0;
      return formField.value.slice(start, end);
    }
    return target.selectionText;
  };

  const deleteSelection = (): void => {
    const editable = target.editable;
    if (!editable) return;
    if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
      const start = editable.selectionStart ?? 0;
      const end = editable.selectionEnd ?? 0;
      editable.setRangeText('', start, end, 'end');
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    document.execCommand('delete');
  };

  const insertText = (text: string): void => {
    const editable = target.editable;
    if (!editable) return;
    if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
      const start = editable.selectionStart ?? 0;
      const end = editable.selectionEnd ?? 0;
      editable.setRangeText(text, start, end, 'end');
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    document.execCommand('insertText', false, text);
  };

  if (linkUrl) {
    sections.push([
      <MenuActionItem
        key="link-open-external"
        label={t('contextMenu.link.openExternal')}
        onSelect={() => {
          void desktopBridge.openExternalUrl(linkUrl).catch((error: unknown) => {
            rendererLogger.debug('ContextMenu: open external failed', error);
          });
        }}
      />,
      <MenuActionItem
        key="link-copy"
        label={t('contextMenu.link.copyUrl')}
        onSelect={() => void writeClipboardText(linkUrl)}
      />,
    ]);
  }

  if (target.onImage) {
    sections.push(
      [
        isWebUrl(target.imageUrl) ? (
          <MenuActionItem
            key="image-open-external"
            label={t('contextMenu.link.openExternal')}
            onSelect={() => {
              void desktopBridge.openExternalUrl(target.imageUrl).catch((error: unknown) => {
                rendererLogger.debug('ContextMenu: open image externally failed', error);
              });
            }}
          />
        ) : null,
        <MenuActionItem
          key="image-copy"
          label={t('contextMenu.image.copyImage')}
          onSelect={() => void copyImageToClipboard(target.imageUrl)}
        />,
        target.imageUrl ? (
          <MenuActionItem
            key="image-copy-address"
            label={t('contextMenu.image.copyImageAddress')}
            onSelect={() => void writeClipboardText(target.imageUrl)}
          />
        ) : null,
        target.imageUrl ? (
          <MenuActionItem
            key="image-save"
            label={t('contextMenu.image.saveImageAs')}
            onSelect={() => downloadImage(target.imageUrl)}
          />
        ) : null,
      ].filter(Boolean),
    );
  }

  if (target.editable) {
    if (open.spellcheck) {
      const spellcheck = open.spellcheck;
      sections.push([
        ...spellcheck.suggestions.slice(0, 5).map((suggestion) => (
          <MenuActionItem
            key={`spell-${suggestion}`}
            label={suggestion}
            onSelect={() =>
              withEditableFocus(() => {
                // Spellcheck replacement needs the main-process bridge the
                // new desktop does not expose yet; close-and-refocus keeps
                // the gesture honest without pretending to replace.
                rendererLogger.debug('ContextMenu: spellcheck replacement unavailable', suggestion);
              })
            }
          />
        )),
        <MenuActionItem
          key="spell-add"
          label={t('contextMenu.edit.addToDictionary')}
          onSelect={() =>
            rendererLogger.debug('ContextMenu: add-to-dictionary unavailable', spellcheck.misspelledWord)
          }
        />,
      ]);
    }

    sections.push([
      <MenuActionItem
        key="edit-cut"
        label={t('contextMenu.edit.cut')}
        disabled={!canCutCopy}
        shortcut={editShortcut('X')}
        onSelect={() =>
          withEditableFocus(() => {
            void writeClipboardText(selectedText());
            deleteSelection();
          })
        }
      />,
      <MenuActionItem
        key="edit-copy"
        label={t('action.copy')}
        disabled={!canCutCopy}
        shortcut={editShortcut('C')}
        onSelect={() =>
          withEditableFocus(() => {
            void writeClipboardText(selectedText());
          })
        }
      />,
      <MenuActionItem
        key="edit-paste"
        label={t('contextMenu.edit.paste')}
        shortcut={editShortcut('V')}
        onSelect={() =>
          withEditableFocus(() => {
            void navigator.clipboard
              .readText()
              .then((text) => {
                if (text) insertText(text);
              })
              .catch((error: unknown) => {
                rendererLogger.debug('ContextMenu: paste failed', error);
              });
          })
        }
      />,
    ]);
    sections.push([
      <MenuActionItem
        key="edit-select-all"
        label={t('codex.sources.selectAll')}
        disabled={!hasFieldText}
        shortcut={editShortcut('A')}
        onSelect={() =>
          withEditableFocus(() => {
            const editable = target.editable;
            if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
              editable.select();
              return;
            }
            if (editable) {
              const range = document.createRange();
              range.selectNodeContents(editable);
              const selection = window.getSelection();
              selection?.removeAllRanges();
              selection?.addRange(range);
            }
          })
        }
      />,
    ]);
  } else if (target.selectionText) {
    sections.push([
      <MenuActionItem
        key="selection-copy"
        label={t('action.copy')}
        onSelect={() => void writeClipboardText(target.selectionText)}
      />,
    ]);
  }

  return sections;
}

/** The guest (in-app browser) menu: link/image/selection/editable sections
 *  from the Chromium params, closed by Inspect element. */
function guestSections(open: Extract<OpenContextMenu, { kind: 'guest' }>, t: Translator): React.ReactNode[][] {
  const { guest, params } = open;
  const sections: React.ReactNode[][] = [];

  const guestEdit = (command: 'copy' | 'cut' | 'paste' | 'selectAll'): void => {
    closeContextMenu();
    requestAnimationFrame(() => guest.editCommand(command));
  };

  if (params.linkURL) {
    sections.push([
      <MenuActionItem
        key="guest-link-open-external"
        label={t('contextMenu.link.openExternal')}
        onSelect={() => {
          void desktopBridge.openExternalUrl(params.linkURL).catch((error: unknown) => {
            rendererLogger.debug('ContextMenu: guest open external failed', error);
          });
        }}
      />,
      <MenuActionItem
        key="guest-link-copy"
        label={t('contextMenu.link.copyUrl')}
        onSelect={() => void writeClipboardText(params.linkURL)}
      />,
    ]);
  }

  if (params.hasImageContents || params.srcURL) {
    sections.push(
      [
        isWebUrl(params.srcURL) ? (
          <MenuActionItem
            key="guest-image-open-external"
            label={t('contextMenu.link.openExternal')}
            onSelect={() => {
              void desktopBridge.openExternalUrl(params.srcURL).catch((error: unknown) => {
                rendererLogger.debug('ContextMenu: guest open image externally failed', error);
              });
            }}
          />
        ) : null,
        params.hasImageContents ? (
          <MenuActionItem key="guest-image-copy" label={t('contextMenu.image.copyImage')} onSelect={guest.copyImage} />
        ) : null,
        params.srcURL ? (
          <MenuActionItem
            key="guest-image-copy-address"
            label={t('contextMenu.image.copyImageAddress')}
            onSelect={() => void writeClipboardText(params.srcURL)}
          />
        ) : null,
        params.srcURL ? (
          <MenuActionItem
            key="guest-image-save"
            label={t('contextMenu.image.saveImageAs')}
            onSelect={() => downloadImage(params.srcURL)}
          />
        ) : null,
      ].filter(Boolean),
    );
  }

  if (params.isEditable) {
    if (params.misspelledWord && params.dictionarySuggestions.length > 0) {
      sections.push([
        ...params.dictionarySuggestions.slice(0, 5).map((suggestion) => (
          <MenuActionItem
            key={`guest-spell-${suggestion}`}
            label={suggestion}
            onSelect={() => guest.replaceMisspelling(suggestion)}
          />
        )),
        <MenuActionItem
          key="guest-spell-add"
          label={t('contextMenu.edit.addToDictionary')}
          onSelect={() => guest.addToDictionary(params.misspelledWord)}
        />,
      ]);
    }

    sections.push([
      <MenuActionItem
        key="guest-edit-cut"
        label={t('contextMenu.edit.cut')}
        disabled={!params.editFlags.canCut}
        shortcut={editShortcut('X')}
        onSelect={() => guestEdit('cut')}
      />,
      <MenuActionItem
        key="guest-edit-copy"
        label={t('action.copy')}
        disabled={!params.editFlags.canCopy}
        shortcut={editShortcut('C')}
        onSelect={() => guestEdit('copy')}
      />,
      <MenuActionItem
        key="guest-edit-paste"
        label={t('contextMenu.edit.paste')}
        disabled={!params.editFlags.canPaste}
        shortcut={editShortcut('V')}
        onSelect={() => guestEdit('paste')}
      />,
    ]);
    sections.push([
      <MenuActionItem
        key="guest-edit-select-all"
        label={t('codex.sources.selectAll')}
        disabled={!params.editFlags.canSelectAll}
        shortcut={editShortcut('A')}
        onSelect={() => guestEdit('selectAll')}
      />,
    ]);
  } else if (params.selectionText.trim()) {
    sections.push([
      <MenuActionItem key="guest-selection-copy" label={t('action.copy')} onSelect={() => guestEdit('copy')} />,
    ]);
  }

  if (!params.isEditable) {
    sections.push([
      <MenuActionItem
        key="guest-select-all"
        label={t('codex.sources.selectAll')}
        disabled={!params.editFlags.canSelectAll}
        shortcut={editShortcut('A')}
        onSelect={() => guestEdit('selectAll')}
      />,
    ]);
  }

  sections.push([
    <MenuActionItem key="guest-inspect" label={t('contextMenu.page.inspectElement')} onSelect={guest.inspectElement} />,
  ]);

  return sections;
}

/** Bare right-click on app chrome: the window verbs (the old shell fallback). */
function shellSections(t: Translator): React.ReactNode[][] {
  return [
    [
      <MenuActionItem
        key="shell-new-chat"
        label={t('sidebar.newChat')}
        onSelect={() => openSurface('conversations')}
      />,
      <MenuActionItem
        key="shell-palette"
        label={t('contextMenu.shell.palette')}
        onSelect={() => commandPaletteOpenStore.set(true)}
      />,
      <MenuActionItem key="shell-settings" label={t('island.view.settings')} onSelect={() => openSettings()} />,
    ],
    [
      <MenuActionItem
        key="shell-update"
        label={t('cockpit.updates.check')}
        onSelect={() => {
          void checkForUpdates()
            .then((result) => rendererLogger.debug('ContextMenu: update check', result.status))
            .catch((error: unknown) => {
              rendererLogger.debug('ContextMenu: update check failed', error);
            });
        }}
      />,
    ],
  ];
}

/**
 * THE app context menu: one window listener, one store, one menu.
 *
 * Every right-click resolves here unless a surface already claimed the
 * gesture (a ui ContextMenu surface preventDefaults first at bubble phase,
 * which this listener observes and respects). Everything else gets a menu
 * assembled from what the click landed on — link, image, editable,
 * selection — with the shell verbs as the empty-target fallback.
 *
 * Adaptations from the legacy implementation: no terminal kind (the new
 * TerminalPane exposes no menu handle yet), spellcheck facts have no
 * main-process forward in the new desktop (suggestion items render only
 * when a producer augments them), and edit verbs run renderer-side instead
 * of through main-process dispatch.
 */
export function AppContextMenu() {
  const t = useTranslator();
  const open = useStore($contextMenu);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      // Surfaces with their own ui ContextMenu already claimed this gesture
      // at bubble phase (they preventDefault); respect them.
      if (event.defaultPrevented) {
        return;
      }
      const element = event.target instanceof Element ? event.target : null;
      const target = resolveDomTarget(element);
      const owned = Boolean(target.linkUrl || target.onImage || target.editable || target.selectionText);

      // Opt-out surfaces keep bare right-clicks only; owned content inside
      // them still gets the app menu.
      if (!owned && element?.closest(`[${CONTEXT_MENU_SKIP_ATTR}]`)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      openDomContextMenu(event.clientX, event.clientY, target);
    };

    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, []);

  if (!open) {
    return null;
  }

  const sections =
    open.kind === 'guest'
      ? guestSections(open, t)
      : ((list: React.ReactNode[][]) => (list.length ? list : shellSections(t)))(domSections(open, t));

  return (
    <div style={{ position: 'fixed', left: open.x, top: open.y, width: 0, height: 0, zIndex: 60 }}>
      <Menu
        open
        onOpenChange={(menuOpen) => {
          if (!menuOpen) {
            closeContextMenu();
          }
        }}
        trigger={(triggerProps) => (
          <button
            {...triggerProps}
            aria-hidden
            tabIndex={-1}
            style={{ width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}
          />
        )}
      >
        {sections.map((section, index) => (
          // Sections are positional by construction, so the index IS the key.
          <div className="contents" key={index}>
            {index > 0 ? <MenuSeparator /> : null}
            {section}
          </div>
        ))}
      </Menu>
    </div>
  );
}
