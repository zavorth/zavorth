import { translateNow } from '@/i18n'
import { summarizeShellCommand } from '@/lib/summarize-command'
import { firstStringField } from '@/lib/text'
import { extractToolErrorMessage } from '@/lib/tool-result-summary'

import { fileEditBasename, isFileEditTool, parseMaybeObject } from './fallback-model'
import { skillActivityTitle } from './skill-activity'

export interface ToolCallLike {
  args?: unknown
  completedAt?: number
  isError?: boolean
  result?: unknown
  toolCallId?: string
  toolName: string
}

export function isToolCallPart<T extends { type: string }>(part: T): part is Extract<T, { type: 'tool-call' }> {
  return part.type === 'tool-call'
}

type RunCategory = 'delegate' | 'edit' | 'explore' | 'other' | 'run'

const CATEGORY_ORDER: readonly RunCategory[] = ['edit', 'explore', 'run', 'delegate', 'other']

const CATEGORY_COPY: Record<RunCategory, { noun: [string, string]; past: string; present: string }> = {
  delegate: { noun: ['task', 'tasks'], past: 'Delegated', present: 'Delegating' },
  edit: { noun: ['file', 'files'], past: 'Edited', present: 'Editing' },
  explore: { noun: ['file', 'files'], past: 'Explored', present: 'Exploring' },
  other: { noun: ['tool', 'tools'], past: 'Used', present: 'Using' },
  run: { noun: ['command', 'commands'], past: 'Ran', present: 'Running' }
}

const EXPLORE_TOOLS = new Set([
  'list_files',
  'read_file',
  'search_files',
  'session_search_recall',
  'vision_analyze',
  'web_extract',
  'web_search'
])

function classifyToolCategory(toolName: string): RunCategory {
  if (isFileEditTool(toolName)) {
    return 'edit'
  }

  if (toolName === 'terminal' || toolName === 'execute_code') {
    return 'run'
  }

  if (toolName === 'delegate_task') {
    return 'delegate'
  }

  if (EXPLORE_TOOLS.has(toolName) || toolName.startsWith('browser_')) {
    return 'explore'
  }

  return 'other'
}

function isCallPending(tool: ToolCallLike): boolean {
  return tool.result === undefined && tool.completedAt === undefined
}

export function toolPresentVerb(toolName: string): string {
  if (toolName === 'skill_view') {
    return translateNow('assistant.tool.skillActivity.loading')
  }

  return CATEGORY_COPY[classifyToolCategory(toolName)].present
}

function resolveToolTarget(tool: ToolCallLike): string {
  const args = parseMaybeObject(tool.args)

  if (classifyToolCategory(tool.toolName) === 'run') {
    return summarizeShellCommand(firstStringField(args, ['command', 'code']))
  }

  const path = firstStringField(args, ['path', 'file', 'filepath'])
  return path ? fileEditBasename(path) : firstStringField(args, ['query', 'url'])
}

function buildCategoryClause(category: RunCategory, tools: ToolCallLike[], live: boolean): string {
  const copy = CATEGORY_COPY[category]
  const verb = live ? copy.present : copy.past
  const target = tools.length === 1 ? resolveToolTarget(tools[0]) : ''

  if (target && (live || category !== 'run')) {
    return `${verb} ${target}`
  }

  return `${verb} ${tools.length} ${copy.noun[tools.length === 1 ? 0 : 1]}`
}

function lowerInitialChar(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

export function summarizeToolRun(tools: readonly ToolCallLike[], live: boolean): string {
  const narratingCall = live ? (tools.find(isCallPending) ?? tools.at(-1)) : undefined
  const liveCategory = narratingCall ? classifyToolCategory(narratingCall.toolName) : null

  const groupedByCategory = new Map<RunCategory, ToolCallLike[]>()
  const skillClauses: string[] = []

  for (const tool of tools) {
    const skillTitle = skillActivityTitle(tool, live)
    if (skillTitle) {
      skillClauses.push(skillTitle)
      continue
    }

    const category = classifyToolCategory(tool.toolName)
    const existing = groupedByCategory.get(category)
    if (existing) {
      existing.push(tool)
    } else {
      groupedByCategory.set(category, [tool])
    }
  }

  const categoryClauses = CATEGORY_ORDER.flatMap(category => {
    const group = groupedByCategory.get(category)
    return group ? [buildCategoryClause(category, group, category === liveCategory)] : []
  })

  const failureCount = tools.filter(tool => {
    const result = parseMaybeObject(tool.result)
    return (
      result.success !== true &&
      result.ok !== true &&
      Boolean(tool.isError || result.success === false || result.ok === false || extractToolErrorMessage(tool.result))
    )
  }).length

  if (failureCount > 0) {
    categoryClauses.push(translateNow('assistant.tool.failedCalls', failureCount))
  }

  return [...skillClauses, ...categoryClauses]
    .map((text, index) => (index === 0 ? text : lowerInitialChar(text)))
    .join(', ')
}
