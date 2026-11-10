import React from 'react';
import {
  IconFileCode,
  IconBrandJavascript,
  IconBrandTypescript,
  IconBrandHtml5,
  IconBrandCss3,
  IconBrandPython,
  IconMarkdown,
  IconBraces,
  IconFolder,
  IconFolderOpen,
  IconFileText,
} from '@tabler/icons-react';

export interface FileTypeIconProps {
  readonly extension?: string;
  readonly isDirectory?: boolean;
  readonly isOpen?: boolean;
  readonly size?: number;
  readonly className?: string;
}

export const FileTypeIcon: React.FC<FileTypeIconProps> = ({
  extension,
  isDirectory = false,
  isOpen = false,
  size = 14,
  className = '',
}) => {
  if (isDirectory) {
    if (isOpen) {
      return <IconFolderOpen size={size} className={`text-[#a3a0b5] shrink-0 ${className}`} />;
    }
    return <IconFolder size={size} className={`text-[#817e91] shrink-0 ${className}`} />;
  }

  const ext = (extension || '').toLowerCase();

  switch (ext) {
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return <IconBrandJavascript size={size} className={`text-[#eab308] shrink-0 ${className}`} />;
    case 'ts':
    case 'tsx':
      return <IconBrandTypescript size={size} className={`text-[#38bdf8] shrink-0 ${className}`} />;
    case 'html':
    case 'htm':
      return <IconBrandHtml5 size={size} className={`text-[#f97316] shrink-0 ${className}`} />;
    case 'css':
    case 'scss':
    case 'less':
      return <IconBrandCss3 size={size} className={`text-[#c084fc] shrink-0 ${className}`} />;
    case 'py':
      return <IconBrandPython size={size} className={`text-[#60a5fa] shrink-0 ${className}`} />;
    case 'md':
    case 'markdown':
      return <IconMarkdown size={size} className={`text-[#4ade80] shrink-0 ${className}`} />;
    case 'json':
      return <IconBraces size={size} className={`text-[#22d3ee] shrink-0 ${className}`} />;
    default:
      return <IconFileText size={size} className={`text-[#94a3b8] shrink-0 ${className}`} />;
  }
};
