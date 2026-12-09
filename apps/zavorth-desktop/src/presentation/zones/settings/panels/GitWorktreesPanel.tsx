import React, { useCallback, useEffect, useState } from 'react';
import { IconGitBranch, IconPlus, IconRefresh, IconTrash } from '@tabler/icons-react';
import { Badge, useTranslator } from '@zavorth/ui';

export interface WorktreeSummary {
  readonly path: string;
  readonly branch: string;
  readonly head?: string;
  readonly isMain?: boolean;
}

interface GitWorktreeBridgeLike {
  list?: (repoPath?: string) => Promise<{ ok?: boolean; worktrees?: readonly WorktreeSummary[] }>;
  create?: (input: { branch: string }) => Promise<{ ok?: boolean; worktree?: WorktreeSummary; error?: string }>;
  remove?: (worktreePath: string) => Promise<{ ok?: boolean; error?: string }>;
}

function getWorktreeBridge(): GitWorktreeBridgeLike | null {
  if (typeof window === 'undefined') return null;
  const host = (window as unknown as { zavorth?: { gitWorktree?: GitWorktreeBridgeLike } }).zavorth;
  return host?.gitWorktree ?? null;
}

export const GitWorktreesPanel: React.FC = () => {
  const t = useTranslator();
  const [worktrees, setWorktrees] = useState<readonly WorktreeSummary[]>([]);
  const [branchDraft, setBranchDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [bridgeAvailable, setBridgeAvailable] = useState(true);

  const refresh = useCallback(async () => {
    const bridge = getWorktreeBridge();
    if (!bridge?.list) {
      setBridgeAvailable(false);
      setWorktrees([]);
      return;
    }
    setBridgeAvailable(true);
    setLoading(true);
    try {
      const res = await bridge.list();
      setWorktrees(Array.isArray(res?.worktrees) ? res.worktrees : []);
    } catch {
      setNotice('Could not list Git worktrees for the active repository.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleCreate = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const branch = branchDraft.trim();
    if (!branch) return;
    const bridge = getWorktreeBridge();
    if (!bridge?.create) {
      setNotice('Worktree creation requires the Desktop Electron host.');
      return;
    }
    setNotice(null);
    const res = await bridge.create({ branch });
    if (res?.ok) {
      setBranchDraft('');
      await refresh();
    } else {
      setNotice(res?.error || 'Failed to create worktree.');
    }
  };

  const handleRemove = async (wtPath: string): Promise<void> => {
    const bridge = getWorktreeBridge();
    if (!bridge?.remove) return;
    const res = await bridge.remove(wtPath);
    if (res?.ok) {
      await refresh();
    } else {
      setNotice(res?.error || 'Failed to remove worktree.');
    }
  };

  return (
    <div
      className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3"
      data-testid="git-worktrees-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconGitBranch size={15} className="text-zv-accent" />
          <div>
            <h4 className="text-[13px] font-medium text-zv-primary">Git Worktrees</h4>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Isolate parallel agent branches in dedicated filesystem worktrees.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-surface/80 px-2.5 py-1 text-[11px] font-medium text-zv-secondary hover:text-zv-primary cursor-pointer"
        >
          <IconRefresh size={12} className={loading ? 'animate-spin' : ''} />
          <span>{t('instructions.refresh')}</span>
        </button>
      </div>

      <form onSubmit={(e) => void handleCreate(e)} className="flex items-center gap-2">
        <input
          type="text"
          value={branchDraft}
          onChange={(e) => setBranchDraft(e.target.value)}
          placeholder="feat/isolated-agent-task"
          data-testid="git-worktree-branch-input"
          className="flex-1 rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-1.5 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent"
        />
        <button
          type="submit"
          disabled={!branchDraft.trim()}
          data-testid="git-worktree-create-btn"
          className="inline-flex items-center gap-1 rounded-full bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-45 cursor-pointer"
        >
          <IconPlus size={12} />
          <span>New Worktree</span>
        </button>
      </form>

      {notice && <p className="text-[11.5px] text-zv-warning m-0">{notice}</p>}

      {!bridgeAvailable ? (
        <div className="rounded-xl border border-dashed border-zv-line/60 bg-zv-sunken/30 px-4 py-4 text-[12px] text-zv-muted">
          Git Worktree host bridge is available when running inside Zavorth Desktop (Electron).
        </div>
      ) : worktrees.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zv-line/60 bg-zv-sunken/30 px-4 py-4 text-[12px] text-zv-muted">
          No secondary worktrees registered for this workspace yet.
        </div>
      ) : (
        <div className="space-y-1.5">
          {worktrees.map((wt) => (
            <div
              key={wt.path}
              className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/50 bg-zv-sunken/50 px-3 py-2 text-[12px]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-medium text-zv-primary">{wt.branch}</span>
                  {wt.isMain && <Badge tone="accent">main</Badge>}
                </div>
                <div className="font-mono text-[11px] text-zv-muted truncate">{wt.path}</div>
              </div>
              {!wt.isMain && (
                <button
                  type="button"
                  onClick={() => void handleRemove(wt.path)}
                  aria-label={`Remove worktree ${wt.branch}`}
                  className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-danger cursor-pointer"
                >
                  <IconTrash size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
