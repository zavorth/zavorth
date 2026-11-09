export interface FieldCopyTree {
  [key: string]: string | FieldCopyTree
}

function convertSegmentToCamelCase(segment: string): string {
  return segment.replace(/_([a-z0-9])/g, (_, matchedChar: string) => matchedChar.toUpperCase())
}

function isFieldCopySubtree(value: unknown): value is FieldCopyTree {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function schemaKeyToFieldCopyKey(schemaKey: string): string {
  return schemaKey.split('.').map(convertSegmentToCamelCase).join('.')
}

export function fieldCopyForSchemaKey(
  copyCatalog: Record<string, string>,
  schemaKey: string
): string | undefined {
  return copyCatalog[schemaKeyToFieldCopyKey(schemaKey)] ?? copyCatalog[schemaKey]
}

export function defineFieldCopy(copyStructure: FieldCopyTree): Record<string, string> {
  const flattenedCatalog: Record<string, string> = {}

  const traverseNodes = (node: FieldCopyTree, pathSegments: string[] = []) => {
    for (const [key, value] of Object.entries(node)) {
      const parts = key.split('.')
      if (parts.some(segment => segment.length === 0)) {
        throw new Error(`Invalid field copy key: ${[...pathSegments, key].join('.')}`)
      }

      const currentPath = [...pathSegments, ...parts]

      if (typeof value === 'string') {
        const canonicalKey = currentPath.join('.')
        if (Object.prototype.hasOwnProperty.call(flattenedCatalog, canonicalKey)) {
          throw new Error(`Duplicate field copy key: ${canonicalKey}`)
        }
        flattenedCatalog[canonicalKey] = value
        continue
      }

      if (!isFieldCopySubtree(value)) {
        throw new Error(`Invalid field copy value for key: ${currentPath.join('.')}`)
      }

      traverseNodes(value, currentPath)
    }
  }

  traverseNodes(copyStructure)
  return flattenedCatalog
}
