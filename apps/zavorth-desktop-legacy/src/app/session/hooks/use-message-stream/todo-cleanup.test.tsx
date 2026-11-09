import { act, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TodoItem } from '@/lib/todos'
import { $todosBySession, clearSessionTodos, setSessionTodos } from '@/store/todos'

import { type MessageStreamHarness, renderMessageStream } from './test-harness'

const TARGET_SESSION_ID = 'session-1'
const createTodoItem = (id: string, status: TodoItem['status']): TodoItem => ({ content: `task ${id}`, id, status })

let harness: MessageStreamHarness

function mountStream(): void {
  harness = renderMessageStream(TARGET_SESSION_ID)
}

const emitCompleteEvent = () =>
  act(() => harness.handleEvent({ payload: { text: 'done' }, session_id: TARGET_SESSION_ID, type: 'message.complete' }))

describe('Session Message Stream: task todo cleanup at turn completion', () => {
  beforeEach(() => {
    clearSessionTodos(TARGET_SESSION_ID)
  })

  afterEach(() => {
    cleanup()
    clearSessionTodos(TARGET_SESSION_ID)
    vi.restoreAllMocks()
  })

  it('drops in-progress task list when message turn finishes', () => {
    mountStream()
    setSessionTodos(TARGET_SESSION_ID, [createTodoItem('a', 'completed'), createTodoItem('b', 'in_progress')])

    emitCompleteEvent()

    expect($todosBySession.get()[TARGET_SESSION_ID]).toBeUndefined()
  })

  it('preserves fully completed tasks upon turn conclusion for user review', () => {
    mountStream()
    setSessionTodos(TARGET_SESSION_ID, [createTodoItem('a', 'completed')])

    emitCompleteEvent()

    expect($todosBySession.get()[TARGET_SESSION_ID]).toHaveLength(1)
  })

  it('discards unfinished tasks when an error event interrupts stream', () => {
    mountStream()
    setSessionTodos(TARGET_SESSION_ID, [createTodoItem('a', 'in_progress')])

    act(() => harness.handleEvent({ payload: { message: 'boom' }, session_id: TARGET_SESSION_ID, type: 'error' }))

    expect($todosBySession.get()[TARGET_SESSION_ID]).toBeUndefined()
  })

  it('hydrates todo snapshot immediately upon todo.updated event', () => {
    mountStream()

    act(() =>
      harness.handleEvent({
        payload: { revision: 3, todos: [createTodoItem('live', 'in_progress')] },
        session_id: TARGET_SESSION_ID,
        type: 'todo.updated'
      })
    )

    expect($todosBySession.get()[TARGET_SESSION_ID]?.[0]?.id).toBe('live')
  })
})

describe('Session Message Stream: todo tool wire naming', () => {
  afterEach(() => {
    cleanup()
    clearSessionTodos(TARGET_SESSION_ID)
  })

  it('updates session todo state from tool.complete events with todo_list identifier', () => {
    mountStream()

    act(() =>
      harness.handleEvent({
        payload: {
          args: {},
          name: 'todo_list',
          result: { revision: 2, todos: [createTodoItem('wire', 'in_progress')] },
          tool_id: 'c1'
        },
        session_id: TARGET_SESSION_ID,
        type: 'tool.complete'
      })
    )

    expect($todosBySession.get()[TARGET_SESSION_ID]?.[0]?.id).toBe('wire')
  })
})
