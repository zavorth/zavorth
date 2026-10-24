export function currentPickerSelection(
  store: { model: string; provider: string },
  options?: { model?: string; provider?: string }
): { model: string; provider: string } {
  const storeSelection = {
    model: String(store.model || ''),
    provider: String(store.provider || '')
  }

  const optionsSelection = {
    model: String(options?.model || ''),
    provider: String(options?.provider || '')
  }

  if (storeSelection.model && storeSelection.provider) {
    return storeSelection
  }

  if (optionsSelection.model && optionsSelection.provider) {
    return optionsSelection
  }

  return {
    model: storeSelection.model || optionsSelection.model,
    provider: storeSelection.provider || optionsSelection.provider
  }
}

export function modelBaseId(model: string): string {
  const trimmed = model.trim()
  const lastSlashIndex = trimmed.lastIndexOf('/')
  return lastSlashIndex >= 0 ? trimmed.slice(lastSlashIndex + 1) : trimmed
}

const MODEL_VARIANT_TAGS: ReadonlyArray<readonly [RegExp, string]> = [
  [/-fast$/i, 'Fast'],
  [/-thinking$/i, 'Thinking'],
  [/-preview$/i, 'Preview'],
  [/-latest$/i, 'Latest']
]

const toTitleCase = (text: string): string => text.replace(/\b\w/g, char => char.toUpperCase()).trim()

function formatModelBaseName(base: string): string {
  if (/^claude-/i.test(base)) {
    return toTitleCase(base.replace(/^claude-/i, '').replace(/-/g, ' '))
  }

  if (/^gpt-/i.test(base)) {
    return base.replace(/^gpt-/i, 'GPT-')
  }

  if (/^gemini-/i.test(base)) {
    return base.replace(/^gemini-/i, 'Gemini ').replace(/-/g, ' ')
  }

  return toTitleCase(base.replace(/-/g, ' '))
}

export function modelDisplayParts(model: string): { name: string; tag: string } {
  let baseIdentifier = modelBaseId(model)
  let variantTag = ''

  const quantMatch = baseIdentifier.match(/-(?:UD-)?(Q\d(?:_[A-Z0-9]+)*|IQ\d(?:_[A-Z0-9]+)*|F16|BF16)$/i)

  if (quantMatch) {
    variantTag = quantMatch[1].split('_')[0].toUpperCase()
    baseIdentifier = baseIdentifier.slice(0, -quantMatch[0].length)
    baseIdentifier = baseIdentifier.replace(/-(?:Instruct|Chat)(?:-\d{4})?$/i, '')
  }

  if (!variantTag) {
    for (const [pattern, label] of MODEL_VARIANT_TAGS) {
      if (pattern.test(baseIdentifier)) {
        variantTag = label
        baseIdentifier = baseIdentifier.replace(pattern, '')
        break
      }
    }
  }

  baseIdentifier = baseIdentifier.replace(/-\d{8}$/, '')

  return {
    name: formatModelBaseName(baseIdentifier) || model.trim() || 'No model',
    tag: variantTag
  }
}

export function displayModelName(model: string): string {
  return modelDisplayParts(model).name
}

export function formatModelPillLabel(model: string, options?: { fastMode?: boolean }): string {
  const primaryName = displayModelName(model)

  if (model.trim() && (options?.fastMode || /-fast$/i.test(modelBaseId(model)))) {
    return `${primaryName} · Fast`
  }

  return primaryName
}
