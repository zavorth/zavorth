import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconFolder,
  IconGitBranch,
  IconSearch,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $repoBranchesByCwd,
  loadRepoBranches,
  switchRepoBranch,
} from '@/core/workspace/codingStatusStore';
import {
  filterRepoBranches,
  repoBranchRole,
} from '@/core/composer/branchSwitcher';

export interface BranchSwitcherPopoverProps {
  readonly cwd: string;
  readonly onClose: () => void;
}

/**
 * Repo branch picker for the composer. Opening it lists the local branches of
 * the session's working directory; choosing one runs the same hardened
 * `git switch` op the IDE uses and leaves the draft untouched, because the
 * composer state never leaves this window.
 */
export const BranchSwitcherPopover: React.FC<BranchSwitcherPopoverProps> = ({ cwd, onClose }) => {
  const t = useTranslator();
  const snapshots = useStore($repoBranchesByCwd);
  const snapshot = snapshots[cwd.trim()];
  const [query, setQuery] = useState('');
  const [switchingBranch, setSwitchingBranch] = useState<string | null>(null);
  const [switchFailed, setSwitchFailed] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(() => {
    setSwitchFailed(false);
    void loadRepoBranches(cwd);
  }, [cwd]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const currentBranch = snapshot?.currentBranch ?? null;
  const visibleBranches = filterRepoBranches(snapshot?.branches ?? [], query, currentBranch);
  const isLoading = snapshot === undefined;
  const loadFailed = snapshot !== undefined && !snapshot.ok;

  const handleSwitch = async (branch: string): Promise<void> => {
    if (switchingBranch || branch === currentBranch) return;
    setSwitchFailed(false);
    setSwitchingBranch(branch);
    const switched = await switchRepoBranch(cwd, branch);
    if (!aliveRef.current) return;
    setSwitchingBranch(null);
    if (switched) {
      onClose();
      return;
    }
    setSwitchFailed(true);
  };

  return (
    <div
      data-testid="composer-branch-switcher"
      role="dialog"
      aria-label={t('chat.action.branch')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
      className="absolute bottom-full left-0 mb-2 w-[264px] bg-zv-overlay border border-zv-line rounded-xl shadow-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100"
    >
      <div className="flex items-center gap-2 px-1.5 pt-1 pb-0.5 min-w-0">
        <IconGitBranch size={13} className="text-zv-muted shrink-0" />
        <span className="text-[11px] font-medium text-zv-secondary shrink-0">
          {t('chat.action.branch')}
        </span>
        {currentBranch && (
          <span className="font-mono text-[11px] text-zv-primary truncate">{currentBranch}</span>
        )}
      </div>

      <label className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-zv-sunken border border-zv-line focus-within:border-zv-primary/60">
        <IconSearch size={12} className="text-zv-muted shrink-0" />
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('sidebar.searchProjects')}
          aria-label={t('sidebar.searchProjects')}
          spellCheck={false}
          autoComplete="off"
          data-testid="composer-branch-search"
          className="bg-transparent outline-none border-0 text-[12px] text-zv-primary placeholder:text-zv-muted w-full"
        />
      </label>

      <div className="max-h-[260px] overflow-y-auto flex flex-col gap-0.5">
        {isLoading && (
          <p className="px-2 py-1.5 text-[11px] text-zv-muted">{t('common.loading')}</p>
        )}

        {(switchFailed || loadFailed) && (
          <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-zv-danger/10 text-[11px] text-zv-danger">
            <span role="alert">{t('common.error')}</span>
            <button
              type="button"
              onClick={refresh}
              className="shrink-0 font-medium hover:underline cursor-pointer"
            >
              {t('action.retry')}
            </button>
          </div>
        )}

        {!isLoading &&
          visibleBranches.map((branch) => {
            const role = repoBranchRole(branch, currentBranch);
            const isSwitching = switchingBranch === branch.name;
            const disabled = role !== 'switchable' || Boolean(switchingBranch);
            return (
              <button
                key={branch.name}
                type="button"
                data-testid={`composer-branch-option-${branch.name}`}
                disabled={disabled}
                aria-current={role === 'current' ? 'true' : undefined}
                onClick={() => void handleSwitch(branch.name)}
                title={
                  role === 'worktree' && branch.worktreePath
                    ? t('worktree.activeCwd', { path: branch.worktreePath })
                    : t('cockpit.branches.switch')
                }
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  role === 'current'
                    ? 'bg-zv-raised text-zv-primary font-medium'
                    : disabled
                      ? 'text-zv-muted opacity-60 cursor-default'
                      : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary cursor-pointer'
                }`}
              >
                <span className="font-mono text-[11.5px] truncate">{branch.name}</span>
                {role === 'current' && (
                  <span className="flex items-center gap-1 text-[10px] text-zv-success shrink-0">
                    <IconCheck size={11} />
                    {t('cockpit.branches.active')}
                  </span>
                )}
                {role === 'worktree' && (
                  <IconFolder size={11} className="text-zv-muted shrink-0" />
                )}
                {isSwitching && (
                  <span className="text-[10px] text-zv-muted shrink-0">{t('common.loading')}</span>
                )}
              </button>
            );
          })}
      </div>

      <div className="border-t border-zv-line mt-0.5 pt-1 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-lg text-[11.5px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          {t('action.cancel')}
        </button>
      </div>
    </div>
  );
};
