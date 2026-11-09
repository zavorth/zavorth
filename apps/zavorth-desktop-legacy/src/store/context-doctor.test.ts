import { beforeEach, describe, expect, it } from 'vitest'

import {
  $doctorReportModalState,
  $sessionDoctorReports,
  autoOptimizeContext,
  closeDoctorReport,
  diagnoseSessionContext,
  openDoctorReport
} from './context-doctor'

describe('context-doctor store', () => {
  beforeEach(() => {
    $sessionDoctorReports.set({})
    $doctorReportModalState.set({
      isOpen: false,
      report: null,
      isSkillDoctorOnly: false
    })
  })

  it('diagnoses context health and detects unused skills and token drain', () => {
    const report = diagnoseSessionContext('sess-test-1', {
      estimatedTotalTokens: 50_000,
      activeSkills: ['skill-a', 'skill-b', 'skill-c'],
      invokedSkills: ['skill-a']
    })

    expect(report.sessionId).toBe('sess-test-1')
    expect(report.healthScore).toBeGreaterThan(0)
    expect(report.healthScore).toBeLessThanOrEqual(100)
    expect(report.unusedSkillsCount).toBe(2)
    expect(report.issues.length).toBeGreaterThan(0)
    expect(report.optimizationSavings).toBeGreaterThan(0)
    expect(report.applied).toBe(false)
  })

  it('runs skill-specific diagnosis when checkSkillsOnly is set', () => {
    const report = diagnoseSessionContext('sess-test-2', {
      checkSkillsOnly: true,
      activeSkills: ['tool-1', 'tool-2', 'tool-3', 'tool-4', 'tool-5'],
      invokedSkills: ['tool-1']
    })

    expect(report.unusedSkillsCount).toBe(4)
    const unusedSkillIssue = report.issues.find(i => i.type === 'unused_skill')
    expect(unusedSkillIssue).toBeDefined()
    expect(unusedSkillIssue?.severity).toBe('high')
  })

  it('optimizes context automatically and updates report', () => {
    const initialReport = diagnoseSessionContext('sess-test-3')
    expect(initialReport.applied).toBe(false)

    const optimized = autoOptimizeContext('sess-test-3')
    expect(optimized.applied).toBe(true)
    expect(optimized.healthScore).toBe(98)
    expect(optimized.unusedSkillsCount).toBe(0)
    expect(optimized.staticInstructionTokens).toBeLessThan(initialReport.staticInstructionTokens)
  })

  it('controls modal open and close state cleanly', () => {
    const report = diagnoseSessionContext('sess-test-4')
    openDoctorReport(report, true)

    expect($doctorReportModalState.get().isOpen).toBe(true)
    expect($doctorReportModalState.get().isSkillDoctorOnly).toBe(true)
    expect($doctorReportModalState.get().report?.sessionId).toBe('sess-test-4')

    closeDoctorReport()
    expect($doctorReportModalState.get().isOpen).toBe(false)
    expect($doctorReportModalState.get().report).toBeNull()
  })
})
