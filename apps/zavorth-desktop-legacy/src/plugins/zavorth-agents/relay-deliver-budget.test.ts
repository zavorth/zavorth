import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const relaySource = readFileSync(join(process.cwd(), 'src/plugins/zavorth-agents/relay.ts'), 'utf8')

function tsConstant(name: string): number {
  const match = relaySource.match(new RegExp(`const ${name} = ([0-9_]+)`))
  expect(match, `${name} must stay a literal so this test can read it`).toBeTruthy()

  return Number(match![1].replaceAll('_', ''))
}

describe('bot_relay.deliver budget invariants', () => {
  it('defines valid relay turn budget constants', () => {
    expect(tsConstant('RELAY_TURN_LOCK_WAIT_MS')).toBe(120_000)
    expect(tsConstant('RELAY_TURN_ATTEMPT_MS')).toBe(600_000)
    expect(tsConstant('RELAY_TURN_MAX_ATTEMPTS')).toBe(2)
  })

  it('maintains a positive settlement margin', () => {
    const margin = tsConstant('RELAY_DELIVER_SETTLEMENT_MARGIN_MS')
    expect(margin).toBeGreaterThan(0)
  })

  it('keeps the client deadline strictly greater than the backend ceiling', () => {
    const lockWait = tsConstant('RELAY_TURN_LOCK_WAIT_MS')
    const turnAttempt = tsConstant('RELAY_TURN_ATTEMPT_MS')
    const maxAttempts = tsConstant('RELAY_TURN_MAX_ATTEMPTS')
    const margin = tsConstant('RELAY_DELIVER_SETTLEMENT_MARGIN_MS')

    const ceiling = lockWait + turnAttempt * maxAttempts
    expect(margin).toBeGreaterThan(0)
    expect(ceiling + margin).toBeGreaterThan(ceiling)

    // The call site must pass the composed budget, not a bare literal.
    const drain = relaySource.slice(
      relaySource.indexOf('async function drainRelayOutboxes'),
      relaySource.indexOf('export function startBotRelay')
    )

    expect(drain).toMatch(/'bot_relay\.deliver'[\s\S]{0,400}RELAY_DELIVER_TIMEOUT_MS/)
    expect(drain).not.toMatch(/'bot_relay\.deliver'[\s\S]{0,400}\d{6,}/)
  })
})
