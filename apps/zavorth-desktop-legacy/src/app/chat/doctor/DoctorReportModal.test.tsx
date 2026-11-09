import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  closeDoctorReport,
  diagnoseSessionContext,
  openDoctorReport
} from '@/store/context-doctor'

import { DoctorReportModal } from './DoctorReportModal'

describe('DoctorReportModal', () => {
  beforeEach(() => {
    closeDoctorReport()
  })

  it('renders nothing when modal is closed', () => {
    const { container } = render(<DoctorReportModal />)
    expect(container.firstChild).toBeNull()
  })

  it('renders diagnostic report with metrics and issues when open', () => {
    const report = diagnoseSessionContext('sess-test-ui', {
      estimatedTotalTokens: 60_000,
      activeSkills: ['tool-a', 'tool-b', 'tool-c'],
      invokedSkills: ['tool-a']
    })

    openDoctorReport(report, false)

    render(<DoctorReportModal />)

    expect(screen.getByText('Context & Rules Health Doctor')).toBeDefined()
    expect(screen.getByText('Context Health Score')).toBeDefined()
    expect(screen.getByText('Potential Gain')).toBeDefined()
    expect(screen.getByText('Optimize Automatically')).toBeDefined()
  })

  it('triggers auto optimization when button is clicked', () => {
    const report = diagnoseSessionContext('sess-test-ui-2')
    openDoctorReport(report, false)

    render(<DoctorReportModal />)

    const optimizeBtn = screen.getByText('Optimize Automatically')
    fireEvent.click(optimizeBtn)

    expect(screen.getByText('Context Optimized')).toBeDefined()
  })
})
