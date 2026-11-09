import { type MutableRefObject, useCallback } from 'react'
import {
  listRepoBranches,
  requestStartWorkSession,
  startWorkInRepo,
  switchBranchInRepo
} from '@/store/projects'
import { useComposerScope } from '../scope'

export interface UseComposerBranchOptions {
  readonly clearDraft: () => void
  readonly cwd: null | string | undefined
  readonly draftRef: MutableRefObject<string>
}

export function useComposerBranch({ clearDraft, cwd, draftRef }: UseComposerBranchOptions) {
  const composerScope = useComposerScope()

  const openInWorktree = useCallback(
    (worktreePath: string) => {
      const activeDraftText = draftRef.current
      clearDraft()
      composerScope.attachments.clear()
      requestStartWorkSession(worktreePath, activeDraftText)
    },
    [clearDraft, draftRef, composerScope]
  )

  const handleBranchOff = useCallback(
    async (branchName: string, baseBranch?: string) => {
      const normalizedPath = cwd?.trim()
      if (!normalizedPath) {
        return
      }

      const outcome = await startWorkInRepo(normalizedPath, {
        base: baseBranch,
        branch: branchName,
        name: branchName
      })

      if (outcome) {
        openInWorktree(outcome.path)
      }
    },
    [cwd, openInWorktree]
  )

  const handleConvertBranch = useCallback(
    async (branchName: string, explicitPath?: null | string, isDefaultBranch?: boolean) => {
      if (explicitPath?.trim()) {
        openInWorktree(explicitPath)
        return
      }

      const normalizedPath = cwd?.trim()
      if (!normalizedPath) {
        return
      }

      if (isDefaultBranch) {
        await switchBranchInRepo(normalizedPath, branchName)
        openInWorktree(normalizedPath)
        return
      }

      const outcome = await startWorkInRepo(normalizedPath, { existingBranch: branchName })
      if (outcome) {
        openInWorktree(outcome.path)
      }
    },
    [cwd, openInWorktree]
  )

  const handleListBranches = useCallback(async () => {
    const normalizedPath = cwd?.trim()
    return normalizedPath ? listRepoBranches(normalizedPath) : []
  }, [cwd])

  const handleSwitchBranch = useCallback(
    async (branchName: string): Promise<void> => {
      const normalizedPath = cwd?.trim()
      if (normalizedPath) {
        await switchBranchInRepo(normalizedPath, branchName)
      }
    },
    [cwd]
  )

  return {
    handleBranchOff,
    handleConvertBranch,
    handleListBranches,
    handleSwitchBranch,
    openInWorktree
  }
}
