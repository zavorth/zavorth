export interface AutomationCronJob {
  id: string
  name: string
  cronExpression: string
  profileKey: string
  prompt: string
  enabled: boolean
  lastRunAt?: number
  nextRunAt?: number
}
