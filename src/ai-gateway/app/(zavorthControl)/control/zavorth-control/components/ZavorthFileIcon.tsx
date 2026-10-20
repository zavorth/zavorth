import React from 'react';

export interface ZavorthFileIconProps {
  readonly path: string;
  readonly isDirectory?: boolean;
  readonly isOpen?: boolean;
  readonly className?: string;
  readonly size?: number;
}

export function ZavorthFileIcon({
  path,
  isDirectory = false,
  isOpen = false,
  className = '',
  size = 14,
}: ZavorthFileIconProps): React.ReactElement {
  if (isDirectory) {
    if (isOpen) {
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#f5b51b"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 ${className}`}
          aria-label="Folder Open"
        >
          <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
          <path d="M2 10h20" />
        </svg>
      );
    }
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#eab308"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="Folder Closed"
      >
        <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
      </svg>
    );
  }

  const lower = path.toLowerCase();
  const ext = lower.split('.').pop() || '';
  const base = lower.split('/').pop() || lower;

  // TypeScript
  if (ext === 'ts' || ext === 'tsx') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`shrink-0 ${className}`}
        aria-label="TypeScript File"
      >
        <rect width="22" height="22" x="1" y="1" rx="4" fill="#3178c6" />
        <path d="M6 10h6M9 10v9M14 13c.5-.7 1.3-1 2.2-1 1.4 0 2.3.9 2.3 2.1 0 2.3-3.5 2.1-3.5 4 0 .6.5 1 1.2 1 .8 0 1.4-.4 1.8-.9" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  // JavaScript
  if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`shrink-0 ${className}`}
        aria-label="JavaScript File"
      >
        <rect width="22" height="22" x="1" y="1" rx="4" fill="#f7df1e" />
        <path d="M8 12v5c0 1.1-.9 2-2 2H5M13 13c.5-.7 1.3-1 2.2-1 1.4 0 2.3.9 2.3 2.1 0 2.3-3.5 2.1-3.5 4 0 .6.5 1 1.2 1 .8 0 1.4-.4 1.8-.9" stroke="#000" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  // JSON
  if (ext === 'json') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#f59e0b"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="JSON File"
      >
        <path d="M8 3H6a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2h-2" />
      </svg>
    );
  }

  // Markdown
  if (ext === 'md' || ext === 'markdown') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#38bdf8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="Markdown File"
      >
        <rect width="20" height="16" x="2" y="4" rx="2" />
        <path d="M6 8v8l3-4 3 4V8M16 12l2 2 2-2M18 8v6" />
      </svg>
    );
  }

  // CSS / SCSS
  if (ext === 'css' || ext === 'scss') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#3b82f6"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="CSS File"
      >
        <path d="M4 3h16l-2 15-6 3-6-3L4 3z" />
        <path d="M8 8h8M8 12h7l-.5 4-3.5 1-3.5-1-.2-2" />
      </svg>
    );
  }

  // Docker
  if (base.includes('docker') || ext === 'dockerfile') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#0284c7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="Docker File"
      >
        <path d="M4 14h16c1 0 2-.8 2-2 0-3-2-6-5-6-1.5 0-3 .8-4 2-1-.5-2-.5-3 0-1-1.2-2.5-2-4-2-3 0-5 3-5 6 0 1.2 1 2 2 2z" />
        <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      </svg>
    );
  }

  // PDF
  if (ext === 'pdf') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ef4444"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="PDF File"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <path d="M9 13v4M9 13h2a1.5 1.5 0 0 0 0-3H9" />
      </svg>
    );
  }

  // Git files
  if (base.startsWith('.git') || ext === 'gitignore') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#f43f5e"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`shrink-0 ${className}`}
        aria-label="Git File"
      >
        <circle cx="12" cy="18" r="3" />
        <circle cx="6" cy="6" r="3" />
        <circle cx="18" cy="6" r="3" />
        <path d="M18 9v2c0 2-3 3-6 4M6 9v2c0 2 3 3 6 4" />
      </svg>
    );
  }

  // Default File
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#9ca3af"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-label="File"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}
