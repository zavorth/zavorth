import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { LiveStepTracker, type PlanStep } from './LiveStepTracker'

afterEach(() => {
  cleanup()
})

describe('LiveStepTracker', () => {
  const sampleSteps: PlanStep[] = [
    { id: '1', label: 'Analyze context', status: 'completed' },
    { id: '2', label: 'Inspect workspace structure', status: 'running', detail: 'Scanning src/app' },
    { id: '3', label: 'Generate solution', status: 'pending' },
    { id: '4', label: 'Verify typecheck', status: 'pending' }
  ]

  it('renders nothing when steps list is empty', () => {
    const { container } = render(<LiveStepTracker steps={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders progress, counts, and step items accurately', () => {
    render(<LiveStepTracker steps={sampleSteps} title="Task Execution" />)

    expect(screen.getByText('Task Execution')).toBeDefined()
    expect(screen.getByText('1/4 (25%)')).toBeDefined()
    expect(screen.getByText('Analyze context')).toBeDefined()
    expect(screen.getByText('Inspect workspace structure')).toBeDefined()
    expect(screen.getByText('Scanning src/app')).toBeDefined()
    expect(screen.getByText('Generate solution')).toBeDefined()
  })

  it('toggles expansion when header is clicked', () => {
    render(<LiveStepTracker initiallyExpanded={true} steps={sampleSteps} />)

    const toggleButton = screen.getByRole('button')
    expect(toggleButton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('list')).toBeDefined()

    fireEvent.click(toggleButton)
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('list')).toBeNull()

    fireEvent.click(toggleButton)
    expect(toggleButton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('list')).toBeDefined()
  })

  it('displays 100% when all steps are completed', () => {
    const completedSteps: PlanStep[] = [
      { id: '1', label: 'Step 1', status: 'completed' },
      { id: '2', label: 'Step 2', status: 'completed' }
    ]
    render(<LiveStepTracker steps={completedSteps} />)
    expect(screen.getByText('2/2 (100%)')).toBeDefined()
  })
})
