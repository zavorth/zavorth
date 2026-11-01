import { useStore } from '@nanostores/react'
import type { FC } from 'react'

import { Button } from '@/components/ui/button'
import { Check, Cpu, Monitor, Network } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $activeExecutionTarget,
  $autoOffloadEnabled,
  $batteryTelemetry,
  getExecutionTargetDevice,
  setExecutionTarget
} from '@/store/hardware-offloading'
import { $sovereignMeshState, openMeshModal } from '@/store/sovereign-mesh'

import { Pill, ToggleRow } from './primitives'

export const ExecutionNodeSettings: FC = () => {
  const activeTarget = useStore($activeExecutionTarget)
  const meshState = useStore($sovereignMeshState)
  const autoOffload = useStore($autoOffloadEnabled)

  return (
    <div className="flex flex-col gap-4 py-2">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold tracking-tight text-foreground">
          Compute Node & Remote Execution
        </h3>
        <p className="text-xs text-muted-foreground">
          Choose where agent bash commands, compilers, and tool operations execute. Run directly on this machine or distribute across paired VPS/remote nodes.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {/* Local Host Node */}
        <div
          className={cn(
            'relative flex cursor-pointer flex-col justify-between p-3.5 transition-all border rounded-xl',
            activeTarget === 'local'
              ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm'
              : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/[0.07]'
          )}
          onClick={() => setExecutionTarget('local')}
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className={cn(
                'flex size-8 items-center justify-center rounded-lg border',
                activeTarget === 'local'
                  ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-400'
                  : 'border-white/10 bg-white/5 text-muted-foreground'
              )}>
                <Monitor className="size-4" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-foreground">Local Host</span>
                <span className="text-[0.6875rem] text-muted-foreground">Direct host machine execution</span>
              </div>
            </div>
            {activeTarget === 'local' && (
              <Pill tone="emerald">
                <Check className="mr-1 size-3" />
                Active
              </Pill>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2 text-[0.6875rem] text-muted-foreground">
            <span>Platform: Native Host</span>
            <span className="text-emerald-400">Zero latency</span>
          </div>
        </div>

        {/* Remote / Paired Nodes */}
        {meshState.devices.map(device => {
          const isSelected = activeTarget === device.id
          const isOnline = device.status === 'online'

          return (
            <div
              className={cn(
                'relative flex cursor-pointer flex-col justify-between p-3.5 transition-all border rounded-xl',
                isSelected
                  ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm'
                  : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/[0.07]'
              )}
              key={device.id}
              onClick={() => isOnline && setExecutionTarget(device.id)}
              role="button"
              tabIndex={0}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className={cn(
                    'flex size-8 items-center justify-center rounded-lg border',
                    isSelected
                      ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-400'
                      : 'border-white/10 bg-white/5 text-muted-foreground'
                  )}>
                    <Cpu className="size-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-foreground">{device.name}</span>
                    <span className="text-[0.6875rem] text-muted-foreground truncate max-w-[150px]">
                      {device.ipOrHost}
                    </span>
                  </div>
                </div>
                {isSelected ? (
                  <Pill tone="emerald">
                    <Check className="mr-1 size-3" />
                    Active
                  </Pill>
                ) : (
                  <Pill tone={isOnline ? 'muted' : 'destructive'}>
                    {device.status}
                  </Pill>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2 text-[0.6875rem] text-muted-foreground">
                <span className="capitalize">{device.type} ({device.platform})</span>
                <span className={isOnline ? 'text-emerald-400' : 'text-amber-400'}>
                  {isOnline ? 'Ready for offload' : 'Unreachable'}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between pt-1">
        <Button
          className="gap-1.5 text-xs border border-white/10 bg-white/5 hover:bg-white/10"
          onClick={openMeshModal}
          size="sm"
          variant="outline"
        >
          <Network className="size-3.5 text-emerald-400" />
          Manage Mesh & Pair Remote VPS / Node
        </Button>
      </div>

      {/* Auto-offloading Preferences */}
      <div className="mt-2 border-t border-white/10 pt-3">
        <ToggleRow
          checked={autoOffload}
          description="Automatically offload heavy tasks (docker builds, compilers, test suites) to remote mesh nodes when available or when battery is below 20%."
          label="Adaptive Resource & Battery Offloading"
          onChange={val => $autoOffloadEnabled.set(val)}
        />
      </div>
    </div>
  )
}
