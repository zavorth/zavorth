import type { ReadableAtom } from 'nanostores'
import { readKey } from '@/lib/storage'
import { $gateway, activeGateway } from '@/store/gateway'

interface DisplayToggleMirrorBinding {
  configKey: string
  read: () => boolean
  storageKey: string
}

const registeredBindings: DisplayToggleMirrorBinding[] = []

function dispatchToggleValueToGateway(binding: DisplayToggleMirrorBinding): void {
  const connection = activeGateway()
  if (!connection) {
    return
  }

  void connection
    .request('config.set', {
      key: binding.configKey,
      value: binding.read() ? 'true' : 'false'
    })
    .catch(() => {
      // Degrades gracefully when connection is cold or backend is older
    })
}

export function mirrorDisplayToggle(
  configKey: string,
  storageKey: string,
  $enabled: ReadableAtom<boolean>
): void {
  if (typeof window === 'undefined') {
    return
  }

  const bindingRecord: DisplayToggleMirrorBinding = {
    configKey,
    read: () => $enabled.get(),
    storageKey
  }

  registeredBindings.push(bindingRecord)
  $enabled.listen(() => dispatchToggleValueToGateway(bindingRecord))
}

if (typeof window !== 'undefined') {
  $gateway.listen(() => {
    for (const binding of registeredBindings) {
      if (readKey(binding.storageKey) !== null) {
        dispatchToggleValueToGateway(binding)
      }
    }
  })
}
