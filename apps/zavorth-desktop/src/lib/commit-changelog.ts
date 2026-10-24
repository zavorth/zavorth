import { capitalize } from '@/lib/text'

export type CommitGroupId = 'new' | 'fixed' | 'faster' | 'improved' | 'other'

export interface CommitGroup {
  id: CommitGroupId
  label: string
  items: string[]
}

export interface ParsedCommit {
  type: string | null
  scope: string | null
  breaking: boolean
  subject: string
}

export interface CommitChangelogInput {
  summary?: string
}

interface BuildOptions {
  maxGroups?: number
  maxPerGroup?: number
  maxTotal?: number
}

const METADATA_BY_GROUP: Record<CommitGroupId, { label: string; order: number }> = {
  new: { label: "What's new", order: 0 },
  fixed: { label: 'Fixed', order: 1 },
  faster: { label: 'Faster', order: 2 },
  improved: { label: 'Improved', order: 3 },
  other: { label: 'Other improvements', order: 4 }
}

const TYPE_MAPPINGS: Record<string, CommitGroupId> = {
  a11y: 'improved',
  bugfix: 'fixed',
  feat: 'new',
  feature: 'new',
  fix: 'fixed',
  hotfix: 'fixed',
  perf: 'faster',
  performance: 'faster',
  refactor: 'improved',
  revert: 'fixed',
  ui: 'improved',
  ux: 'improved'
}

const IGNORED_COMMIT_TYPES = new Set([
  'build',
  'chore',
  'ci',
  'dep',
  'deps',
  'doc',
  'docs',
  'lint',
  'release',
  'style',
  'test',
  'tests',
  'wip'
])

const DEFAULT_FALLBACK_GROUP: CommitGroup = {
  id: 'other',
  items: ['Improvements and fixes'],
  label: 'In this update'
}

const CONVENTIONAL_PATTERN = /^(?<type>[a-zA-Z][a-zA-Z0-9_-]*)(?:\((?<scope>[^)]+)\))?(?<bang>!)?:\s+(?<subject>.+)$/

export function parseCommitHeader(rawLine: string): ParsedCommit {
  const line = (rawLine ?? '').split(/\r?\n/, 1)[0].trim()

  if (!line) {
    return { breaking: false, scope: null, subject: '', type: null }
  }

  const match = CONVENTIONAL_PATTERN.exec(line)

  if (!match?.groups) {
    return { breaking: false, scope: null, subject: line, type: null }
  }

  return {
    breaking: Boolean(match.groups.bang),
    scope: match.groups.scope ?? null,
    subject: match.groups.subject.trim(),
    type: match.groups.type.toLowerCase()
  }
}

function normalizeCommitSubject(subject: string): string {
  const trimmed = subject
    .replace(/\s+/g, ' ')
    .replace(/[.;,\s]+$/, '')
    .trim()

  if (!trimmed) {
    return trimmed
  }

  return capitalize(trimmed)
}

export function buildCommitChangelog(
  commits: readonly CommitChangelogInput[] | undefined,
  options: BuildOptions = {}
): CommitGroup[] {
  const { maxGroups = 3, maxPerGroup = 4, maxTotal = 6 } = options
  const groupedBuckets = new Map<CommitGroupId, string[]>()
  const trackedSubjects = new Set<string>()
  let emittedCount = 0

  for (const item of commits ?? []) {
    if (emittedCount >= maxTotal) {
      break
    }

    const parsed = parseCommitHeader(item.summary ?? '')

    if (parsed.type && IGNORED_COMMIT_TYPES.has(parsed.type)) {
      continue
    }

    const groupId: CommitGroupId = parsed.type ? (TYPE_MAPPINGS[parsed.type] ?? 'other') : 'other'
    const subject = normalizeCommitSubject(parsed.subject)

    if (!subject) {
      continue
    }

    const deduplicationKey = subject.toLowerCase()

    if (trackedSubjects.has(deduplicationKey)) {
      continue
    }

    let bucket = groupedBuckets.get(groupId)
    if (!bucket) {
      bucket = []
      groupedBuckets.set(groupId, bucket)
    }

    if (bucket.length >= maxPerGroup) {
      continue
    }

    bucket.push(subject)
    trackedSubjects.add(deduplicationKey)
    emittedCount += 1
  }

  const finalGroups = Array.from(groupedBuckets.entries())
    .map(([id, items]) => ({
      id,
      items,
      label: METADATA_BY_GROUP[id].label,
      order: METADATA_BY_GROUP[id].order
    }))
    .sort((a, b) => a.order - b.order)
    .slice(0, maxGroups)
    .map(({ id, items, label }): CommitGroup => ({ id, items, label }))

  if (finalGroups.length === 0) {
    return [DEFAULT_FALLBACK_GROUP]
  }

  return finalGroups
}
