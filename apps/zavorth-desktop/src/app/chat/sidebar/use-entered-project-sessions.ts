import { useEffect, useState } from 'react'

import { fetchProjectSessions } from '@/store/projects'

import type { SidebarProjectTree } from './projects/workspace-groups'

export function useEnteredProjectSessions(
  projectId: string | undefined,
  ready: boolean,
  treeRevision: readonly SidebarProjectTree[],
  scope: string
) {
  const [project, setProject] = useState<SidebarProjectTree | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [retryCounter, setRetryCounter] = useState(0)

  useEffect(() => {
    setProject(null)
  }, [projectId, scope])

  useEffect(() => {
    let isCancelled = false
    setFailed(false)

    if (!projectId || !ready) {
      setProject(null)
      setLoading(false)
      return
    }

    setLoading(true)
    void fetchProjectSessions(projectId)
      .then(fetchedProject => {
        if (!isCancelled) {
          setProject(fetchedProject)
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setFailed(true)
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setLoading(false)
        }
      })

    return () => {
      isCancelled = true
    }
  }, [projectId, ready, treeRevision, scope, retryCounter])

  return {
    failed,
    loading,
    project,
    retry: () => setRetryCounter(count => count + 1)
  }
}
