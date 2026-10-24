'use client'

import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

export function ScrollGate() {
  const [isActive, setIsActive] = useState(false)

  useEffect(() => {
    const handleSync = (event: KeyboardEvent) => setIsActive(event.metaKey || event.ctrlKey)
    const handleClear = () => setIsActive(false)

    window.addEventListener('keydown', handleSync)
    window.addEventListener('keyup', handleSync)
    window.addEventListener('blur', handleClear)

    return () => {
      window.removeEventListener('keydown', handleSync)
      window.removeEventListener('keyup', handleSync)
      window.removeEventListener('blur', handleClear)
    }
  }, [])

  return (
    <div className={cn('group/gate absolute inset-0', isActive ? 'pointer-events-none' : 'pointer-events-auto')}>
      <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[0.625rem] font-medium text-white opacity-0 transition-opacity group-hover/embed:opacity-100">
        Hold ⌘ to zoom
      </span>
    </div>
  )
}
