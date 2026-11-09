import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setApiRequestConnection, setApiRequestProfile } from '@/zavorth'

import { $confirmRequest, runConfirm, settleConfirm } from './confirm'
import { $connectionsRegistry } from './connection-registry-state'
import type * as HubActions from './hub-actions'
import { installHubSkill } from './hub-actions'
import { notify } from './notifications'
import { requestSkillInstallFromDeepLink } from './skill-deeplink-install'

vi.mock('./hub-actions', async importOriginal => ({
  ...(await importOriginal<typeof HubActions>()),
  installHubSkill: vi.fn()
}))
vi.mock('./notifications', () => ({ notify: vi.fn(), notifyError: vi.fn() }))

describe('SkillDeepLinkInstaller', () => {
  beforeEach(() => {
    setApiRequestConnection('local')
    setApiRequestProfile('research')
    vi.mocked(installHubSkill).mockResolvedValue(undefined)
  })

  afterEach(() => {
    settleConfirm(false)
    $connectionsRegistry.set(null)
    setApiRequestConnection(null)
    setApiRequestProfile(null)
    vi.clearAllMocks()
  })

  it('presents source locator and target destination while allowing clean cancellation without side-effects', async () => {
    const installPromise = requestSkillInstallFromDeepLink('clawhub/apple-design')

    expect($confirmRequest.get()).toMatchObject({
      title: 'Install “apple-design”?',
      details: [
        { label: 'Source', value: 'clawhub/apple-design' },
        { label: 'Install to', value: 'This computer · research' }
      ]
    })

    settleConfirm(false)
    await installPromise

    expect(installHubSkill).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('resolves custom remote connection aliases accurately without mutating execution target', async () => {
    setApiRequestConnection('server-alpha')
    $connectionsRegistry.set({
      version: 2,
      primary: 'server-alpha',
      secureTokenStorage: false,
      connections: [
        { id: 'server-alpha', kind: 'remote', label: 'Homelab Server', tokenSet: false, tokenPreview: null }
      ]
    })

    const installPromise = requestSkillInstallFromDeepLink('official/research/code-analyzer')
    const confirmationDialog = $confirmRequest.get()!

    expect(confirmationDialog.details?.[1].value).toBe('Homelab Server · research')

    await runConfirm(confirmationDialog)

    expect(installHubSkill).toHaveBeenCalledExactlyOnceWith('official/research/code-analyzer', {
      connectionId: 'server-alpha',
      profile: 'research'
    })

    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: '“code-analyzer” installed' }))
    settleConfirm(true)
    await installPromise
  })

  it('keeps action dialog retryable upon failure without triggering premature success toasts', async () => {
    vi.mocked(installHubSkill).mockRejectedValueOnce(new Error('Payload download timed out'))

    const installPromise = requestSkillInstallFromDeepLink('clawhub/apple-design')
    const confirmationDialog = $confirmRequest.get()!

    await expect(runConfirm(confirmationDialog)).rejects.toThrow('Payload download timed out')
    expect($confirmRequest.get()).toBe(confirmationDialog)
    expect(confirmationDialog.phase).toBeUndefined()
    expect(notify).not.toHaveBeenCalled()

    await runConfirm(confirmationDialog)
    expect(confirmationDialog.phase).toBe('done')
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: '“apple-design” installed' }))

    settleConfirm(true)
    await installPromise
  })

  it('refuses execution if active connection profile shifts before user confirms action', async () => {
    const installPromise = requestSkillInstallFromDeepLink('clawhub/apple-design')
    setApiRequestConnection('server-beta')

    await expect(runConfirm($confirmRequest.get()!)).rejects.toThrow('The destination changed')
    expect(installHubSkill).not.toHaveBeenCalled()

    settleConfirm(false)
    await installPromise
  })

  it('aborts completion notification if destination mutations occur mid-installation', async () => {
    vi.mocked(installHubSkill).mockImplementationOnce(async () => {
      setApiRequestProfile('divergent-profile')
    })

    const installPromise = requestSkillInstallFromDeepLink('clawhub/apple-design')
    const confirmationDialog = $confirmRequest.get()!

    await expect(runConfirm(confirmationDialog)).rejects.toThrow('The destination changed')
    expect(confirmationDialog.phase).toBeUndefined()
    expect(notify).not.toHaveBeenCalled()

    settleConfirm(false)
    await installPromise
  })
})
