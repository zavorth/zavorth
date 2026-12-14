/**
 * Persisted window material (translucency) state.
 *
 * The renderer changes material at runtime (`WINDOW_SET_MATERIAL`), but a
 * window can only be BORN with its material on Windows — a runtime swap
 * after creation is unreliable. So the choice is persisted under userData
 * and the next window is created with it. Scope is the window/global
 * preference, matching the existing runtime handler.
 */

import fs from 'node:fs';
import path from 'node:path';

import type { WindowMaterial } from '../src/core/contracts/IpcContracts.js';

export const WINDOW_MATERIAL_FILENAME = 'window-material.json';

const VALID_MATERIALS = new Set<string>(['none', 'mica', 'acrylic']);

export function isValidWindowMaterial(value: unknown): value is WindowMaterial {
  return typeof value === 'string' && VALID_MATERIALS.has(value);
}

export function windowMaterialPath(userDataDir: string): string {
  return path.join(userDataDir, WINDOW_MATERIAL_FILENAME);
}

/** The persisted material, defaulting to `none` when unset or unreadable. */
export function readPersistedWindowMaterial(
  userDataDir: string,
  deps: { readonly readFileSync?: (file: string, encoding: 'utf8') => string } = {},
): WindowMaterial {
  try {
    const raw = JSON.parse(
      (deps.readFileSync ?? fs.readFileSync)(windowMaterialPath(userDataDir), 'utf8'),
    ) as { material?: unknown };
    return isValidWindowMaterial(raw?.material) ? raw.material : 'none';
  } catch {
    return 'none';
  }
}

/** Persist the material choice; best-effort (a failed write only loses the
 *  born-with-material benefit next launch, never breaks this window). */
export function persistWindowMaterial(
  userDataDir: string,
  material: WindowMaterial,
  deps: {
    readonly mkdirSync?: (dir: string, options: { recursive: boolean }) => void;
    readonly writeFileSync?: (file: string, data: string, encoding: 'utf8') => void;
  } = {},
): void {
  if (!isValidWindowMaterial(material)) {
    return;
  }

  try {
    (deps.mkdirSync ?? fs.mkdirSync)(userDataDir, { recursive: true });
    (deps.writeFileSync ?? fs.writeFileSync)(
      windowMaterialPath(userDataDir),
      `${JSON.stringify({ material })}\n`,
      'utf8',
    );
  } catch {
    void 0;
  }
}

/**
 * BrowserWindow creation options for a material: Windows-only
 * `backgroundMaterial`, omitted for `none` (the default opaque window).
 * macOS vibrancy is deliberately not mapped here yet.
 */
export function browserWindowMaterialOptions(
  material: WindowMaterial,
  platform: NodeJS.Platform = process.platform,
): { readonly backgroundMaterial?: 'mica' | 'acrylic' } {
  if (platform !== 'win32' || material === 'none') {
    return {};
  }

  return { backgroundMaterial: material };
}
