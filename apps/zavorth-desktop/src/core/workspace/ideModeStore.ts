import { persistentAtom } from '@/lib/persisted';

export type WorkspaceSurfaceMode = 'chat' | 'ide';

/**
 * Controls the 1-click switch between Zavorth Chat Mode and coupled IDE Mode.
 * Both modes share the exact same Gateway, agents, sessions, Vault, and MCP runtime.
 */
export const $workspaceSurfaceMode = persistentAtom<WorkspaceSurfaceMode>(
  'zavorth:workspace:surface-mode',
  'chat',
  {
    decode: (raw) => (raw === 'ide' ? 'ide' : 'chat'),
    encode: (val) => val,
  },
);

export function setWorkspaceSurfaceMode(mode: WorkspaceSurfaceMode): void {
  $workspaceSurfaceMode.set(mode);
}

export function toggleWorkspaceSurfaceMode(): void {
  $workspaceSurfaceMode.set($workspaceSurfaceMode.get() === 'ide' ? 'chat' : 'ide');
}
