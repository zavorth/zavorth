export const ESCAPE_PRIORITY = {
  narrowOverlay: 10,
  layoutEdit: 20,
  zoneEditor: 30,
  overlay: 40,
  drag: 50
} as const

class EscapeHierarchyManager {
  private readonly registeredLayers = new Map<symbol, number>()

  public register(priority: number): () => void {
    const handle = Symbol('escape-layer-token')
    this.registeredLayers.set(handle, priority)

    return () => {
      this.registeredLayers.delete(handle)
    }
  }

  public isDominant(priority: number): boolean {
    for (const rank of this.registeredLayers.values()) {
      if (rank > priority) {
        return false
      }
    }
    return true
  }
}

const hierarchyManager = new EscapeHierarchyManager()

export function pushEscapeLayer(priority: number): () => void {
  return hierarchyManager.register(priority)
}

export function isTopEscapeLayer(priority: number): boolean {
  return hierarchyManager.isDominant(priority)
}
