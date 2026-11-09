import { atom } from 'nanostores';
import type { WorkspaceSession, WorkspaceMessage, SubagentSession } from './types.js';

export const sessionsStore = atom<readonly WorkspaceSession[]>([
  {
    id: 'eng-400',
    title: 'ENG-400 Credits',
    isPinned: true,
    createdAt: Date.now() - 3600000,
    updatedAt: Date.now(),
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content: 'Quais são os modelos de imagem que eu tenho disponível no higgsfield?',
        timestamp: Date.now() - 3600000,
      },
      {
        id: 'msg-2',
        role: 'assistant',
        content: 'Loaded tools, used Higgsfield >\n\nSua conta no Higgsfield tem estes modelos de imagem, agrupados por uso:',
        timestamp: Date.now() - 3500000,
        thoughts: 'Evaluating Higgsfield MCP registry tools, resolving local connector permissions, and formatting models catalog by workload categories...',
      },
    ],
    subagents: [
      {
        id: 'sub-1',
        parentSessionId: 'eng-400',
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
    id: 'modelos-imagem',
    title: 'Modelos de imagem disponíveis',
    isPinned: false,
    createdAt: Date.now() - 7200000,
    updatedAt: Date.now() - 1800000,
    messages: [],
    subagents: [],
    activeTasks: [],
  },
]);

export const activeSessionIdStore = atom<string>('eng-400');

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
