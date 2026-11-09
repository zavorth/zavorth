export const ESCAPE_PRIORITY = {
  narrowOverlay: 10,
  layoutEdit: 20,
  zoneEditor: 30,
  overlay: 40,
  drag: 50
} as const

const activeLayerPriorities = new Map<symbol, number>()

export function pushEscapeLayer(layerPriority: number): () => void {
  const layerToken = Symbol('escape-layer-token')
  activeLayerPriorities.set(layerToken, layerPriority)

  return () => {
    activeLayerPriorities.delete(layerToken)
  }
}

export function isTopEscapeLayer(layerPriority: number): boolean {
  for (const registeredPriority of activeLayerPriorities.values()) {
    if (registeredPriority > layerPriority) {
      return false
    }
  }

  return true
}
