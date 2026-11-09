import { useStore } from '@nanostores/react'

import { $registryVersion } from '@/contrib/registry'
import { $bindings, bindingsFor } from '@/store/keybinds'

import { KEYBIND_READONLY } from './actions'
import { formatCombo } from './combo'

export function useKeybindHint(actionId: string): string | null {
  const currentBindings = useStore($bindings)
  useStore($registryVersion)

  const rebindable = bindingsFor(actionId, currentBindings)[0]
  if (rebindable) {
    return formatCombo(rebindable)
  }

  const fixed = KEYBIND_READONLY.find(entry => entry.id === actionId)
  if (fixed && fixed.keys[0]) {
    return formatCombo(fixed.keys[0])
  }

  return null
}
