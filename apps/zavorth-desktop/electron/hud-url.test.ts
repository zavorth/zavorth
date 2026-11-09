import { describe, it, expect } from 'vitest'
import { buildHudWindowUrl, HudWindowUrlResolver } from './hud-url'

describe('HUD Window URL Formulation & Hash-Router Interop', () => {
  it('positions win=hud query flag strictly before hash fragment route on dev server', () => {
    const generatedUrl = buildHudWindowUrl('sess_123', { devServer: 'http://localhost:5173' })
    expect(generatedUrl).toBe('http://localhost:5173/?win=hud#/sess_123')
    expect(generatedUrl.indexOf('?win=hud')).toBeLessThan(generatedUrl.indexOf('#/'))
  })

  it('embeds isolated backend profile query argument prior to router hash', () => {
    const profileUrl = buildHudWindowUrl('sess_alpha', { devServer: 'http://localhost:5173', profile: 'work' })
    expect(profileUrl).toBe('http://localhost:5173/?win=hud&profile=work#/sess_alpha')
    expect(profileUrl.indexOf('profile=work')).toBeLessThan(profileUrl.indexOf('#/'))
  })

  it('encodes special characters and whitespace in profile and conversation identifiers', () => {
    const specialUrl = HudWindowUrlResolver.resolveUrl('a b/c', {
      devServer: 'http://localhost:5173',
      profile: 'dev team'
    })
    expect(specialUrl).toBe('http://localhost:5173/?win=hud&profile=dev%20team#/a%20b%2Fc')
  })

  it('sanitizes trailing slashes on development host URI', () => {
    const cleanUrl = buildHudWindowUrl('abc', { devServer: 'http://localhost:5173/', profile: 'work' })
    expect(cleanUrl).toBe('http://localhost:5173/?win=hud&profile=work#/abc')
  })

  it('discards empty and whitespace-only profile strings', () => {
    expect(buildHudWindowUrl('abc', { devServer: 'http://localhost:5173', profile: '   ' })).toBe(
      'http://localhost:5173/?win=hud#/abc'
    )
    expect(buildHudWindowUrl(null, { devServer: 'http://localhost:5173' })).toBe('http://localhost:5173/?win=hud#/')
  })

  it('generates fully compliant file URI in packaged production mode', () => {
    const fileUrl = buildHudWindowUrl('session_9', { profile: 'analyst', rendererIndexPath: '/opt/app/index.html' })
    expect(fileUrl).toMatch(/^file:\/\/.*index\.html\?win=hud&profile=analyst#\/session_9$/)
  })
})
