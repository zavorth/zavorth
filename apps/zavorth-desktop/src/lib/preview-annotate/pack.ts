import { type AnnotateGroup, groupAnnotations } from './group'
import { type CompactIdentity, formatIdentityLine } from './identity'
import type { AnnotatePin } from './stack'

export interface ComposerReadyAnnotation {
  identity?: CompactIdentity
  imageDataUrl: string
  note: string
  number: number
  prompt: string
}

function renderIdentityDescriptor(pin: AnnotatePin): string {
  if (!pin.identity) {
    return `area on the page (${Math.round(pin.rect.width)}×${Math.round(pin.rect.height)}px)`
  }

  return formatIdentityLine(pin.identity)
}

function formatCssBlock(identity: CompactIdentity): string {
  const cssProperties = Object.entries(identity.css)
  if (!cssProperties.length) {
    return ''
  }

  return `Styles: ${cssProperties.map(([name, val]) => `${name}: ${val}`).join('; ')}`
}

export function packageAnnotatePin(pin: AnnotatePin): ComposerReadyAnnotation {
  const targetSummary = renderIdentityDescriptor(pin)
  const trimmedNote = pin.note.trim()
  const identityData = pin.identity

  const promptLines = [
    `Comment ${pin.number}`,
    `Target: ${targetSummary}`,
    identityData?.selector ? `Selector: ${identityData.selector}` : '',
    identityData?.html ? `HTML: ${identityData.html}` : '',
    identityData ? formatCssBlock(identityData) : '',
    trimmedNote ? `Note: ${trimmedNote}` : '',
    `Image ${pin.number} marks the target in blue.`
  ]
    .filter(Boolean)
    .join('\n')

  return {
    identity: identityData,
    imageDataUrl: pin.imageDataUrl,
    note: trimmedNote,
    number: pin.number,
    prompt: promptLines
  }
}

export function packageAnnotateStack(pins: readonly AnnotatePin[]): ComposerReadyAnnotation[] {
  return pins.map(packageAnnotatePin)
}

const MINIMUM_GROUP_THRESHOLD = 4

function buildGroupTitle(group: AnnotateGroup, index: number): string {
  const groupLabel = group.label ? `\`${group.label}\`` : 'Unanchored (dragged areas)'
  const pluralSuffix = group.items.length === 1 ? '' : 's'

  return `Group ${index + 1} — ${groupLabel} (${group.items.length} comment${pluralSuffix})`
}

function composeBatchInstructions(groupCount: number, totalCount: number): string {
  return [
    `These ${totalCount} comments are pre-grouped by where they sit in the page — each group is a different part of the DOM, so the groups should touch mostly separate files.`,
    `Work them as ${groupCount} pieces of work, not ${totalCount}. Fold comments in the same group into one change.`,
    'If you delegate, delegate whole groups — never split one group across workers, and never form new groups by theme (all the spacing ones, all the copy ones): those cut across the same files and the workers will collide.',
    'Regroup if the code disagrees with this split — it is derived from the page structure, not from your source layout.'
  ].join(' ')
}

export function annotateFlushPrompt(items: readonly ComposerReadyAnnotation[], pageUrl?: string): string {
  const locationSuffix = pageUrl ? ` on ${pageUrl}` : ''
  const totalItems = items.length

  if (totalItems === 1) {
    return [
      `I left a comment${locationSuffix} in the in-app browser. Address it and keep the scope narrow.`,
      '',
      ...items.map(item => item.prompt)
    ].join('\n')
  }

  const structuralGroups = groupAnnotations(items)

  if (totalItems < MINIMUM_GROUP_THRESHOLD || structuralGroups.length < 2) {
    return [
      `I left ${totalItems} comments${locationSuffix} in the in-app browser. Address them and keep the scope narrow.`,
      '',
      ...items.map(item => item.prompt)
    ].join('\n')
  }

  const sectionBlocks = structuralGroups.flatMap((group, index) => [
    buildGroupTitle(group, index),
    ...group.items.map(item => item.prompt),
    ''
  ])

  return [
    `I left ${totalItems} comments${locationSuffix} in the in-app browser. Address them and keep the scope narrow.`,
    composeBatchInstructions(structuralGroups.length, totalItems),
    '',
    ...sectionBlocks
  ]
    .join('\n')
    .trimEnd()
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const delimiterIndex = dataUrl.indexOf(',')
  const headerPart = delimiterIndex >= 0 ? dataUrl.slice(0, delimiterIndex) : 'data:image/png;base64'
  const rawBase64 = delimiterIndex >= 0 ? dataUrl.slice(delimiterIndex + 1) : dataUrl
  const mimeType = /data:([^;]+)/.exec(headerPart)?.[1] || 'image/png'
  const binaryString = atob(rawBase64)
  const byteArray = new Uint8Array(binaryString.length)

  for (let i = 0; i < binaryString.length; i += 1) {
    byteArray[i] = binaryString.charCodeAt(i)
  }

  return new Blob([byteArray], { type: mimeType })
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const convertedBlob = dataUrlToBlob(dataUrl)
  return new File([convertedBlob], filename, { type: convertedBlob.type })
}
