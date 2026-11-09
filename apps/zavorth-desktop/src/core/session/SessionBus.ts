import { atom } from 'nanostores';
import type { WorkspaceSession, WorkspaceMessage, SubagentSession } from './types.js';

export const sessionsStore = atom<readonly WorkspaceSession[]>([
  {
    id: 'session-main',
    title: 'Workspace Architecture & UI Cleanroom',
    isPinned: true,
    createdAt: Date.now() - 3600000,
    updatedAt: Date.now(),
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content: 'Create the sovereign clean-room desktop for Zavorth with Claude Desktop layout and DevPreview.',
        timestamp: Date.now() - 3600000,
      },
      {
        id: 'msg-2',
        role: 'assistant',
        content: 'I have preserved the legacy codebase in apps/zavorth-desktop-legacy and scaffolded the clean-room architecture with the authentic Claude Charcoal/Stone aesthetic.',
        timestamp: Date.now() - 3500000,
        thoughts: 'Verifying cleanroom boundaries and eliminating ghost debt.',
      },
    ],
    subagents: [
      {
        id: 'sub-1',
        parentSessionId: 'session-main',
        name: 'Worktree Code Generator',
        role: 'Cleanroom Refactorer',
        branchName: 'feat/cleanroom-core',
        worktreePath: 'worktrees/wt-core',
        status: 'running',
        unreadCount: 0,
      },
    ],
    activeTasks: [
      {
        id: 'task-1',
        title: 'DevPreview Localhost Probe',
        type: 'watch',
        startedAt: Date.now() - 1200000,
        status: 'running',
      },
    ],
  },
  {
    id: 'session-research',
    title: 'MNEMOS Codex Notebook Synthesis',
    isPinned: false,
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 1800000,
    messages: [],
    subagents: [],
    activeTasks: [],
  },
]);

export const activeSessionIdStore = atom<string>('session-main');

export function getActiveSession(): WorkspaceSession | undefined {
  const activeId = activeSessionIdStore.get();
  return sessionsStore.get().find((s) => s.id === activeId);
}

export function setActiveSession(id: string): void {
  activeSessionIdStore.set(id);
}

export function addMessageToActiveSession(message: WorkspaceMessage): void {
  const activeId = activeSessionIdStore.get();
  const current = sessionsStore.get();
  sessionsStore.set(
    current.map((session) => {
      if (session.id !== activeId) return session;
      return {
        ...session,
        updatedAt: Date.now(),
        messages: [...session.messages, message],
      };
    })
  );
}

export function createNewSession(title = 'New Session'): string {
  const id = `session-${Date.now()}`;
  const newSession: WorkspaceSession = {
    id,
    title,
    isPinned: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    subagents: [],
    activeTasks: [],
  };
  sessionsStore.set([newSession, ...sessionsStore.get()]);
  activeSessionIdStore.set(id);
  return id;
}
