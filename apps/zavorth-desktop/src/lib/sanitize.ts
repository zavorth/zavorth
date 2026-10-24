/**
 * Zavorth Text & Identifier Sanitizers.
 * Transforms user inputs into clean, filesystem-safe and VCS-compliant identifiers.
 */

export function gitRef(rawInput: string): string {
  return rawInput
    .replace(/\s+/g, '-')
    .replace(/[^\w./-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/\.{2,}/g, '.')
    .replace(/^[-./]+/, '')
}

export function slug(rawInput: string): string {
  return rawInput
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
}
