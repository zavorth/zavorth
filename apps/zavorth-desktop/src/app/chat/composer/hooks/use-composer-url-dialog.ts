import { useEffect, useRef, useState } from 'react'

import { triggerHaptic } from '@/lib/haptics'

interface UseComposerUrlDialogOptions {
  insertText: (text: string) => void
  onAddUrl?: (url: string) => void
}

export function useComposerUrlDialog({ insertText, onAddUrl }: UseComposerUrlDialogOptions) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [isUrlModalOpen, setIsUrlModalOpen] = useState(false)
  const [inputUrlValue, setInputUrlValue] = useState('')

  useEffect(() => {
    if (isUrlModalOpen) {
      window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
    }
  }, [isUrlModalOpen])

  const openUrlDialog = () => {
    triggerHaptic('open')
    setIsUrlModalOpen(true)
  }

  const submitUrl = () => {
    const sanitizedUrl = inputUrlValue.trim()
    if (!sanitizedUrl) {
      return
    }

    if (onAddUrl) {
      onAddUrl(sanitizedUrl)
    } else {
      insertText(`@url:${sanitizedUrl}`)
    }

    triggerHaptic('success')
    setInputUrlValue('')
    setIsUrlModalOpen(false)
  }

  return {
    openUrlDialog,
    setUrlOpen: setIsUrlModalOpen,
    setUrlValue: setInputUrlValue,
    submitUrl,
    urlInputRef: inputRef,
    urlOpen: isUrlModalOpen,
    urlValue: inputUrlValue
  }
}
