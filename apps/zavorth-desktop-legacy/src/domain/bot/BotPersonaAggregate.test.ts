import { describe, expect, it } from 'vitest'
import { BotPersonaAggregate } from './BotPersonaAggregate'
import { BotSynthesisIntentSchema } from './BotSynthesisIntent'

describe('BotPersonaAggregate', () => {
  it('creates a valid persona aggregate from input', () => {
    const aggregate = BotPersonaAggregate.create({
      id: 'sec-auditor',
      name: 'Security Auditor',
      role: 'Code vulnerability and dependency inspector',
      systemPrompt: 'Inspect code for vulnerabilities and CVEs.',
      allowedTools: ['read_file', 'grep_search']
    })

    expect(aggregate.id).toBe('sec-auditor')
    expect(aggregate.name).toBe('Security Auditor')
    expect(aggregate.role).toBe('Code vulnerability and dependency inspector')
    expect(aggregate.hasTool('read_file')).toBe(true)
    expect(aggregate.hasTool('write_file')).toBe(false)
    expect(aggregate.isolationMode).toBe('direct')
  })

  it('toggles tools dynamically and keeps state consistent', () => {
    const aggregate = BotPersonaAggregate.create({
      id: 'tester',
      name: 'Tester Bot',
      role: 'Automated test engineer',
      systemPrompt: 'Run and verify tests.',
      allowedTools: ['read_file']
    })

    const added = aggregate.toggleTool('run_command')
    expect(added).toBe(true)
    expect(aggregate.hasTool('run_command')).toBe(true)

    const removed = aggregate.toggleTool('run_command')
    expect(removed).toBe(false)
    expect(aggregate.hasTool('run_command')).toBe(false)
  })

  it('compiles posture directives and combines with system prompt', () => {
    const aggregate = BotPersonaAggregate.create({
      id: 'architect',
      name: 'System Architect',
      role: 'Software architectural design and DDD review',
      systemPrompt: 'Design sovereign software architectures.',
      posture: {
        rigor: 0.9,
        verbosity: 0.3
      }
    })

    const postureText = aggregate.compilePostureDirectives()
    expect(postureText).toContain('Behavioral Posture Guidelines')
    expect(postureText).toContain('rigor: 90% (High affinity)')
    expect(postureText).toContain('verbosity: 30% (Low affinity)')

    const fullPrompt = aggregate.compileFullPrompt()
    expect(fullPrompt).toContain('Design sovereign software architectures.')
    expect(fullPrompt).toContain('Behavioral Posture Guidelines')
  })

  it('validates synthesis intent schema fail-closed', () => {
    const valid = BotSynthesisIntentSchema.safeParse({
      userIntent: 'A python async expert specialized in database queries'
    })
    expect(valid.success).toBe(true)

    const invalid = BotSynthesisIntentSchema.safeParse({
      userIntent: 'ab' // too short
    })
    expect(invalid.success).toBe(false)
  })
})
