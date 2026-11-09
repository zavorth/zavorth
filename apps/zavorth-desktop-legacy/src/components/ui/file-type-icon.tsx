import { ToolIcon, type ToolIconProps } from '@/components/ui/tool-icon'
import { codiconForFilename, codiconForLanguage } from '@/lib/markdown-code'

export interface FileTypeIconProps extends Omit<ToolIconProps, 'name'> {
  language?: string
  path?: string
}

export function FileTypeIcon({ language, path, ...props }: FileTypeIconProps) {
  const iconName = path ? codiconForFilename(path) : codiconForLanguage(language)
  return <ToolIcon name={iconName} {...props} />
}
