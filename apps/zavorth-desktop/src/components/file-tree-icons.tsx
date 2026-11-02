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
  IconFolderFilled,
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
  if (isDirectory) {
    if (isOpen) {
      return (
        <IconFolderOpen
          className={cn('shrink-0 text-amber-400', className)}
          size={size}
          stroke={1.75}
        />
      )
    }

    return (
      <IconFolderFilled
        className={cn('shrink-0 text-amber-500/90', className)}
        size={size}
      />
    )
  }

  const lower = name.toLowerCase()

  // Special full filenames
  if (lower === 'package.json') {
    return <IconPackage className={cn('shrink-0 text-emerald-400', className)} size={size} stroke={1.75} />
  }

  if (lower === 'tsconfig.json' || lower.startsWith('tsconfig.')) {
    return <IconSettings className={cn('shrink-0 text-blue-400', className)} size={size} stroke={1.75} />
  }

  if (lower === '.gitignore' || lower === '.gitmodules') {
    return <IconFileCode className={cn('shrink-0 text-orange-500', className)} size={size} stroke={1.75} />
  }

  if (lower.includes('lock') && (lower.endsWith('.json') || lower.endsWith('.yaml') || lower.endsWith('.lock'))) {
    return <IconLock className={cn('shrink-0 text-slate-400', className)} size={size} stroke={1.75} />
  }

  if (lower.includes('tailwind')) {
    return <IconBrandTailwind className={cn('shrink-0 text-cyan-400', className)} size={size} stroke={1.75} />
  }

  // Extensions
  const ext = lower.split('.').pop() ?? ''

  switch (ext) {
    case 'tsx':
      return <IconBrandReact className={cn('shrink-0 text-sky-400', className)} size={size} stroke={1.75} />
    case 'ts':
      return <IconBrandTypescript className={cn('shrink-0 text-blue-500', className)} size={size} stroke={1.75} />
    case 'jsx':
      return <IconBrandReact className={cn('shrink-0 text-amber-400', className)} size={size} stroke={1.75} />
    case 'js':
    case 'mjs':
    case 'cjs':
      return <IconBrandJavascript className={cn('shrink-0 text-amber-400', className)} size={size} stroke={1.75} />
    case 'json':
      return <IconFileCode className={cn('shrink-0 text-amber-500', className)} size={size} stroke={1.75} />
    case 'md':
    case 'markdown':
      return <IconMarkdown className={cn('shrink-0 text-sky-400', className)} size={size} stroke={1.75} />
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return <IconBrandCss3 className={cn('shrink-0 text-pink-400', className)} size={size} stroke={1.75} />
    case 'html':
    case 'htm':
      return <IconBrandHtml5 className={cn('shrink-0 text-orange-500', className)} size={size} stroke={1.75} />
    case 'py':
      return <IconBrandPython className={cn('shrink-0 text-blue-400', className)} size={size} stroke={1.75} />
    case 'rs':
      return <IconBrandRust className={cn('shrink-0 text-orange-600', className)} size={size} stroke={1.75} />
    case 'go':
      return <IconBrandGolang className={cn('shrink-0 text-cyan-400', className)} size={size} stroke={1.75} />
    case 'sh':
    case 'bash':
    case 'zsh':
      return <IconTerminal2 className={cn('shrink-0 text-emerald-400', className)} size={size} stroke={1.75} />
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'svg':
    case 'ico':
    case 'webp':
      return <IconPhoto className={cn('shrink-0 text-purple-400', className)} size={size} stroke={1.75} />
    case 'yaml':
    case 'yml':
      return <IconFileCode className={cn('shrink-0 text-rose-400', className)} size={size} stroke={1.75} />
    case 'env':
      return <IconLock className={cn('shrink-0 text-yellow-500', className)} size={size} stroke={1.75} />
    default:
      return <IconFileText className={cn('shrink-0 text-slate-400', className)} size={size} stroke={1.75} />
  }
}
