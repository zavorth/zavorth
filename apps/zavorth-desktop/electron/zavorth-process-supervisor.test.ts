import assert from 'node:assert/strict'
import { test } from 'vitest'
import { ZavorthProcessSupervisor } from './zavorth-process-supervisor'

test('ZavorthProcessSupervisor resolves launch configuration without python', () => {
  const supervisor = new ZavorthProcessSupervisor({
    root: process.cwd(),
    port: 54321,
    profile: 'operator'
  })

  const status = supervisor.getStatus()
  assert.equal(status.running, false)
  assert.equal(status.port, 54321)
})

test('ZavorthProcessSupervisor getStatus returns correct initial state', () => {
  const supervisor = new ZavorthProcessSupervisor({
    root: process.cwd()
  })

  const status = supervisor.getStatus()
  assert.equal(status.running, false)
  assert.equal(status.pid, undefined)
  assert.equal(status.exitCode, null)
})
