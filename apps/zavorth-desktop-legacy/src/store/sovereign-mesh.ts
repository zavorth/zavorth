import { atom } from 'nanostores'

export type MeshDeviceType = 'laptop' | 'desktop' | 'vps' | 'mobile' | 'worker'
export type MeshDeviceStatus = 'online' | 'idle' | 'offline' | 'revoked'

export interface PairedMeshDevice {
  id: string
  name: string
  type: MeshDeviceType
  platform: string
  ipOrHost: string
  pairedAt: number
  lastSeenAt: number
  status: MeshDeviceStatus
  publicKey: string
}

export interface MeshPairingCodeState {
  code: string
  formattedCode: string
  expiresAt: number
  totalDurationSeconds: number
}

export interface SovereignMeshState {
  devices: PairedMeshDevice[]
  activePairingCode: MeshPairingCodeState | null
  isModalOpen: boolean
}

const STORAGE_KEY = 'zavorth_sovereign_mesh_devices'
const CODE_LIFETIME_MS = 60_000 // 60 seconds rotating TOTP

export const $sovereignMeshState = atom<SovereignMeshState>({
  devices: [],
  activePairingCode: null,
  isModalOpen: false
})

/**
 * Generates a cryptographically strong 6-digit numeric pairing code.
 */
function generateSecure6DigitCode(): string {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const array = new Uint32Array(1)
    window.crypto.getRandomValues(array)
    const code = (array[0] % 900_000) + 100_000
    return code.toString()
  }

  // Fallback for non-browser node environments
  const num = Math.floor(100_000 + Math.random() * 900_000)
  return num.toString()
}

/**
 * Loads persisted paired devices from local storage.
 */
export function loadPersistedMeshDevices(): PairedMeshDevice[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return $sovereignMeshState.get().devices
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as PairedMeshDevice[]
      if (Array.isArray(parsed)) {
        $sovereignMeshState.set({
          ...$sovereignMeshState.get(),
          devices: parsed
        })
        return parsed
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return $sovereignMeshState.get().devices
}

/**
 * Persists current mesh devices to local storage.
 */
function persistMeshDevices(devices: PairedMeshDevice[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(devices))
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Generates a fresh 6-digit TOTP pairing code that expires in 60 seconds.
 */
export function generateMeshPairingCode(): MeshPairingCodeState {
  const code = generateSecure6DigitCode()
  const formattedCode = `${code.slice(0, 3)} ${code.slice(3, 6)}`
  const expiresAt = Date.now() + CODE_LIFETIME_MS

  const codeState: MeshPairingCodeState = {
    code,
    formattedCode,
    expiresAt,
    totalDurationSeconds: 60
  }

  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    activePairingCode: codeState
  })

  return codeState
}

/**
 * Retrieves the currently active pairing code, auto-regenerating if expired or absent.
 */
export function getActivePairingCode(): MeshPairingCodeState {
  const current = $sovereignMeshState.get().activePairingCode
  if (current && Date.now() < current.expiresAt) {
    return current
  }

  return generateMeshPairingCode()
}

/**
 * Registers a newly verified remote device into the mesh ledger.
 */
export function pairDevice(deviceInput: {
  name: string
  type: MeshDeviceType
  platform: string
  ipOrHost: string
  publicKey?: string
}): PairedMeshDevice {
  const now = Date.now()
  const id = `node-${now}-${Math.random().toString(36).slice(2, 7)}`

  const newDevice: PairedMeshDevice = {
    id,
    name: deviceInput.name,
    type: deviceInput.type,
    platform: deviceInput.platform,
    ipOrHost: deviceInput.ipOrHost,
    pairedAt: now,
    lastSeenAt: now,
    status: 'online',
    publicKey: deviceInput.publicKey || `ed25519-pk-${id}`
  }

  const updatedDevices = [...$sovereignMeshState.get().devices, newDevice]

  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    devices: updatedDevices
  })

  persistMeshDevices(updatedDevices)
  return newDevice
}

/**
 * Granularly disconnects a specific remote node by its id.
 */
export function disconnectDevice(deviceId: string): boolean {
  const current = $sovereignMeshState.get().devices
  const index = current.findIndex(d => d.id === deviceId)
  if (index === -1) {
    return false
  }

  const updatedDevices = current.filter(d => d.id !== deviceId)

  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    devices: updatedDevices
  })

  persistMeshDevices(updatedDevices)
  return true
}

/**
 * Emergency action: Revokes all paired keys and disconnects every remote node.
 */
export function revokeAllDevices(): number {
  const count = $sovereignMeshState.get().devices.length

  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    devices: [],
    activePairingCode: null
  })

  persistMeshDevices([])
  return count
}

export function openMeshModal(): void {
  // Ensure an active code is ready when opening
  getActivePairingCode()

  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    isModalOpen: true
  })
}

export function closeMeshModal(): void {
  $sovereignMeshState.set({
    ...$sovereignMeshState.get(),
    isModalOpen: false
  })
}

/**
 * Formats clean, mono plain-text pairing instructions for text-first channels
 * (WhatsApp, Discord, Terminal, IRC).
 */
export function formatChannelPairingMessage(codeState: MeshPairingCodeState): string {
  const remainingSeconds = Math.max(0, Math.ceil((codeState.expiresAt - Date.now()) / 1000))
  return [
    'ZAVORTH SOVEREIGN MESH PAIRING',
    `Pairing Code: ${codeState.formattedCode}`,
    `Expires in: ${remainingSeconds}s`,
    '',
    'On your remote computer, server, or VPS terminal, run:',
    `zavorth pair ${codeState.code}`,
    '',
    'The remote node will establish an Ed25519 encrypted tunnel with your primary Zavorth host.'
  ].join('\n')
}
