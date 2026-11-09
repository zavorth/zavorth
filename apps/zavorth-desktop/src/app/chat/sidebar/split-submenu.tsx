import { Codicon } from '@/components/ui/codicon'
import {
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { triggerHaptic } from '@/lib/haptics'
import type { SplitDir } from '@/store/session-states'

export interface SplitMenuKit {
  Item: typeof DropdownMenuItem | typeof ContextMenuItem
  Sub: typeof DropdownMenuSub | typeof ContextMenuSub
  SubContent: typeof DropdownMenuSubContent | typeof ContextMenuSubContent
  SubTrigger: typeof DropdownMenuSubTrigger | typeof ContextMenuSubTrigger
}

export const DROPDOWN_SPLIT_KIT: SplitMenuKit = {
  Item: DropdownMenuItem,
  Sub: DropdownMenuSub,
  SubContent: DropdownMenuSubContent,
  SubTrigger: DropdownMenuSubTrigger
}

export const CONTEXT_SPLIT_KIT: SplitMenuKit = {
  Item: ContextMenuItem,
  Sub: ContextMenuSub,
  SubContent: ContextMenuSubContent,
  SubTrigger: ContextMenuSubTrigger
}

const SPLIT_CONFIGURATIONS: readonly { dir: SplitDir; icon: string; label: string }[] = [
  { dir: 'right', icon: 'arrow-right', label: 'Right' },
  { dir: 'bottom', icon: 'arrow-down', label: 'Down' },
  { dir: 'left', icon: 'arrow-left', label: 'Left' },
  { dir: 'top', icon: 'arrow-up', label: 'Up' }
]

export interface SplitSubmenuProps {
  kit: SplitMenuKit
  label: string
  onSplit: (dir: SplitDir) => void
  disabled?: boolean
  close?: () => void
}

export function SplitSubmenu({ close, disabled, kit, label, onSplit }: SplitSubmenuProps) {
  const { Item, Sub, SubContent, SubTrigger } = kit

  const executeSplit = (direction: SplitDir) => {
    triggerHaptic('selection')
    onSplit(direction)
  }

  return (
    <Sub>
      <SubTrigger
        disabled={disabled}
        onClick={() => {
          executeSplit('right')
          close?.()
        }}
      >
        <Codicon name="split-horizontal" size="0.875rem" />
        <span>{label}</span>
      </SubTrigger>
      <SubContent className="rounded-xl border border-white/10 bg-background/85 shadow-xl backdrop-blur-xl">
        {SPLIT_CONFIGURATIONS.map(({ dir, icon, label: dirLabel }) => (
          <Item key={dir} onSelect={() => executeSplit(dir)}>
            <Codicon name={icon} size="0.875rem" />
            <span>{dirLabel}</span>
          </Item>
        ))}
      </SubContent>
    </Sub>
  )
}
