import { BLACK, MODE_DEFAULTS } from './constants'
import { clamp } from './geometry'
import type { Palette, Rgb } from './types'

let canvasColorProbeContext: CanvasRenderingContext2D | null = null

export function resolveRgb(colorString: string): Rgb {
  if (!canvasColorProbeContext) {
    const probeCanvas = document.createElement('canvas')
    probeCanvas.width = 1
    probeCanvas.height = 1
    canvasColorProbeContext = probeCanvas.getContext('2d', { willReadFrequently: true })
  }

  if (!canvasColorProbeContext) {
    return { b: 184, g: 163, r: 148 }
  }

  canvasColorProbeContext.clearRect(0, 0, 1, 1)
  canvasColorProbeContext.fillStyle = '#888888'
  canvasColorProbeContext.fillStyle = colorString
  canvasColorProbeContext.fillRect(0, 0, 1, 1)
  const pixelData = canvasColorProbeContext.getImageData(0, 0, 1, 1).data

  return { b: pixelData[2], g: pixelData[1], r: pixelData[0] }
}

export function rgba(c: Rgb, a: number): string {
  return `rgba(${c.r},${c.g},${c.b},${a})`
}

export function mixRgb(colorA: Rgb, colorB: Rgb, weight: number): Rgb {
  const fraction = clamp(weight, 0, 1)

  return {
    b: Math.round(colorA.b + (colorB.b - colorA.b) * fraction),
    g: Math.round(colorA.g + (colorB.g - colorA.g) * fraction),
    r: Math.round(colorA.r + (colorB.r - colorA.r) * fraction)
  }
}

export function darken(c: Rgb, amount: number): Rgb {
  return mixRgb(c, BLACK, amount)
}

export function luminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.114 * b) / 255
}

function rgbToHsl(c: Rgb): [number, number, number] {
  const r = c.r / 255
  const g = c.g / 255
  const b = c.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0

  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60
  }

  return [h, s, l]
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = l - c / 2

  const [r, g, b] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x]

  return { b: Math.round((b + m) * 255), g: Math.round((g + m) * 255), r: Math.round((r + m) * 255) }
}

function complementaryInk(c: Rgb): Rgb {
  const [h, s, l] = rgbToHsl(c)
  return hslToRgb(h + 165, Math.max(s, 0.5), clamp(l, 0.5, 0.7))
}

export function memoryInkFor(primary: Rgb, bg: Rgb): Rgb {
  return mixRgb(complementaryInk(primary), bg, 0.45)
}

export function computePalette(canvas: HTMLCanvasElement): Palette {
  const style = getComputedStyle(canvas)
  const fg = resolveRgb(style.color)
  const isDarkTheme = luminance(fg.r, fg.g, fg.b) > 0.55
  const base: Rgb = isDarkTheme ? { b: 255, g: 255, r: 255 } : { b: 0, g: 0, r: 0 }
  const primary = resolveRgb(style.getPropertyValue('--theme-primary').trim() || style.color)

  const bg = resolveRgb(
    style.getPropertyValue('--background').trim() ||
      style.getPropertyValue('--dt-background').trim() ||
      (isDarkTheme ? '#000' : '#fff')
  )

  return {
    bandInk: mixRgb(primary, base, isDarkTheme ? 0.3 : 0),
    base,
    bg,
    c: MODE_DEFAULTS[isDarkTheme ? 'dark' : 'light'],
    chipBg: isDarkTheme ? 'rgba(0,0,0,0.72)' : 'rgba(255,255,255,0.85)',
    darkTheme: isDarkTheme,
    inkInv: isDarkTheme ? 'rgba(0,0,0,1)' : 'rgba(255,255,255,1)',
    memoryInk: memoryInkFor(primary, bg),
    primary,
    skillInk: mixRgb(primary, base, isDarkTheme ? 0.12 : 0.18)
  }
}
