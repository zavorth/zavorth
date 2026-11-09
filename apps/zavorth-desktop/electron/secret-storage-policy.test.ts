import { describe, it, expect } from 'vitest'
import {
  classifyStoredSecret,
  readSecretStoragePolicy,
  type SecretStoragePolicyIo,
  writeSecretStoragePolicy
} from './secret-storage-policy'

function createMockSecretPolicyIo(initialContent: string | null = null): SecretStoragePolicyIo & { getContent: () => string | null } {
  let inMemoryText = initialContent

  return {
    readText: () => {
      if (inMemoryText === null) {
        throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
      }
      return inMemoryText
    },
    writeText: (newContent: string) => {
      inMemoryText = newContent
    },
    getContent: () => inMemoryText
  }
}

describe('Secret Storage Policy & Keychain Boundary Enforcer', () => {
  it('falls back to default encryption OFF state when storage policy file does not exist', () => {
    const io = createMockSecretPolicyIo()
    const policy = readSecretStoragePolicy(io)
    expect(policy).toEqual({ on: false, migrated: false })
  })

  it('defaults to safe unencrypted baseline when policy JSON is corrupt or non-object', () => {
    const invalidInputs = ['malformed-json', '[]', '"on"', 'null', '999']
    for (const badPayload of invalidInputs) {
      expect(readSecretStoragePolicy(createMockSecretPolicyIo(badPayload))).toEqual({ on: false, migrated: false })
    }
  })

  it('enforces strict boolean equality so loose truthy values do not trigger OS keychain prompts', () => {
    const looseTruthyStrings = ['{"on":1}', '{"on":"yes"}', '{"on":"true"}']
    for (const payload of looseTruthyStrings) {
      expect(readSecretStoragePolicy(createMockSecretPolicyIo(payload)).on).toBe(false)
    }
  })

  it('persists policy modifications via writeSecretStoragePolicy cleanly', () => {
    const io = createMockSecretPolicyIo()
    writeSecretStoragePolicy({ on: true, migrated: true }, io)

    const updatedPolicy = readSecretStoragePolicy(io)
    expect(updatedPolicy).toEqual({ on: true, migrated: true })
  })
})
