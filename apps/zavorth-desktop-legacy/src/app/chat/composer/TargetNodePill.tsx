import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Check, ChevronDown, Cpu, Monitor, Network, SlidersHorizontal, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $activeExecutionTarget,
  $autoOffloadEnabled,
  $batteryTelemetry,
  getExecutionTargetDevice,
  getExecutionTargetLabel,
  isOffloadingActive,
  setExecutionTarget
} from '@/store/hardware-offloading'
import { $activeInputMods, $customInputMods, BUILTIN_INPUT_MODS, toggleModEnabled } from '@/store/input-mods'
import { $sovereignMeshState, openMeshModal } from '@/store/sovereign-mesh'

export const TargetNodePill: FC = () => {
  const activeTarget = useStore($activeExecutionTarget)
  const meshState = useStore($sovereignMeshState)
  const battery = useStore($batteryTelemetry)
  const autoOffload = useStore($autoOffloadEnabled)
  const activeMods = useStore($activeInputMods)
  const customMods = useStore($customInputMods)

  const [isOpen, setIsOpen] = useState(false)

  const isOffloading = isOffloadingActive()
  const activeDevice = getExecutionTargetDevice(activeTarget)
  const targetLabel = getExecutionTargetLabel(activeTarget)

  return (
    <div className="relative inline-flex items-center">
      <Button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Target Execution Node"
        className={cn(
          'h-7 px-2.5 text-[0.6875rem] gap-1.5 rounded-full font-medium transition-all border',
          isOffloading
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            : battery.low
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-white/10 bg-white/5 text-muted-foreground hover:text-foreground hover:bg-white/10'
        )}
        onClick={() => setIsOpen(!isOpen)}
        size="sm"
        variant="ghost"
      >
        {isOffloading ? (
          <Cpu className="size-3 text-emerald-400" />
        ) : (
          <Monitor className="size-3 text-muted-foreground" />
        )}
        <span className="truncate max-w-[120px]">{targetLabel}</span>
        <ChevronDown className="size-3 opacity-60" />
      </Button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          <div className="absolute bottom-full mb-2 left-0 z-50 w-72 rounded-xl bg-[#14161d] border border-white/10 p-3 shadow-xl flex flex-col gap-3 text-foreground animate-in fade-in-0 zoom-in-95">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-[0.6875rem] uppercase font-semibold text-muted-foreground tracking-wider">
                Execution Target Node
              </span>
              <button
                className="text-[0.6875rem] text-emerald-400 hover:underline flex items-center gap-1"
                onClick={() => {
                  setIsOpen(false)
                  openMeshModal()
                }}
                type="button"
              >
                <Network className="size-3" />
                <span>Pair</span>
              </button>
            </div>

            {/* Target Options */}
            <div className="flex flex-col gap-1">
              <button
                className={cn(
                  'flex items-center justify-between p-2 rounded-lg text-xs transition-colors text-left',
                  activeTarget === 'local'
                    ? 'bg-emerald-500/20 text-emerald-200 font-medium'
                    : 'hover:bg-white/5 text-muted-foreground hover:text-foreground'
                )}
                onClick={() => {
                  setExecutionTarget('local')
                  setIsOpen(false)
                }}
                type="button"
              >
                <div className="flex items-center gap-2">
                  <Monitor className="size-3.5" />
                  <span>Local Host (This Machine)</span>
                </div>
                {activeTarget === 'local' && <Check className="size-3 text-emerald-400" />}
              </button>

              {meshState.devices.map(device => (
                <button
                  className={cn(
                    'flex items-center justify-between p-2 rounded-lg text-xs transition-colors text-left',
                    activeTarget === device.id
                      ? 'bg-emerald-500/20 text-emerald-200 font-medium'
                      : 'hover:bg-white/5 text-muted-foreground hover:text-foreground'
                  )}
                  key={device.id}
                  onClick={() => {
                    setExecutionTarget(device.id)
                    setIsOpen(false)
                  }}
                  type="button"
                >
                  <div className="flex items-center gap-2">
                    <Cpu className="size-3.5 text-emerald-400" />
                    <div className="flex flex-col">
                      <span className="truncate max-w-[170px]">{device.name}</span>
                      <span className="text-[0.625rem] text-muted-foreground">{device.platform}</span>
                    </div>
                  </div>
                  {activeTarget === device.id && <Check className="size-3 text-emerald-400" />}
                </button>
              ))}
            </div>

            {/* Battery & Telemetry Telemetry */}
            <div className="pt-2 border-t border-white/5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[0.6875rem]">
                <span className="text-muted-foreground">Battery Protection</span>
                <span
                  className={cn(
                    'font-mono tabular-nums font-medium',
                    battery.low ? 'text-amber-400' : 'text-emerald-400'
                  )}
                >
                  {Math.round(battery.level * 100)}% {battery.charging ? '(AC)' : ''}
                </span>
              </div>
              <label className="flex items-center gap-2 text-[0.6875rem] text-muted-foreground cursor-pointer">
                <input
                  checked={autoOffload}
                  className="rounded border-white/10 bg-white/5 text-emerald-500 focus:ring-0"
                  onChange={e => $autoOffloadEnabled.set(e.target.checked)}
                  type="checkbox"
                />
                <span>Auto-offload when battery is low (&lt;20%)</span>
              </label>
            </div>

            {/* Input Mods Overview */}
            <div className="pt-2 border-t border-white/5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[0.6875rem]">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <SlidersHorizontal className="size-3" />
                  <span>Input Pipeline Mods</span>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                {[...BUILTIN_INPUT_MODS, ...customMods].map(mod => (
                  <label
                    className="flex items-center justify-between text-[0.6875rem] text-muted-foreground hover:text-foreground cursor-pointer py-0.5"
                    key={mod.id}
                  >
                    <span className="truncate max-w-[12rem]">{mod.label || mod.name}</span>
                    <input
                      checked={Boolean(activeMods[mod.id])}
                      className="rounded border-white/10 bg-white/5 text-emerald-500 focus:ring-0"
                      onChange={() => toggleModEnabled(mod.id)}
                      type="checkbox"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
