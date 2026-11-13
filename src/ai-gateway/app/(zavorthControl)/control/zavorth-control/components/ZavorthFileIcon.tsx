import React from 'react';
import {
  Braces,
  Docker,
  File,
  FileCode,
  FileText,
  FileTypePdf,
  Folder,
  FolderOpen,
  GitBranch,
  Markdown,
} from '@/shared/lib/icons';

export interface ZavorthFileIconProps {
  readonly path: string;
  readonly isDirectory?: boolean;
  readonly isOpen?: boolean;
  readonly className?: string;
  readonly size?: number;
}

/**
 * File and folder marks for the control surface.
 *
 * The shape of a file is a symbol, not decoration: it tells the operator at a
 * glance whether a row is source, prose, markup or configuration. Every mark
 * comes from the shared icon set so the whole control speaks one silhouette,
 * and each one inherits the row's colour from `currentColor` instead of
 * carrying its own.
 */
export function ZavorthFileIcon({
  path,
  isDirectory = false,
  isOpen = false,
  className = '',
  size = 14,
}: ZavorthFileIconProps): React.ReactElement {
  if (isDirectory) {
    const Mark = isOpen ? FolderOpen : Folder;
    return (
      <Mark
        width={size}
        height={size}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label={isOpen ? 'Folder Open' : 'Folder Closed'}
      />
    );
  }

  const lower = path.toLowerCase();
  const ext = lower.split('.').pop() || '';
  const base = lower.split('/').pop() || lower;

  const mark = (Mark: typeof File, label: string) => (
    <Mark
      width={size}
      height={size}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-label={label}
    />
  );

  // TypeScript / JavaScript
  if (ext === 'ts' || ext === 'tsx' || ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs') {
    return mark(FileCode, 'Source File');
  }

  // JSON
  if (ext === 'json') {
    return mark(Braces, 'JSON File');
  }

  // Markdown
  if (ext === 'md' || ext === 'markdown') {
    return mark(Markdown, 'Markdown File');
  }

  // CSS / SCSS
  if (ext === 'css' || ext === 'scss') {
    return mark(FileText, 'Style Sheet');
  }

  // Docker
  if (base.includes('docker') || ext === 'dockerfile') {
    return mark(Docker, 'Docker File');
  }

  // PDF
  if (ext === 'pdf') {
    return mark(FileTypePdf, 'PDF File');
  }

  // Git files
  if (base.startsWith('.git') || ext === 'gitignore') {
    return mark(GitBranch, 'Git File');
  }

  // Default File
  return mark(File, 'File');
}
