import { describe, expect, it } from 'vitest'
import { sharedGatewayProfiles } from './shared-gateway-restart'

describe('sharedGatewayProfiles Cluster Resolver', () => {
  it('enumerates multiplexed instances placing default gateway first when available', () => {
    const clusterConfig = { gateway_shared_with: ['secondary', 'auxiliary', 'default'] }
    expect(sharedGatewayProfiles(clusterConfig)).toEqual(['default', 'auxiliary', 'secondary'])
  })

  it('safely handles standalone gateways, empty configurations, and legacy responses', () => {
    expect(sharedGatewayProfiles({ gateway_shared_with: null })).toBeNull()
    expect(sharedGatewayProfiles({})).toBeNull()
    expect(sharedGatewayProfiles(null)).toBeNull()
    expect(sharedGatewayProfiles({ gateway_shared_with: ['default'] })).toBeNull()
  })
})
