import React from 'react';
import { Icon, describeFileExtension } from '@zavorth/ui';
import type { FileTypeTone } from '@zavorth/ui';

export interface FileTypeIconProps {
  readonly fileName?: string;
  readonly extension?: string;
  readonly isDirectory?: boolean;
  readonly isOpen?: boolean;
  readonly size?: number;
  readonly className?: string;
}

const TONE_CLASS: Readonly<Record<FileTypeTone, string>> = {
  neutral: 'text-zv-muted',
  accent: 'text-zv-secondary',
  success: 'text-zv-secondary',
  warning: 'text-zv-secondary',
  danger: 'text-zv-secondary',
};

/**
 * The icon that stands for a file in a tree.
 *
 * The glyph and the colour both come from the shared design system: the file
 * kind decides the glyph, and the kind's tone decides the colour. A host that
 * invented its own mapping would show the same file in two colours.
 */
export const FileTypeIcon: React.FC<FileTypeIconProps> = ({
  fileName,
  extension,
  isDirectory = false,
  isOpen = false,
  size = 14,
  className = '',
}) => {
  if (isDirectory) {
    return (
      <Icon
        name={isOpen ? 'chrome.folder-open' : 'chrome.folder'}
        size={size}
        className={`${TONE_CLASS.neutral} shrink-0 ${className}`}
      />
    );
  }

  // Resolve extension from fileName if extension is not passed
  const resolvedExt =
    extension ||
    (fileName && fileName.includes('.') ? fileName.split('.').pop() : '') ||
    '';

  const descriptor = describeFileExtension(resolvedExt);

  return (
    <Icon
      name={descriptor.icon}
      size={size}
      className={`${TONE_CLASS[descriptor.tone]} shrink-0 ${className}`}
    />
  );
};
