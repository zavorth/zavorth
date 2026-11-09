const PROFILE_TAG_SATURATION = 68
const PROFILE_TAG_LIGHTNESS = 58

function computeStringHash(text: string): number {
  let hashVal = 0
  for (let idx = 0; idx < text.length; idx++) {
    hashVal = (hashVal * 31 + text.charCodeAt(idx)) >>> 0
  }
  return hashVal
}

export function profileColor(profileName: string | null | undefined): string | null {
  const normalizedKey = (profileName ?? '').trim()
  if (!normalizedKey || normalizedKey === 'default') {
    return null
  }

  const hueAngle = computeStringHash(normalizedKey) % 360
  return `hsl(${hueAngle} ${PROFILE_TAG_SATURATION}% ${PROFILE_TAG_LIGHTNESS}%)`
}

export function resolveProfileColor(
  profileName: string | null | undefined,
  colorOverrides: Record<string, string>
): string | null {
  const normalizedKey = (profileName ?? '').trim()
  if (!normalizedKey || normalizedKey === 'default') {
    return null
  }

  return colorOverrides[normalizedKey] ?? profileColor(normalizedKey)
}

export const PROFILE_SWATCHES: readonly string[] = Array.from(
  { length: 12 },
  (_, index) => `hsl(${index * 30} ${PROFILE_TAG_SATURATION}% ${PROFILE_TAG_LIGHTNESS}%)`
)

export function profileColorSoft(colorCss: string, mixPercent = 16): string {
  return `color-mix(in srgb, ${colorCss} ${mixPercent}%, transparent)`
}
