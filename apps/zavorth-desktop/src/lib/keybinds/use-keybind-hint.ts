import { useStore } from '@nanostores/react'

import { $registryVersion } from '@/contrib/registry'
import { $bindings, bindingsFor } from '@/store/keybinds'

import { KEYBIND_READONLY } from './actions'
import { formatCombo } from './combo'

export function useKeybindHint(actionId: string): string | null {
  const currentKeybindings = useStore($bindings)
  useStore($registryVersion)

  const registeredBinding = bindingsFor(actionId, currentKeybindings)[0]
  if (registeredBinding) {
    return formatCombo(registeredBinding)
  }

  const immutableShortcut = KEYBIND_READONLY.find(candidate => candidate.id === actionId)
  if (immutableShortcut && immutableShortcut.keys.length > 0) {
    return formatCombo(immutableShortcut.keys[0])
  }

  return null
}
