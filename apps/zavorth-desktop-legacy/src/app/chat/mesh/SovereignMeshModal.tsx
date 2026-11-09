import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Check, Copy, Cpu, Monitor, Network, RefreshCw, Trash2 } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $sovereignMeshState,
  closeMeshModal,
  disconnectDevice,
  generateMeshPairingCode,
  getActivePairingCode,
  revokeAllDevices
} from '@/store/sovereign-mesh'

export const SovereignMeshModal: FC = () => {
  const meshState = useStore($sovereignMeshState)
  const [copied, setCopied] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState(60)

  const activeCode = meshState.activePairingCode

  // Update countdown every second and auto-rotate code when expired
  useEffect(() => {
    if (!meshState.isModalOpen) {
      return
    }

    const interval = setInterval(() => {
      if (!activeCode) {
        getActivePairingCode()
        return
      }

      const diff = Math.max(0, Math.ceil((activeCode.expiresAt - Date.now()) / 1000))
      setRemainingSeconds(diff)

      if (diff <= 0) {
        generateMeshPairingCode()
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [meshState.isModalOpen, activeCode])

  if (!meshState.isModalOpen) {
    return null
  }

  const handleCopyCode = async () => {
    if (!activeCode) {
      return
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(activeCode.code)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // Ignore clipboard write failure
    }
  }

  const progressPercent = Math.max(0, Math.min(100, (remainingSeconds / 60) * 100))

  return (
    <Dialog onOpenChange={open => !open && closeMeshModal()} open={meshState.isModalOpen}>
      <DialogContent className="max-w-xl p-0 overflow-hidden bg-[#12141a] border-white/10 text-foreground">
        <DialogHeader className="p-5 pb-4 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Network className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-semibold tracking-tight text-foreground">
                Sovereign Mesh Hub
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Peer-to-peer authenticated clustering and distributed device federation
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 flex flex-col gap-5 max-h-[60vh] overflow-y-auto">
          {/* Active TOTP Pairing Banner */}
          <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Rotating Pairing Code (TOTP)</span>
              <div className="flex items-center gap-2">
                <span className="text-[0.6875rem] text-muted-foreground tabular-nums">
                  Expires in {remainingSeconds}s
                </span>
                <button
                  aria-label="Regenerate code"
                  className="text-muted-foreground hover:text-foreground transition-colors p-1"
                  onClick={() => generateMeshPairingCode()}
                  title="Generate new pairing code"
                  type="button"
                >
                  <RefreshCw className="size-3" />
                </button>
              </div>
            </div>

            {/* Countdown Progress Bar */}
            <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-1000 ease-linear"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Code Display & Copy */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 font-mono text-2xl font-bold tracking-widest text-emerald-300">
                <span>{activeCode?.formattedCode || '--- ---'}</span>
              </div>
              <Button
                aria-label="Copy Pairing Code"
                className={cn(
                  'h-8 px-3 text-xs gap-1.5 transition-all border',
                  copied
                    ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-white/5 hover:bg-white/10 text-foreground'
                )}
                onClick={handleCopyCode}
                size="sm"
                variant="outline"
              >
                {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </Button>
            </div>

            <p className="text-[0.6875rem] text-muted-foreground/80 leading-relaxed pt-1 border-t border-white/5">
              Run <code className="text-foreground bg-white/5 px-1 py-0.5 rounded">zavorth pair {activeCode?.code}</code> on your remote laptop, VPS, or server to join the mesh.
            </p>
          </div>

          {/* Connected Devices List */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[0.6875rem] uppercase tracking-wider font-semibold text-muted-foreground">
                Connected Nodes ({meshState.devices.length})
              </span>
            </div>

            {meshState.devices.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-white/10 text-center flex flex-col items-center justify-center gap-1.5 bg-white/[0.01]">
                <Cpu className="size-5 text-muted-foreground/50 mb-1" />
                <span className="text-xs font-medium text-muted-foreground">No Remote Devices Paired</span>
                <p className="text-[0.6875rem] text-muted-foreground/60 max-w-xs">
                  Generate a pairing code above and run the pairing command on your remote machines to cluster hardware.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {meshState.devices.map(device => (
                  <div
                    className="p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between gap-3"
                    key={device.id}
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-white/5 text-muted-foreground border border-white/5">
                        {device.type === 'vps' || device.type === 'worker' ? (
                          <Cpu className="size-4 text-emerald-400" />
                        ) : (
                          <Monitor className="size-4 text-foreground/80" />
                        )}
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">{device.name}</span>
                          <span
                            className={cn(
                              'px-1.5 py-0.2 rounded text-[0.625rem] font-medium uppercase tracking-wide',
                              device.status === 'online'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : device.status === 'idle'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-white/10 text-muted-foreground border border-white/10'
                            )}
                          >
                            {device.status}
                          </span>
                        </div>
                        <div className="text-[0.6875rem] text-muted-foreground">
                          {device.platform} | {device.ipOrHost}
                        </div>
                      </div>
                    </div>

                    <Button
                      aria-label={`Disconnect ${device.name}`}
                      className="h-7 px-2.5 text-xs text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/20"
                      onClick={() => disconnectDevice(device.id)}
                      size="sm"
                      variant="ghost"
                    >
                      Disconnect
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="p-4 px-5 border-t border-white/5 bg-white/[0.01] flex items-center justify-between gap-3">
          <Button
            aria-label="Revoke all devices"
            className="text-xs h-8 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 gap-1.5"
            disabled={meshState.devices.length === 0}
            onClick={() => revokeAllDevices()}
            variant="ghost"
          >
            <Trash2 className="size-3.5" />
            <span>Revoke All Devices</span>
          </Button>
          <Button
            className="text-xs h-8"
            onClick={closeMeshModal}
            variant="outline"
          >
            Dismiss
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
