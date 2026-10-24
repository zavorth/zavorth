import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

export function reactRoot() {
  let rootInstance: Root | null = null
  let mountContainer: HTMLDivElement | null = null

  return {
    get container() {
      return mountContainer
    },
    get root() {
      return rootInstance
    },
    render(componentNode: ReactNode) {
      mountContainer = document.createElement('div')
      document.body.append(mountContainer)
      rootInstance = createRoot(mountContainer)

      act(() => {
        rootInstance!.render(componentNode)
      })
    },
    unmount() {
      if (rootInstance) {
        act(() => rootInstance!.unmount())
      }

      mountContainer?.remove()
      rootInstance = null
      mountContainer = null
    }
  }
}
