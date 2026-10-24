export const cleanPath = (rawPath: string): string =>
  rawPath.trim().replace(/\\/g, '/').replace(/\/+$/, '') || '/'

export const comparisonPath = (pathString: string): string =>
  /^[A-Za-z]:(?:\/|$)/.test(pathString) || pathString.startsWith('//')
    ? pathString.toLowerCase()
    : pathString

export const isUnderPath = (parentDirectory: string, childPath: string): boolean => {
  const normalizedParent = comparisonPath(cleanPath(parentDirectory))
  const normalizedChild = comparisonPath(cleanPath(childPath))

  return normalizedChild === normalizedParent || normalizedChild.startsWith(`${normalizedParent}/`)
}
