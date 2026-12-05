import React from 'react';
import { useStore } from '@nanostores/react';
import { AssistantAvatar, useTranslator } from '@zavorth/ui';
import { IconFolder, IconFolderPlus, IconCheck } from '@tabler/icons-react';
import { useAssistantAvatar } from '../../../core/personalization/useAssistantAvatar';
import {
  activeWorkspaceStore,
  projectsStore,
  updateActiveWorkspace,
  promptOpenProjectFolder,
} from '../../../core/session/SessionBus';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const t = useTranslator();
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const assistantAvatar = useAssistantAvatar();

  const trimmedName = activeWorkspace?.name?.trim() ?? '';
  const headline = trimmedName
    ? t('chat.empty.headline', { workspace: trimmedName })
    : t('chat.empty.headlineNeutral');

  const subtlePrompts = [
    t('chat.empty.suggestion.audit'),
    t('chat.empty.suggestion.architecture'),
    t('chat.empty.suggestion.tests'),
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 select-none min-h-full">
      <div className="flex flex-col items-center text-center gap-5 max-w-[420px] w-full">
        <div className="relative group cursor-pointer transition-transform hover:scale-105 duration-300">
          <div className="absolute -inset-4 rounded-full bg-zv-accent/10 blur-2xl opacity-20 pointer-events-none" />
          <AssistantAvatar
            value={assistantAvatar.value}
            name={assistantAvatar.name}
            size={40}
            resolveImage={assistantAvatar.resolveImage}
          />
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-[19px] font-medium text-zv-primary tracking-tight">
            {headline}
          </h1>
          <p className="text-[12.5px] text-zv-muted leading-relaxed font-normal max-w-[360px] mx-auto">
            {t('chat.empty.subtitle')}
          </p>
        </div>

        {projects.length > 0 && (
          <div
            data-testid="home-workspace-picker"
            className="w-full max-w-[360px] rounded-xl bg-zv-raised/55 border border-zv-line/80 p-1 flex flex-col gap-0.5 text-left"
          >
            {projects.slice(0, 4).map((project) => {
              const isSelected = project.id === activeWorkspace?.id;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => void updateActiveWorkspace(project)}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-[12px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-zv-hover text-zv-primary font-medium'
                      : 'text-zv-secondary hover:bg-zv-hover/60 hover:text-zv-primary'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <IconFolder size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span className="truncate">{project.name}</span>
                  </span>
                  {isSelected && <IconCheck size={13} stroke={1.75} className="text-zv-primary shrink-0" />}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void promptOpenProjectFolder(t('sidebar.openProjectFolder'))}
              className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[11.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover/60 transition-colors cursor-pointer border-t border-zv-line/50 mt-0.5 pt-1.5"
            >
              <IconFolderPlus size={13} stroke={1.4} className="shrink-0" />
              <span className="truncate">{t('composer.openAnotherFolder')}</span>
            </button>
          </div>
        )}

        <div className="flex flex-col items-stretch gap-1.5 w-full max-w-[360px]">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="group px-3.5 py-2.5 rounded-xl border border-zv-line/60 bg-zv-raised/45 hover:border-zv-line hover:bg-zv-hover/70 text-[12px] leading-snug text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer text-left flex items-center justify-between gap-2"
            >
              <span>{prompt}</span>
              <span className="text-[11px] font-mono text-zv-muted/0 group-hover:text-zv-muted transition-colors shrink-0">
                ↵
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
