import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPluginContext } from './plugin'

interface RadioPluginModule {
  artistProfile: (relations: unknown[]) => string | null
  resolveArtist: (
    name: string,
    signal: AbortSignal,
    ctx: ReturnType<typeof createPluginContext>
  ) => Promise<string | null>
  trackCredit: (source: unknown) => { artist: string; title: string }
}

const loadedModules = import.meta.glob<RadioPluginModule>('../plugins/radio/plugin.js', { eager: true })
const { artistProfile, resolveArtist, trackCredit } = Object.values(loadedModules)[0]
const pluginContext = createPluginContext('radio-credit-test-suite')
const createSignal = () => new AbortController().signal
const mockJsonResponse = (payload: unknown) => ({ ok: true, json: async () => payload })

afterEach(() => {
  pluginContext.storage.remove('local.artistRequestAt')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Radio artist credit parsing & identity resolution', () => {
  it('parses artist names cleanly and rejects generic or search links', () => {
    expect(trackCredit({ title: 'AC-DC - Thunderstruck' })).toEqual({ artist: 'AC-DC', title: 'Thunderstruck' })
    expect(trackCredit({ artist: 'AC-DC', title: 'Live - Part Two' })).toEqual({
      artist: 'AC-DC',
      title: 'Live - Part Two'
    })
    expect(trackCredit({ title: 'Unstructured broadcast' }).artist).toBe('')
    expect(trackCredit(null).artist).toBe('')

    const spotifyDestination = 'https://open.spotify.com/artist/5V8x0GqH9GCBPl1fYeOhuB'
    const bandcampDestination = 'https://davdralleon.bandcamp.com/'
    const buildRelation = (type: string, resource: string) => ({ type, url: { resource } })

    expect(
      artistProfile([
        buildRelation('bandcamp', bandcampDestination),
        buildRelation('free streaming', spotifyDestination)
      ])
    ).toBe(spotifyDestination)

    expect(
      artistProfile([
        buildRelation('free streaming', 'https://open.spotify.com/track/5V8x0GqH9GCBPl1fYeOhuB'),
        buildRelation('free streaming', 'https://open.spotify.com/search/Dav'),
        buildRelation('bandcamp', `${bandcampDestination}track/song`),
        buildRelation('official homepage', 'javascript:alert(1)')
      ])
    ).toBeNull()

    expect(artistProfile([buildRelation('bandcamp', bandcampDestination)])).toBe(bandcampDestination)
  })

  it('queries providers with graceful fallback when primary upstream fails', async () => {
    const appleUrl = 'https://music.apple.com/us/artist/hello-meteor/1080606463'
    const payloadRow = { wrapperType: 'artist', artistName: 'Hello Meteor', artistLinkUrl: `${appleUrl}?uo=4` }
    const fetchStub = vi.fn().mockResolvedValueOnce(mockJsonResponse({ results: [payloadRow] }))
    vi.stubGlobal('fetch', fetchStub)

    const resolvedPrimary = await resolveArtist('Hello Meteor', createSignal(), pluginContext)
    expect(resolvedPrimary).toBe(appleUrl)

    const primaryUrl = new URL(fetchStub.mock.calls[0][0])
    expect(primaryUrl.searchParams.get('entity')).toBe('musicArtist')
    expect(primaryUrl.searchParams.get('term')).toBe('Hello Meteor')
    expect(fetchStub).toHaveBeenCalledTimes(1)

    fetchStub.mockResolvedValueOnce(
      mockJsonResponse({ results: [payloadRow, { ...payloadRow, artistLinkUrl: 'https://music.apple.com/us/artist/hello-meteor/2' }] })
    )
    expect(await resolveArtist('Hello Meteor', createSignal(), pluginContext)).toBeNull()
    expect(fetchStub).toHaveBeenCalledTimes(2)

    const artistMbid = '08d6699f-ec17-434c-a922-3684531840d1'
    const streamingUrl = 'https://open.spotify.com/artist/5V8x0GqH9GCBPl1fYeOhuB'

    vi.stubGlobal('navigator', {
      locks: {
        request: async (_name: string, _opts: unknown, cb: () => Promise<unknown>) => cb()
      }
    })

    fetchStub
      .mockRejectedValueOnce(new Error('Apple Music service unavailable'))
      .mockResolvedValueOnce(mockJsonResponse({ artists: [{ name: 'Dav Dralleon', id: artistMbid, score: 100 }] }))
      .mockResolvedValueOnce(mockJsonResponse({ relations: [{ type: 'free streaming', url: { resource: streamingUrl } }] }))

    const secondaryFallback = await resolveArtist('Dav Dralleon', createSignal(), pluginContext)
    expect(secondaryFallback).toBe(streamingUrl)
    expect(fetchStub.mock.calls.at(-1)?.[0]).toContain(`/artist/${artistMbid}?inc=url-rels`)
  })
})
