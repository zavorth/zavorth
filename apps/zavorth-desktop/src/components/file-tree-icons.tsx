import {
  IconBrandCss3,
  IconBrandGolang,
  IconBrandHtml5,
  IconBrandJavascript,
  IconBrandPython,
  IconBrandReact,
  IconBrandRust,
  IconBrandTailwind,
  IconBrandTypescript,
  IconFileCode,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconLock,
  IconMarkdown,
  IconPackage,
  IconPhoto,
  IconSettings,
  IconTerminal2
} from '@tabler/icons-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

interface FileTreeIconProps {
  name: string
  isDirectory: boolean
  isOpen?: boolean
  className?: string
  size?: number
}

export function FileTreeIcon({
  name,
  isDirectory,
  isOpen = false,
  className,
  size = 14
}: FileTreeIconProps): ReactNode {
  // Apple macOS / VS Code style sleek outline folders
  if (isDirectory) {
    if (isOpen) {
      return (
        <IconFolderOpen
          className={cn('shrink-0 text-amber-300/85 transition-colors', className)}
          size={size}
          stroke={1.5}
        />
      )
    }

    return (
      <IconFolder
        className={cn('shrink-0 text-amber-400/80 transition-colors', className)}
        size={size}
        stroke={1.5}
      />
    )
  }

  const lower = name.toLowerCase()

  // Special full filenames
  if (lower === 'package.json') {
    return <IconPackage className={cn('shrink-0 text-emerald-400/90', className)} size={size} stroke={1.5} />
  }

  if (lower === 'tsconfig.json' || lower.startsWith('tsconfig.')) {
    return <IconSettings className={cn('shrink-0 text-indigo-400/90', className)} size={size} stroke={1.5} />
  }

  if (lower === '.gitignore' || lower === '.gitmodules') {
    return <IconFileCode className={cn('shrink-0 text-slate-400', className)} size={size} stroke={1.5} />
  }

  if (lower.includes('lock') && (lower.endsWith('.json') || lower.endsWith('.yaml') || lower.endsWith('.lock'))) {
    return <IconLock className={cn('shrink-0 text-slate-500', className)} size={size} stroke={1.5} />
  }

  if (lower.includes('tailwind')) {
    return <IconBrandTailwind className={cn('shrink-0 text-cyan-400/90', className)} size={size} stroke={1.5} />
  }

  // Extensions
  const ext = lower.split('.').pop() ?? ''

  switch (ext) {
    case 'tsx':
      return <IconBrandReact className={cn('shrink-0 text-cyan-400/90', className)} size={size} stroke={1.5} />
    case 'ts':
      return <IconBrandTypescript className={cn('shrink-0 text-sky-400/90', className)} size={size} stroke={1.5} />
    case 'jsx':
      return <IconBrandReact className={cn('shrink-0 text-cyan-300/85', className)} size={size} stroke={1.5} />
    case 'js':
    case 'mjs':
    case 'cjs':
      return <IconBrandJavascript className={cn('shrink-0 text-amber-300/85', className)} size={size} stroke={1.5} />
    case 'json':
      return <IconFileCode className={cn('shrink-0 text-amber-400/80', className)} size={size} stroke={1.5} />
    case 'md':
    case 'mdx':
      return <IconMarkdown className={cn('shrink-0 text-slate-300/85', className)} size={size} stroke={1.5} />
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return <IconBrandCss3 className={cn('shrink-0 text-rose-400/85', className)} size={size} stroke={1.5} />
    case 'html':
      return <IconBrandHtml5 className={cn('shrink-0 text-orange-400/85', className)} size={size} stroke={1.5} />
    case 'py':
      return <IconBrandPython className={cn('shrink-0 text-blue-400/85', className)} size={size} stroke={1.5} />
    case 'rs':
      return <IconBrandRust className={cn('shrink-0 text-orange-400/85', className)} size={size} stroke={1.5} />
    case 'go':
      return <IconBrandGolang className={cn('shrink-0 text-cyan-400/85', className)} size={size} stroke={1.5} />
    case 'sh':
    case 'bash':
    case 'zsh':
    case 'cmd':
    case 'bat':
    case 'ps1':
      return <IconTerminal2 className={cn('shrink-0 text-emerald-400/85', className)} size={size} stroke={1.5} />
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'svg':
    case 'webp':
    case 'ico':
      return <IconPhoto className={cn('shrink-0 text-violet-400/85', className)} size={size} stroke={1.5} />
    default:
      return <IconFileText className={cn('shrink-0 text-slate-400/70', className)} size={size} stroke={1.5} />
  }
}
