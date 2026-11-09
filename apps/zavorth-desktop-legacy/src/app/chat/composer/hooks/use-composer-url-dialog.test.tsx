import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useComposerUrlDialog } from './use-composer-url-dialog'

vi.mock('@/lib/haptics', () => ({ triggerHaptic: () => {} }))

describe('useComposerUrlDialog Hook', () => {
  it('formats raw URL input into @url: directive chip when host handler is omitted', () => {
    const textInsertionSpy = vi.fn()
    const { result } = renderHook(() => useComposerUrlDialog({ insertText: textInsertionSpy }))

    act(() => result.current.setUrlValue('  https://docs.zavorth.internal/api  '))
    act(() => result.current.submitUrl())

    expect(textInsertionSpy).toHaveBeenCalledWith('@url:https://docs.zavorth.internal/api')
  })

  it('delegates URL submission to onAddUrl handler and dismisses modal dialog on success', () => {
    const textInsertionSpy = vi.fn()
    const addUrlHandlerSpy = vi.fn()
    const { result } = renderHook(() =>
      useComposerUrlDialog({ insertText: textInsertionSpy, onAddUrl: addUrlHandlerSpy })
    )

    act(() => {
      result.current.openUrlDialog()
      result.current.setUrlValue(' https://docs.zavorth.internal/api ')
    })
    act(() => result.current.submitUrl())

    expect(addUrlHandlerSpy).toHaveBeenCalledWith('https://docs.zavorth.internal/api')
    expect(textInsertionSpy).not.toHaveBeenCalled()
    expect(result.current.urlValue).toBe('')
    expect(result.current.urlOpen).toBe(false)
  })

  it('rejects blank or whitespace-only inputs without executing callbacks', () => {
    const textInsertionSpy = vi.fn()
    const addUrlHandlerSpy = vi.fn()
    const { result } = renderHook(() =>
      useComposerUrlDialog({ insertText: textInsertionSpy, onAddUrl: addUrlHandlerSpy })
    )

    act(() => result.current.setUrlValue('   '))
    act(() => result.current.submitUrl())

    expect(textInsertionSpy).not.toHaveBeenCalled()
    expect(addUrlHandlerSpy).not.toHaveBeenCalled()
  })
})
