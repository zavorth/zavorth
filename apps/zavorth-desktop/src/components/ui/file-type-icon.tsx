/**
 * Zavorth File Extension & Language Icon Resolver.
 * Maps file paths and markdown syntax languages to high-fidelity glyphs.
 */

import * as React from 'react'

import { ToolIcon, type ToolIconProps } from '@/components/ui/tool-icon'
import { codiconForFilename, codiconForLanguage } from '@/lib/markdown-code'

export interface FileTypeIconProps extends Omit<ToolIconProps, 'name'> {
  language?: string
  path?: string
}

export function FileTypeIcon({ language, path, ...props }: FileTypeIconProps): React.JSX.Element {
  const iconGlyph = path ? codiconForFilename(path) : codiconForLanguage(language)
  return <ToolIcon data-slot="file-type-icon" name={iconGlyph} {...props} />
}
