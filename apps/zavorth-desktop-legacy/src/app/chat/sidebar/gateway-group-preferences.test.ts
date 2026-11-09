// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import {
  $gatewayGroupAliases,
  $gatewayGroupCollapsed,
  $gatewayGroupOrder,
  renameGatewayGroup,
  reorderGatewayGroups,
  toggleGatewayGroup
} from './gateway-group-preferences'

describe('Gateway Group Preferences Persistence and Reordering', () => {
  it('persists identity-scoped edits and reorders newly discovered groups without forgetting hidden groups', async () => {
    const localId = JSON.stringify(['local', 'default'])
    const remoteId = JSON.stringify(['remote-1', 'default'])
    const cloudId = JSON.stringify(['cloud-1', 'default'])

    $gatewayGroupOrder.set([])
    reorderGatewayGroups([remoteId, localId])
    expect($gatewayGroupOrder.get()).toEqual([remoteId, localId])

    renameGatewayGroup(remoteId, ' Research lab ')
    toggleGatewayGroup(remoteId)
    reorderGatewayGroups([cloudId, localId])

    expect($gatewayGroupOrder.get()).toEqual([remoteId, cloudId, localId])
    expect($gatewayGroupAliases.get()).toEqual({ [remoteId]: 'Research lab' })
    expect($gatewayGroupCollapsed.get()).toEqual([remoteId])

    vi.resetModules()
    const restoredModule = await import('./gateway-group-preferences')

    expect(restoredModule.$gatewayGroupOrder.get()).toEqual([remoteId, cloudId, localId])
    expect(restoredModule.$gatewayGroupAliases.get()).toEqual({ [remoteId]: 'Research lab' })
    expect(restoredModule.$gatewayGroupCollapsed.get()).toEqual([remoteId])

    restoredModule.renameGatewayGroup(remoteId, '  ')
    expect(restoredModule.$gatewayGroupAliases.get()).toEqual({})
  })
})
