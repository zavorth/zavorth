import { useStore } from '@nanostores/react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Check, ChevronDown } from '@/lib/icons'
import { $petGenProvider, $petGenProviders, setPetGenProvider } from '@/store/pet-generate'

export function ProviderPicker() {
  const registeredProviders = useStore($petGenProviders)
  const selectedProvider = useStore($petGenProvider)

  if (registeredProviders.length < 2) {
    return null
  }

  const defaultOption = registeredProviders.find(p => p.default) ?? registeredProviders[0]
  const activeOption = registeredProviders.find(p => p.name === selectedProvider) ?? defaultOption

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex h-6 items-center gap-1 text-[0.6875rem] text-(--ui-text-tertiary) transition-colors hover:text-foreground"
          type="button"
        >
          {activeOption?.label}
          <ChevronDown className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="z-(--z-modal-popover) rounded-xl border border-white/10 bg-background/85 shadow-xl backdrop-blur-xl"
      >
        {registeredProviders.map(provider => (
          <DropdownMenuItem
            className="flex items-center gap-1.5"
            key={provider.name}
            onSelect={() => setPetGenProvider(provider.default ? '' : provider.name)}
          >
            <span className="min-w-0 flex-1 truncate font-medium text-foreground">{provider.label}</span>
            {provider.name === activeOption?.name ? <Check className="size-3.5 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
