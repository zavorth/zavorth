import type { UpdateTarget } from '@/lib/update-copy'

export interface VersionStatusCopy {
  backendLabel: (version: string) => string
  backendVersion: (version: string) => string
  branch: (branch: string) => string
  clientLabel: (version: string) => string
  commit: (sha: string) => string
  commitsBehind: (count: number, branch: string) => string
  desktopVersion: (version: string) => string
  restart: string
  unknown: string
  update: string
  updateInProgress: string
}

export interface VersionStatusInput {
  applying: boolean
  applyMessage?: string
  behind?: number
  branch?: string
  copy: VersionStatusCopy
  remote: boolean
  restarting: boolean
  sha?: string | null
  target: UpdateTarget
  updateAvailable?: boolean
  version?: string | null
}

export interface VersionStatusResult {
  detail?: string
  hasUpdate: boolean
  label: string
  tooltip?: string
  unknown: boolean
}

export function resolveVersionStatus({
  applyMessage,
  applying,
  behind = 0,
  branch,
  copy,
  remote,
  restarting,
  sha = null,
  target,
  updateAvailable,
  version = null
}: VersionStatusInput): VersionStatusResult {
  const isClientTarget = target === 'client'
  const isBusy = applying || restarting
  const isUpdatePending = behind > 0 || Boolean(updateAvailable)

  const identifiedName = version ?? (isClientTarget ? sha : null) ?? copy.unknown

  const baseLabel = !isClientTarget
    ? copy.backendLabel(identifiedName)
    : remote
      ? copy.clientLabel(identifiedName)
      : (version && `v${version}`) || identifiedName

  const statusHint = isBusy ? '' : behind > 0 ? ` (+${behind})` : isUpdatePending ? ` (${copy.update})` : ''

  const tooltipElements = [
    isBusy && (applyMessage || copy.updateInProgress),
    !isBusy && behind > 0 && copy.commitsBehind(behind, (isClientTarget ? branch : 'main') || '...'),
    !isBusy && behind <= 0 && isUpdatePending && copy.update,
    version && (isClientTarget ? copy.desktopVersion(version) : copy.backendVersion(version)),
    isClientTarget && sha && copy.commit(sha),
    isClientTarget && branch && copy.branch(branch)
  ]
    .filter(Boolean)
    .join(' · ')

  return {
    detail: isClientTarget && version && sha && !isBusy && !remote ? sha : undefined,
    hasUpdate: !isBusy && isUpdatePending,
    label: isBusy ? `${baseLabel} · ${restarting ? copy.restart : copy.update}` : `${baseLabel}${statusHint}`,
    tooltip: tooltipElements || undefined,
    unknown: !version && !(isClientTarget && sha)
  }
}
