import { type MutableRefObject, useCallback } from 'react'

import { listRepoBranches, requestStartWorkSession, startWorkInRepo, switchBranchInRepo } from '@/store/projects'

import { useComposerScope } from '../scope'

interface UseComposerBranchOptions {
  clearDraft: () => void
  cwd: string | null | undefined
  draftRef: MutableRefObject<string>
}

export function useComposerBranch({ clearDraft, cwd, draftRef }: UseComposerBranchOptions) {
  const composerScope = useComposerScope()

  const openInWorktree = useCallback(
    (targetPath: string) => {
      const currentDraftText = draftRef.current
      clearDraft()
      composerScope.attachments.clear()
      requestStartWorkSession(targetPath, currentDraftText)
    },
    [clearDraft, composerScope.attachments, draftRef]
  )

  const handleBranchOff = useCallback(
    async (branch: string, base?: string) => {
      const repositoryPath = cwd?.trim()
      const branchResult = repositoryPath && (await startWorkInRepo(repositoryPath, { base, branch, name: branch }))

      if (branchResult) {
        openInWorktree(branchResult.path)
      }
    },
    [cwd, openInWorktree]
  )

  const handleConvertBranch = useCallback(
    async (branch: string, path?: string | null, isDefault?: boolean) => {
      if (path?.trim()) {
        openInWorktree(path)
        return
      }

      const repositoryPath = cwd?.trim()

      if (repositoryPath && isDefault) {
        await switchBranchInRepo(repositoryPath, branch)
        openInWorktree(repositoryPath)
        return
      }

      const branchResult = repositoryPath && (await startWorkInRepo(repositoryPath, { existingBranch: branch }))

      if (branchResult) {
        openInWorktree(branchResult.path)
      }
    },
    [cwd, openInWorktree]
  )

  const handleListBranches = useCallback(async () => {
    const repositoryPath = cwd?.trim()
    return repositoryPath ? listRepoBranches(repositoryPath) : []
  }, [cwd])

  const handleSwitchBranch = useCallback(
    async (branch: string) => {
      const repositoryPath = cwd?.trim()
      if (repositoryPath) {
        await switchBranchInRepo(repositoryPath, branch)
      }
    },
    [cwd]
  )

  return { handleBranchOff, handleConvertBranch, handleListBranches, handleSwitchBranch, openInWorktree }
}
