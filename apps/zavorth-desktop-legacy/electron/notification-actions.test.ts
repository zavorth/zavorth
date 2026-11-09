import { describe, it, expect } from 'vitest'
import {
  resolveNotificationAction,
  NotificationActionResolver
} from './notification-actions'

const TEST_NOTIFICATION_ACTIONS = [
  { id: 'confirm', text: 'Confirm' },
  { id: 'dismiss', text: 'Dismiss' }
]

describe('Desktop Notification Action Resolution', () => {
  it('prioritizes structured action payload index over positional index argument', () => {
    expect(
      resolveNotificationAction(TEST_NOTIFICATION_ACTIONS, { actionIndex: 1 }, undefined)
    ).toEqual(TEST_NOTIFICATION_ACTIONS[1])

    expect(
      resolveNotificationAction(TEST_NOTIFICATION_ACTIONS, {}, 0)
    ).toEqual(TEST_NOTIFICATION_ACTIONS[0])

    expect(
      NotificationActionResolver.resolveFromList(TEST_NOTIFICATION_ACTIONS, { actionIndex: 1 }, 0)
    ).toEqual(TEST_NOTIFICATION_ACTIONS[1])
  })

  it('safely yields null when index is omitted or falls outside boundary', () => {
    expect(resolveNotificationAction(TEST_NOTIFICATION_ACTIONS, {}, undefined)).toBeNull()
    expect(resolveNotificationAction(TEST_NOTIFICATION_ACTIONS, { actionIndex: -1 }, undefined)).toBeNull()
    expect(resolveNotificationAction(TEST_NOTIFICATION_ACTIONS, { actionIndex: 5 }, undefined)).toBeNull()
  })
})
