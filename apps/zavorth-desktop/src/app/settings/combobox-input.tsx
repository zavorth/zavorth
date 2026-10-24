import { useRef, useState } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useI18n } from '@/i18n'
import { isSubmitEnter } from '@/lib/ime'
import { cn } from '@/lib/utils'

export interface ComboboxInputProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly options: string[]
  readonly optionLabels?: Record<string, string>
  readonly placeholder?: string
  readonly className?: string
}

export function ComboboxInput({
  value,
  onChange,
  options,
  optionLabels,
  placeholder,
  className
}: ComboboxInputProps) {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const normalizedQuery = value.trim().toLowerCase()
  const isExactSelected = options.some(opt => opt.toLowerCase() === normalizedQuery)

  const filteredOptions = normalizedQuery && !isExactSelected
    ? options.filter(opt => opt.toLowerCase().includes(normalizedQuery))
    : options

  return (
    <Popover onOpenChange={setIsOpen} open={isOpen}>
      <PopoverAnchor asChild>
        <div className={cn('relative', className)}>
          <Input
            className="w-full pr-7"
            onChange={event => {
              onChange(event.target.value)
              if (!isOpen) {
                setIsOpen(true)
              }
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={event => {
              if (event.key === 'Escape' || event.key === 'Tab' || isSubmitEnter(event)) {
                setIsOpen(false)
              }
            }}
            placeholder={placeholder}
            ref={inputRef}
            value={value}
          />
          <button
            aria-label={t.settings.config.showOptions}
            className="absolute inset-y-0 right-1.5 flex items-center text-muted-foreground"
            onClick={() => {
              setIsOpen(prev => !prev)
              inputRef.current?.focus()
            }}
            tabIndex={-1}
            type="button"
          >
            <Codicon name={isOpen ? 'chevron-up' : 'chevron-down'} size="1rem" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="min-w-(--radix-popover-trigger-width) p-0"
        onOpenAutoFocus={event => event.preventDefault()}
      >
        <Command shouldFilter={false}>
          <CommandList>
            {filteredOptions.length > 0 && (
              <CommandGroup>
                {filteredOptions.map(option => (
                  <CommandItem
                    key={option}
                    onSelect={() => {
                      onChange(option)
                      setIsOpen(false)
                    }}
                    value={option}
                  >
                    <span>{optionLabels?.[option] ?? option}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
