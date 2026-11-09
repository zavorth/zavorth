import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { I18nProvider } from '@/i18n'
import { $previewTabs, closeRightRail } from '@/store/preview'

import { ComposerDirectiveActions } from './directive-actions'
import { refChipElement } from './rich-editor'

const desktopWindow = window as unknown as { zavorthDesktop?: Window['zavorthDesktop'] }

const openSessionMock = vi.fn()

vi.mock('@/app/open-session', () => ({
  openSession: (...args: unknown[]) => openSessionMock(...args)
}))

function createMountedEditorInstance(initialChips: { kind: string; value: string }[]) {
  const editorElement = document.createElement('div')
  editorElement.contentEditable = 'true'
  editorElement.append(...initialChips.map(chip => refChipElement(chip.kind, `\`${chip.value}\``)))
  document.body.append(editorElement)

  render(
    <I18nProvider configClient={null} initialLocale="en">
      <ComposerDirectiveActions editorRef={{ current: editorElement }} />
    </I18nProvider>
  )

  return editorElement
}

function queryChipsByKind(container: HTMLElement, kind: string) {
  return Array.from(container.querySelectorAll(`[data-ref-kind="${kind}"]`))
}

function simulatePointerOver(targetNode: Element) {
  fireEvent.pointerOver(targetNode, { bubbles: true })
}

function readActivePillDataValue(): string | null {
  return document.querySelector('[data-slot="composer-directive-action"]')?.getAttribute('data-value') ?? null
}

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  closeRightRail()
  delete desktopWindow.zavorthDesktop
  openSessionMock.mockReset()
  vi.useRealTimers()
})

describe('ComposerDirectiveActions Component', () => {
  it('displays corresponding floating action button when hovering an actionable chip', () => {
    const editor = createMountedEditorInstance([{ kind: 'url', value: 'https://example.com/docs' }])

    expect(readActivePillDataValue()).toBeNull()

    const urlChips = queryChipsByKind(editor, 'url')
    expect(urlChips.length).toBeGreaterThan(0)
    simulatePointerOver(urlChips[0]!)

    expect(readActivePillDataValue()).toBe('https://example.com/docs')
  })

  it('navigates in-app browser target without launching shell external application', async () => {
    const openExternalSpy = vi.fn().mockResolvedValue(undefined)
    desktopWindow.zavorthDesktop = { openExternal: openExternalSpy } as unknown as Window['zavorthDesktop']

    const editor = createMountedEditorInstance([{ kind: 'url', value: 'https://example.com/docs' }])

    simulatePointerOver(queryChipsByKind(editor, 'url')[0]!)
    fireEvent.click(screen.getByRole('button'))

    expect(openExternalSpy).not.toHaveBeenCalled()
    await vi.waitFor(() => expect($previewTabs.get().at(-1)?.target.url).toBe('https://example.com/docs'))
    expect(readActivePillDataValue()).toBeNull()
  })

  it('executes target action handler when clicking session directive', async () => {
    const editor = createMountedEditorInstance([{ kind: 'session', value: 'default/20260722_204335_d62c16' }])

    simulatePointerOver(queryChipsByKind(editor, 'session')[0]!)
    fireEvent.click(screen.getByRole('button'))

    await vi.waitFor(() =>
      expect(openSessionMock).toHaveBeenCalledWith('20260722_204335_d62c16', expect.any(Function), 'tab')
    )
  })

  it('maintains inert state when hovering unconfigured chip kinds', () => {
    const editor = createMountedEditorInstance([{ kind: 'file', value: 'src/main.tsx' }])

    simulatePointerOver(queryChipsByKind(editor, 'file')[0]!)
    expect(readActivePillDataValue()).toBeNull()
  })

  it('dynamically adapts active anchor position as pointer traverses between adjacent chips', () => {
    const editor = createMountedEditorInstance([
      { kind: 'url', value: 'https://first.example' },
      { kind: 'url', value: 'https://second.example' }
    ])

    const [firstChip, secondChip] = queryChipsByKind(editor, 'url')
    expect(firstChip).toBeDefined()
    expect(secondChip).toBeDefined()

    simulatePointerOver(firstChip!)
    expect(readActivePillDataValue()).toBe('https://first.example')

    simulatePointerOver(secondChip!)
    expect(readActivePillDataValue()).toBe('https://second.example')
  })

  it('keeps floating pill mounted during pointer traversal into the pill frame', () => {
    vi.useFakeTimers()

    const editor = createMountedEditorInstance([{ kind: 'url', value: 'https://example.com' }])
    const chip = queryChipsByKind(editor, 'url')[0]!

    simulatePointerOver(chip)
    fireEvent.pointerOut(chip, { relatedTarget: document.body })
    fireEvent.mouseEnter(screen.getByRole('button').parentElement!)
    vi.advanceTimersByTime(500)

    expect(readActivePillDataValue()).toBe('https://example.com')
  })

  it('preserves hover presence across traversal across diagonal pointer transitions', () => {
    vi.useFakeTimers()

    const editor = createMountedEditorInstance([{ kind: 'url', value: 'https://example.com' }])
    const chip = queryChipsByKind(editor, 'url')[0]!

    simulatePointerOver(chip)
    fireEvent.pointerOut(chip, { relatedTarget: null })

    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(readActivePillDataValue()).toBe('https://example.com')

    fireEvent.mouseEnter(screen.getByRole('button').parentElement!)
    act(() => {
      vi.advanceTimersByTime(500)
    })

    expect(readActivePillDataValue()).toBe('https://example.com')

    const button = screen.getByRole('button')
    fireEvent.pointerOut(button, { relatedTarget: button.firstElementChild })
    act(() => {
      vi.advanceTimersByTime(750)
    })
    expect(readActivePillDataValue()).toBe('https://example.com')
  })

  it('dismisses floating pill once pointer leaves hover boundaries completely', () => {
    vi.useFakeTimers()

    const editor = createMountedEditorInstance([{ kind: 'url', value: 'https://example.com' }])
    const chip = queryChipsByKind(editor, 'url')[0]!

    simulatePointerOver(chip)
    fireEvent.pointerOut(chip, { relatedTarget: null })
    fireEvent.mouseEnter(screen.getByRole('button').parentElement!)
    fireEvent.mouseLeave(screen.getByRole('button').parentElement!)
    act(() => {
      vi.advanceTimersByTime(300)
    })
    fireEvent.pointerOut(document.body, { relatedTarget: document.documentElement })
    act(() => {
      vi.advanceTimersByTime(200)
    })

    expect(readActivePillDataValue()).toBeNull()
  })

  it('binds listeners at document scope to support dynamically attached editors', () => {
    const editor = document.createElement('div')
    editor.contentEditable = 'true'
    editor.append(refChipElement('url', '`https://dynamic.example`'))

    render(
      <I18nProvider configClient={null} initialLocale="en">
        <ComposerDirectiveActions editorRef={{ current: editor }} />
      </I18nProvider>
    )

    document.body.append(editor)
    simulatePointerOver(editor.querySelector('[data-ref-kind="url"]')!)

    expect(readActivePillDataValue()).toBe('https://dynamic.example')
  })
})
