import { useEffect, useRef, useState } from 'react'
import { triggerHaptic } from '@/lib/haptics'

export interface UseComposerUrlDialogOptions {
  readonly insertText: (text: string) => void
  readonly onAddUrl?: (url: string) => void
}

export function useComposerUrlDialog({ insertText, onAddUrl }: UseComposerUrlDialogOptions) {
  const urlInputRef = useRef<HTMLInputElement | null>(null)
  const [urlOpen, setUrlOpen] = useState(false)
  const [urlValue, setUrlValue] = useState('')

  useEffect(() => {
    if (urlOpen) {
      window.requestAnimationFrame(() => urlInputRef.current?.focus({ preventScroll: true }))
    }
  }, [urlOpen])

  const openUrlDialog = () => {
    triggerHaptic('open')
    setUrlOpen(true)
  }

  const submitUrl = () => {
    const sanitizedUrl = urlValue.trim()
    if (!sanitizedUrl) {
      return
    }

    if (onAddUrl) {
      onAddUrl(sanitizedUrl)
    } else {
      insertText(`@url:${sanitizedUrl}`)
    }

    triggerHaptic('success')
    setUrlValue('')
    setUrlOpen(false)
  }

  return {
    openUrlDialog,
    setUrlOpen,
    setUrlValue,
    submitUrl,
    urlInputRef,
    urlOpen,
    urlValue
  }
}
