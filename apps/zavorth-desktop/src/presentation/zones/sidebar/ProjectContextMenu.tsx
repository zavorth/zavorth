import React, { useRef, useEffect, useState } from 'react';
import {
  IconCopy,
  IconCheck,
  IconSettings,
  IconFolder,
  IconTrash,
} from '@tabler/icons-react';
import type { WorkspaceProject } from '@/core/session/types';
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
      style={{ top: `${top}px`, left: '254px' }}
      className="fixed w-[205px] bg-[#1a1923] border border-[#2c2b3d] rounded-xl shadow-2xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* 1. Copy Project Name */}
      <button
        type="button"
        role="menuitem"
        onClick={handleCopyName}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <IconCopy size={13} className="text-[#8c8998]" />
          <span>Copy Project Name</span>
        </div>
        {copied && <IconCheck size={12} className="text-[#4ade80]" />}
      </button>

      {/* 2. Project Settings */}
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenSettings}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <IconSettings size={13} className="text-[#8c8998]" />
        <span>Project Settings</span>
      </button>

      {/* 3. Show in File Explorer */}
      <button
        type="button"
        role="menuitem"
        onClick={handleOpenExplorer}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <IconFolder size={13} className="text-[#8c8998]" />
        <span>Show in File Explorer</span>
      </button>

      {/* Divider */}
      <div className="border-t border-[#252433] my-0.5" />

      {/* 4. Delete Project */}
      <button
        type="button"
        role="menuitem"
        onClick={handleDelete}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[#f87171] hover:bg-[#2b1c24] transition-colors cursor-pointer"
      >
        <IconTrash size={13} className="text-[#f87171]" />
        <span>Delete Project</span>
      </button>
    </div>
  );
};
