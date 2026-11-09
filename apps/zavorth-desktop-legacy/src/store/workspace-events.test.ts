import { beforeEach, describe, expect, it } from 'vitest'
import {
  $workspaceChangeTick,
  consumeWorkspaceChange,
  notifyWorkspaceChanged,
  toolChangedPath,
  toolMayMutateFiles,
  WorkspaceChangeNotificationCoordinator
} from './workspace-events'

describe('WorkspaceChangeNotificationCoordinator', () => {
  beforeEach(() => {
    $workspaceChangeTick.set(0)
    consumeWorkspaceChange()
  })

  describe('Directory extraction', () => {
    it('extracts parent directory for posix absolute paths', () => {
      expect(WorkspaceChangeNotificationCoordinator.extractDirectory('/home/dev/project/src/index.ts')).toBe(
        '/home/dev/project/src'
      )
    })

    it('extracts parent directory for windows drive absolute paths', () => {
      expect(WorkspaceChangeNotificationCoordinator.extractDirectory('C:/DEV WORKSPACE/app/main.ts')).toBe(
        'C:/DEV WORKSPACE/app'
      )
      expect(WorkspaceChangeNotificationCoordinator.extractDirectory('c:\\DEV WORKSPACE\\app\\main.ts')).toBe(
        'c:/DEV WORKSPACE/app'
      )
    })

    it('returns null for relative or ambiguous paths', () => {
      expect(WorkspaceChangeNotificationCoordinator.extractDirectory('relative/path.ts')).toBeNull()
      expect(WorkspaceChangeNotificationCoordinator.extractDirectory('standalone.ts')).toBeNull()
    })
  })

  describe('Change accumulation and drainage', () => {
    it('accumulates surgical directories and drains them cleanly', () => {
      notifyWorkspaceChanged('/workspace/src/components/button.tsx')
      notifyWorkspaceChanged('/workspace/src/components/card.tsx')
      notifyWorkspaceChanged('/workspace/src/lib/utils.ts')

      const drained = consumeWorkspaceChange()
      expect(drained.full).toBe(false)
      expect(drained.dirs).toContain('/workspace/src/components')
      expect(drained.dirs).toContain('/workspace/src/lib')

      const secondDrain = consumeWorkspaceChange()
      expect(secondDrain.dirs).toHaveLength(0)
      expect(secondDrain.full).toBe(false)
    })

    it('sets full rescan flag when unknowable or relative paths are touched', () => {
      notifyWorkspaceChanged('unresolved-relative-path.ts')
      const drained = consumeWorkspaceChange()
      expect(drained.full).toBe(true)
    })
  })

  describe('Tool mutation inspection', () => {
    it('detects mutating tools by inline diff presence', () => {
      expect(toolMayMutateFiles({ inline_diff: '@@ -1,3 +1,4 @@' })).toBe(true)
    })

    it('detects mutating tools by name heuristics', () => {
      expect(toolMayMutateFiles({ name: 'write_file' })).toBe(true)
      expect(toolMayMutateFiles({ name: 'edit_file' })).toBe(true)
      expect(toolMayMutateFiles({ name: 'execute_command' })).toBe(true)
      expect(toolMayMutateFiles({ name: 'read_file' })).toBe(false)
      expect(toolMayMutateFiles({ name: 'search_files' })).toBe(false)
    })
  })

  describe('Tool changed path extraction', () => {
    it('extracts file path from various argument keys', () => {
      expect(toolChangedPath({ args: { path: '/workspace/file.ts' } })).toBe('/workspace/file.ts')
      expect(toolChangedPath({ arguments: { target_file: '/workspace/target.ts' } })).toBe('/workspace/target.ts')
      expect(toolChangedPath({ args: { unsupported_key: 123 } })).toBeUndefined()
    })
  })
})
