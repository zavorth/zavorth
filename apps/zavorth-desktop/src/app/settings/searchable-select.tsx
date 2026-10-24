import { useCallback, useRef, useState } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { controlVariants } from '@/components/ui/control'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export function rankSearchOption(candidate: string, query: string): number {
  const needle = query.toLowerCase()
  const haystack = candidate.toLowerCase()
  const delimiterIndex = haystack.lastIndexOf('/')

  if (delimiterIndex !== -1 && haystack.slice(delimiterIndex + 1).includes(needle)) {
    return 2
  }

  if (haystack.includes(needle)) {
    return 1
  }

  return 0
}

export interface SearchableSelectProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: string[]
  readonly placeholder?: string
  readonly emptyMessage?: string
  readonly clearLabel?: string
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Search…',
  emptyMessage = 'No results found.',
  clearLabel
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const triggerButtonRef = useRef<HTMLButtonElement>(null)

  const handleSelectOption = useCallback(
    (chosen: string) => {
      onChange(chosen)
      setIsOpen(false)
    },
    [onChange]
  )

  const renderedLabel = value !== '' && value !== undefined ? value : placeholder

  return (
    <Popover onOpenChange={setIsOpen} open={isOpen}>
      <PopoverTrigger asChild>
        <button
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          className={cn(
            controlVariants(),
            'flex items-center justify-between gap-2 whitespace-nowrap',
            !value && 'text-muted-foreground'
          )}
          data-slot="searchable-select-trigger"
          ref={triggerButtonRef}
          role="combobox"
          type="button"
        >
          <span className="truncate">{renderedLabel}</span>
          <Codicon className="shrink-0 opacity-60" name={isOpen ? 'chevron-up' : 'chevron-down'} size="1rem" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="min-w-(--radix-popover-trigger-width) p-0">
        <Command filter={rankSearchOption}>
          <CommandInput autoFocus placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {clearLabel && (
                <CommandItem onSelect={() => handleSelectOption('')} value="__clear__">
                  <span className="italic text-muted-foreground">{clearLabel}</span>
                </CommandItem>
              )}
              {options.map(item => (
                <CommandItem
                  key={item}
                  onSelect={() => handleSelectOption(item)}
                  value={item}
                >
                  <span className="truncate">{item}</span>
                  {item === value && (
                    <Codicon className="ml-auto shrink-0 opacity-80" name="check" size="0.9rem" />
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
