const PROFILE_SATURATION_PERCENT = 68
const PROFILE_LIGHTNESS_PERCENT = 58

function computeDeterministicHash(input: string): number {
  let hashAccumulator = 0

  for (let charIndex = 0; charIndex < input.length; charIndex += 1) {
    hashAccumulator = (hashAccumulator * 31 + input.charCodeAt(charIndex)) >>> 0
  }

  return hashAccumulator
}

export function profileColor(profileIdentifier: null | string | undefined): null | string {
  const normalizedKey = (profileIdentifier ?? '').trim()

  if (!normalizedKey || normalizedKey === 'default') {
    return null
  }

  const derivedHue = computeDeterministicHash(normalizedKey) % 360
  return `hsl(${derivedHue} ${PROFILE_SATURATION_PERCENT}% ${PROFILE_LIGHTNESS_PERCENT}%)`
}

export function resolveProfileColor(
  profileIdentifier: null | string | undefined,
  userOverrides: Record<string, string>
): null | string {
  const normalizedKey = (profileIdentifier ?? '').trim()

  if (!normalizedKey || normalizedKey === 'default') {
    return null
  }

  return userOverrides[normalizedKey] ?? profileColor(normalizedKey)
}

export const PROFILE_SWATCHES: readonly string[] = Array.from(
  { length: 12 },
  (_, index) => `hsl(${index * 30} ${PROFILE_SATURATION_PERCENT}% ${PROFILE_LIGHTNESS_PERCENT}%)`
)

export function profileColorSoft(colorExpression: string, mixPercent = 16): string {
  return `color-mix(in srgb, ${colorExpression} ${mixPercent}%, transparent)`
}
