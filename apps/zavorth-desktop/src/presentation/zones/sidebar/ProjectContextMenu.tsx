import React, { useRef, useEffect, useState } from 'react';
import {
  IconCopy,
  IconCheck,
  IconSettings,
  IconFolder,
  IconTrash,
} from '@tabler/icons-react';
import type { WorkspaceProject } from '@/core/session/types';
import { useTranslator } from '@zavorth/ui';
import {
  copyProjectNameToClipboard,
  openWorkspaceInExplorer,
  deleteWorkspaceProject,
  updateActiveWorkspace,
} from '@/core/session/SessionBus';

export interface ProjectContextMenuProps {
  readonly project: WorkspaceProject;
  readonly top?: number;
  readonly onClose: () => void;
}

export const ProjectContextMenu: React.FC<ProjectContextMenuProps> = ({ project, top = 200, onClose }) => {
  const t = useTranslator();
  const menuRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [onClose]);

  const handleCopyName = () => {
    copyProjectNameToClipboard(project.name);
    setCopied(true);
    setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleOpenExplorer = () => {
    void openWorkspaceInExplorer(project.path);
    onClose();
  };

  const handleOpenSettings = () => {
    void updateActiveWorkspace(project);
    onClose();
  };

  const handleDelete = () => {
    void deleteWorkspaceProject(project.id);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Options for ${project.name}`}
      style={{
        top: `${Math.min(top, typeof window !== 'undefined' ? window.innerHeight - 240 : top)}px`,
        left: `${Math.min(
          typeof document !== 'undefined'
            ? (document.querySelector('aside')?.getBoundingClientRect().right ?? 254) + 6
            : 254,
          typeof window !== 'undefined' ? window.innerWidth - 220 : 254,
        )}px`,
      }}
      className="fixed w-[205px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* 1. Copy Project Name */}
      <button
        type="button"
        role="menuitem"
        onClick={handleCopyName}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <IconCopy size={13} className="text-zv-secondary" />
          <span>{t('project.copyName')}</span>
        </div>
        {copied && <IconCheck size={12} className="text-zv-success" />}
      </button>

      {/* 2. Project Settings */}
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenSettings}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconSettings size={13} className="text-zv-secondary" />
        <span>{t('project.settings')}</span>
      </button>

      {/* 3. Show in File Explorer */}
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenExplorer}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconFolder size={13} className="text-zv-secondary" />
        <span>{t('project.showInExplorer')}</span>
      </button>

      {/* Divider */}
      <div className="border-t border-zv-line my-0.5" />

      {/* 4. Delete Project */}
      <button
        type="button"
        role="menuitem"
        onClick={handleDelete}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-danger hover:bg-zv-danger-solid/15 transition-colors cursor-pointer"
      >
        <IconTrash size={13} className="text-zv-danger" />
        <span>{t('project.delete')}</span>
      </button>
    </div>
  );
};
