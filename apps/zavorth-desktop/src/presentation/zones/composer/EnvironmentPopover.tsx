import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconSearch,
  IconDeviceDesktop,
  IconFolder,
  IconCheck,
  IconFolderPlus,
} from '@tabler/icons-react';
import {
  projectsStore,
  activeWorkspaceStore,
  updateActiveWorkspace,
  promptOpenProjectFolder,
} from '../../../core/session/SessionBus';

export interface EnvironmentPopoverProps {
  readonly currentEnv: string;
  readonly onSelectEnv: (env: string) => void;
  readonly onClose: () => void;
}

export const EnvironmentPopover: React.FC<EnvironmentPopoverProps> = ({
  currentEnv,
  onSelectEnv,
  onClose,
}) => {
  const t = useTranslator();
  const [search, setSearch] = useState('');
  const projects = useStore(projectsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.path && p.path.toLowerCase().includes(q)),
    );
  }, [projects, search]);

  return (
    <div
      role="dialog"
      aria-label={t('common.environment')}
      className="absolute bottom-full left-0 mb-2 w-[320px] bg-zv-canvas border border-zv-line rounded-2xl shadow-zv-xl p-2 z-50 flex flex-col gap-1 text-[12.5px] text-zv-primary select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line focus-within:border-zv-line-accent flex items-center gap-2 mb-1">
        <IconSearch size={13} className="text-zv-muted shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('composer.environment.search')}
          className="bg-transparent border-0 outline-none text-[12px] text-zv-primary placeholder-zv-muted w-full"
          autoFocus
        />
      </div>

      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
        {t('common.environment')}
      </div>

      <button
        type="button"
        onClick={() => {
          onSelectEnv('This computer');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconDeviceDesktop size={14} className="text-zv-secondary shrink-0" />
          <span>{t('common.thisComputer')}</span>
        </div>
        {currentEnv === 'This computer' && (
          <IconCheck size={14} className="text-zv-primary shrink-0" />
        )}
      </button>

      {projects.length > 0 && (
        <>
          <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider border-t border-zv-line mt-1">
            {t('composer.activeProject')}
          </div>

          <div className="flex flex-col gap-0.5 max-h-[160px] overflow-y-auto custom-scrollbar">
            {filteredProjects.map((project) => {
              const isActive = activeWorkspace?.id === project.id || currentEnv === project.name;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => {
                    void updateActiveWorkspace(project);
                    onSelectEnv(project.name);
                    onClose();
                  }}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-zv-raised text-zv-primary font-medium'
                      : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconFolder size={14} className={isActive ? 'text-zv-primary' : 'text-zv-muted'} />
                    <div className="flex flex-col min-w-0">
                      <span className="truncate text-[12px]">{project.name}</span>
                      {project.path && (
                        <span className="truncate text-[10px] text-zv-muted font-mono">
                          {project.path}
                        </span>
                      )}
                    </div>
                  </div>
                  {isActive && <IconCheck size={13} className="text-zv-primary shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="pt-1 border-t border-zv-line mt-1">
        <button
          type="button"
          onClick={async () => {
            onClose();
            await promptOpenProjectFolder(t('sidebar.openProjectFolder'));
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors text-left cursor-pointer"
        >
          <IconFolderPlus size={14} className="text-zv-muted" />
          <span>{t('composer.openAnotherFolder')}</span>
        </button>
      </div>
    </div>
  );
};
