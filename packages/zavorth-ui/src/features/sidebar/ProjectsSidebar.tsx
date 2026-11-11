import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconFolder,
  IconFolderPlus,
  IconGitBranch,
  IconTerminal2,
  IconExternalLink,
  IconPlus,
  IconChevronDown,
  IconChevronRight,
  IconGitFork,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '../../i18n';
import type { ProjectSummary } from './types';

export interface ProjectsSidebarProps {
  readonly projects: readonly ProjectSummary[];
  readonly activeProjectId?: string | undefined;
  readonly onSelectProject?: ((id: string) => void) | undefined;
  readonly onOpenFolderDialog: () => void;
  readonly onOpenTerminal?: ((path: string) => void) | undefined;
  readonly onOpenExplorer?: ((path: string) => void) | undefined;
  readonly onNewSessionInProject?: ((projectId: string) => void) | undefined;
  readonly onAddWorktree?: ((projectId: string) => void) | undefined;
}

export const ProjectsSidebar: React.FC<ProjectsSidebarProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onOpenFolderDialog,
  onOpenTerminal,
  onOpenExplorer,
  onNewSessionInProject,
  onAddWorktree,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [openWorktreeSection, setOpenWorktreeSection] = useState<Record<string, boolean>>({
    'dev-workspace': true,
  });

  const toggleWorktrees = (id: string) => {
    setOpenWorktreeSection((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q) ||
        (p.branch && p.branch.toLowerCase().includes(q))
    );
  }, [projects, searchQuery]);

  return (
    <div className="flex flex-col h-full select-none" data-testid="projects-sidebar">
      {/* Header controls: Search & Open Folder button */}
      <div className="px-2 pt-2 pb-1.5 flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 flex items-center">
            <IconSearch size={13} className="absolute left-2 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('sidebar.searchProjects')}
              className="w-full h-7 pl-7 pr-6 rounded-md bg-zv-raised border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-violet outline-none transition-colors"
              data-testid="projects-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 p-0.5 text-zv-muted hover:text-zv-primary"
              >
                <IconX size={12} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenFolderDialog}
            className="h-7 px-2 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] font-medium flex items-center gap-1 shrink-0 cursor-pointer"
            title={t('sidebar.openOrAddProject')}
            data-testid="open-project-folder-button"
          >
            <IconFolderPlus size={13} />
            <span>{t('action.open')}</span>
          </button>
        </div>
      </div>

      {/* Projects and Worktrees List */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-2.5 scrollbar-none">
        {filteredProjects.map((project) => {
          const isActive = project.id === activeProjectId;
          const isWorktreesOpen = openWorktreeSection[project.id] ?? false;
          const hasWorktrees = project.worktrees && project.worktrees.length > 0;

          return (
            <div
              key={project.id}
              onClick={() => onSelectProject?.(project.id)}
              className={`p-2.5 rounded-lg border transition-all flex flex-col gap-2 text-left cursor-pointer ${
                isActive
                  ? 'bg-zv-overlay border-zv-line-violet shadow-zv-sm'
                  : 'bg-zv-raised/70 border-zv-line hover:border-zv-line-violet hover:bg-zv-hover'
              }`}
              data-testid={`project-card-${project.id}`}
            >
              {/* Project Header Row */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-md bg-zv-canvas border border-zv-line flex items-center justify-center shrink-0">
                    <IconFolder size={15} className="text-zv-violet" />
                  </div>
                  <div className="min-w-0 flex flex-col">
                    <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                      {project.name}
                    </span>
                    <span className="text-[10px] font-mono text-zv-muted truncate" title={project.path}>
                      {project.path}
                    </span>
                  </div>
                </div>

                {/* Git branch & status badge */}
                {project.branch && (
                  <div className="flex items-center gap-1 shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-canvas text-zv-secondary border border-zv-line">
                    <IconGitBranch size={11} className="text-zv-accent" />
                    <span className="truncate max-w-[90px]">{project.branch}</span>
                  </div>
                )}
              </div>

              {/* Status & Worktrees count */}
              <div className="flex items-center justify-between text-[11px] text-zv-muted">
                <div className="flex items-center gap-1.5">
                  {project.dirtyCount !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                        project.dirtyCount > 0
                          ? 'bg-zv-warning-soft text-zv-warning border border-zv-line-warning'
                          : 'bg-zv-success-soft text-zv-success border border-zv-line-success'
                      }`}
                    >
                      {project.dirtyCount > 0 ? `${project.dirtyCount} modified` : 'clean'}
                    </span>
                  )}
                  {project.sessionsCount !== undefined && (
                    <span className="text-[10.5px] text-zv-disabled font-mono">
                      {project.sessionsCount} chats
                    </span>
                  )}
                </div>

                {hasWorktrees && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWorktrees(project.id);
                    }}
                    className="flex items-center gap-1 text-[10.5px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                  >
                    <span>{project.worktrees?.length} worktrees</span>
                    {isWorktreesOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                  </button>
                )}
              </div>

              {/* Worktrees Collapsible List */}
              {hasWorktrees && isWorktreesOpen && (
                <div className="flex flex-col gap-1 pt-1 border-t border-zv-line/60 ml-2 pl-2 border-l border-zv-line">
                  {project.worktrees?.map((wt) => (
                    <div
                      key={wt.id}
                      className="flex items-center justify-between py-0.5 text-[11px] text-zv-secondary"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <IconGitFork size={11} className="text-zv-muted shrink-0" />
                        <span className="truncate font-mono">{wt.branch}</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`text-[9.5px] px-1 rounded ${
                            wt.isPrimary
                              ? 'bg-zv-canvas text-zv-secondary border border-zv-line'
                              : 'bg-zv-violet-soft text-zv-violet border border-zv-line-violet'
                          }`}
                        >
                          {wt.isPrimary ? 'Primary' : 'Agent'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="flex items-center justify-between pt-1 border-t border-zv-line/60">
                <div className="flex items-center gap-1">
                  {onNewSessionInProject && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNewSessionInProject(project.id);
                      }}
                      className="h-6 px-2 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line text-zv-primary text-[11px] font-medium flex items-center gap-1 transition-colors"
                      title={t('sidebar.newChatInProject')}
                    >
                      <IconPlus size={11} />
                      <span>{t('common.chat')}</span>
                    </button>
                  )}

                  {onOpenTerminal && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTerminal(project.path);
                      }}
                      className="h-6 px-2 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11px] flex items-center gap-1 transition-colors"
                      title={t('sidebar.openTerminalInProject')}
                    >
                      <IconTerminal2 size={11} />
                      <span>{t('common.terminal')}</span>
                    </button>
                  )}

                  {onOpenExplorer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenExplorer(project.path);
                      }}
                      className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                      title={t('sidebar.openInExplorer')}
                    >
                      <IconExternalLink size={13} />
                    </button>
                  )}
                </div>

                {onAddWorktree && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddWorktree(project.id);
                    }}
                    className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                    title={t('sidebar.createWorktree')}
                  >
                    <IconGitFork size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredProjects.length === 0 && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-zv-muted gap-2">
            <span className="text-[12px]">{t('sidebar.noProjects')}</span>
            <button
              type="button"
              onClick={onOpenFolderDialog}
              className="mt-1 h-6 px-2.5 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] flex items-center gap-1 cursor-pointer"
            >
              <IconFolderPlus size={12} />
              <span>{t('sidebar.openFolder')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
