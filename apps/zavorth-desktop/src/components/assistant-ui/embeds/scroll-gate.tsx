'use client'

import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

export function ScrollGate() {
  const [isModifierActive, setIsModifierActive] = useState(false)

  useEffect(() => {
    const handleKeyStatus = (event: KeyboardEvent) => {
      setIsModifierActive(event.metaKey || event.ctrlKey)
    }

    const resetModifier = () => {
      setIsModifierActive(false)
    }

    window.addEventListener('keydown', handleKeyStatus)
    window.addEventListener('keyup', handleKeyStatus)
    window.addEventListener('blur', resetModifier)

    return () => {
      window.removeEventListener('keydown', handleKeyStatus)
      window.removeEventListener('keyup', handleKeyStatus)
      window.removeEventListener('blur', resetModifier)
    }
  }, [])

  return (
    <div
      className={cn(
        'group/gate absolute inset-0',
        isModifierActive ? 'pointer-events-none' : 'pointer-events-auto'
      )}
    >
      <span className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-black/60 px-2 py-0.5 text-[0.625rem] font-medium text-white opacity-0 shadow-md backdrop-blur-md transition-opacity group-hover/embed:opacity-100">
        Hold ⌘/Ctrl to zoom
      </span>
    </div>
  )
}
