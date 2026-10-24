export interface FieldCopyTree {
  [key: string]: string | FieldCopyTree
}

function convertSnakeToCamel(segment: string): string {
  return segment.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())
}

function isCopySubtree(candidate: unknown): candidate is FieldCopyTree {
  return typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
}

export function schemaKeyToFieldCopyKey(schemaPath: string): string {
  return schemaPath
    .split('.')
    .map(convertSnakeToCamel)
    .join('.')
}

export function fieldCopyForSchemaKey(
  dictionary: Record<string, string>,
  schemaKey: string
): string | undefined {
  const transformedKey = schemaKeyToFieldCopyKey(schemaKey)
  return dictionary[transformedKey] ?? dictionary[schemaKey]
}

export function defineFieldCopy(copyTree: FieldCopyTree): Record<string, string> {
  const flattened: Record<string, string> = {}

  function traverse(node: FieldCopyTree, pathSegments: string[] = []): void {
    for (const [entryKey, entryValue] of Object.entries(node)) {
      const parts = entryKey.split('.')

      if (parts.some(segment => segment.length === 0)) {
        throw new Error(`Invalid field copy key: ${[...pathSegments, entryKey].join('.')}`)
      }

      const currentPath = [...pathSegments, ...parts]

      if (typeof entryValue === 'string') {
        const canonicalKey = currentPath.join('.')

        if (Object.prototype.hasOwnProperty.call(flattened, canonicalKey)) {
          throw new Error(`Duplicate field copy key: ${canonicalKey}`)
        }

        flattened[canonicalKey] = entryValue
        continue
      }

      if (!isCopySubtree(entryValue)) {
        throw new Error(`Invalid field copy value for key: ${currentPath.join('.')}`)
      }

      traverse(entryValue, currentPath)
    }
  }

  traverse(copyTree)
  return flattened
}
