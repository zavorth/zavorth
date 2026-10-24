import { atom } from 'nanostores'

import type { Contribution } from './types'

export const $registryVersion = atom<number>(0)

type RegistryListener = () => void

const EMPTY_CONTRIBUTIONS: readonly Contribution[] = Object.freeze([])

class ContributionRegistry {
  private readonly itemsByArea = new Map<string, Contribution[]>()
  private readonly areaSnapshots = new Map<string, readonly Contribution[]>()
  private readonly areaListeners = new Map<string, Set<RegistryListener>>()
  private readonly globalListeners = new Set<RegistryListener>()

  public register = (item: Contribution): (() => void) => {
    return this.registerMany([item])
  }

  public registerMany = (items: readonly Contribution[]): (() => void) => {
    if (items.length === 0) {
      return () => {}
    }

    const touchedAreas = new Set<string>()

    for (const item of items) {
      this.upsertContribution(item)
      touchedAreas.add(item.area)
    }

    this.notifyAreas(touchedAreas)

    return () => {
      this.removeMany(items.map(item => ({ area: item.area, id: item.id })))
    }
  }

  public getArea = (area: string): readonly Contribution[] => {
    const cached = this.areaSnapshots.get(area)
    if (cached) {
      return cached
    }

    const items = this.itemsByArea.get(area)
    if (!items || items.length === 0) {
      this.areaSnapshots.set(area, EMPTY_CONTRIBUTIONS)
      return EMPTY_CONTRIBUTIONS
    }

    const resolved = items
      .filter(item => item.enabled !== false && (!item.when || item.when()))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

    const frozen = Object.freeze(resolved)
    this.areaSnapshots.set(area, frozen)
    return frozen
  }

  public subscribe = (listener: RegistryListener): (() => void) => {
    this.globalListeners.add(listener)
    return () => {
      this.globalListeners.delete(listener)
    }
  }

  public subscribeArea = (area: string, listener: RegistryListener): (() => void) => {
    let listeners = this.areaListeners.get(area)
    if (!listeners) {
      listeners = new Set()
      this.areaListeners.set(area, listeners)
    }
    listeners.add(listener)

    return () => {
      const current = this.areaListeners.get(area)
      if (current) {
        current.delete(listener)
        if (current.size === 0) {
          this.areaListeners.delete(area)
        }
      }
    }
  }

  private removeMany(targets: readonly { area: string; id: string }[]): void {
    const affected = new Set<string>()

    for (const target of targets) {
      if (this.deleteContribution(target.area, target.id)) {
        affected.add(target.area)
      }
    }

    if (affected.size > 0) {
      this.notifyAreas(affected)
    }
  }

  private upsertContribution(item: Contribution): void {
    const list = this.itemsByArea.get(item.area) ?? []
    const index = list.findIndex(existing => existing.id === item.id)

    if (index >= 0) {
      list[index] = item
    } else {
      list.push(item)
    }

    this.itemsByArea.set(item.area, list)
  }

  private deleteContribution(area: string, id: string): boolean {
    const list = this.itemsByArea.get(area)
    if (!list) {
      return false
    }

    const filtered = list.filter(item => item.id !== id)
    if (filtered.length === list.length) {
      return false
    }

    if (filtered.length === 0) {
      this.itemsByArea.delete(area)
    } else {
      this.itemsByArea.set(area, filtered)
    }

    return true
  }

  private notifyAreas(areas: Set<string>): void {
    for (const area of areas) {
      this.areaSnapshots.delete(area)
      const listeners = this.areaListeners.get(area)
      if (listeners) {
        for (const notify of listeners) {
          notify()
        }
      }
    }

    for (const notify of this.globalListeners) {
      notify()
    }

    $registryVersion.set($registryVersion.get() + 1)
  }
}

export const registry = new ContributionRegistry()
