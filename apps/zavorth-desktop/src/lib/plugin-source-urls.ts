const GITHUB_VIEW_ACTIONS = new Set(['tree', 'blob', 'commit'])

export interface PluginSourceLinks {
  gitUrl: string
  browseUrl: string | null
  subdir: string | null
}

function resolvePluginGitUrl(identifier: string): { gitUrl: string; subdir: string | null } {
  const cleanId = identifier.trim()

  if (!cleanId) {
    throw new Error('Plugin identifier is required.')
  }

  if (/^(https?:\/\/|git@|ssh:\/\/|file:\/\/)/.test(cleanId)) {
    if (cleanId.startsWith('https://github.com/')) {
      const remainingPath = cleanId.slice('https://github.com/'.length).split(/[?#]/)[0].replace(/\/+$/, '')
      const pathSegments = remainingPath.split('/').filter(Boolean)

      if (pathSegments.length >= 3 && pathSegments[2] && GITHUB_VIEW_ACTIONS.has(pathSegments[2])) {
        const repository = pathSegments[1].replace(/\.git$/, '')
        let subdirectory: string | null = null

        if (pathSegments[2] === 'tree' && pathSegments.length >= 5) {
          subdirectory = pathSegments.slice(4).join('/').replace(/\/+$/, '') || null
        }

        return {
          gitUrl: `https://github.com/${pathSegments[0]}/${repository}.git`,
          subdir: subdirectory
        }
      }
    }

    if (cleanId.includes('#')) {
      const hashPosition = cleanId.indexOf('#')
      const repositoryUrl = cleanId.slice(0, hashPosition)
      const subpath = cleanId.slice(hashPosition + 1).replace(/^\/+|\/+$/g, '') || null

      return { gitUrl: repositoryUrl, subdir: subpath }
    }

    const dotGitSeparator = '.git/'

    if (cleanId.includes(dotGitSeparator)) {
      const separatorIdx = cleanId.indexOf(dotGitSeparator)
      const repositoryUrl = cleanId.slice(0, separatorIdx + dotGitSeparator.length - 1)
      const subpath = cleanId.slice(separatorIdx + dotGitSeparator.length).replace(/^\/+|\/+$/g, '') || null

      return { gitUrl: repositoryUrl, subdir: subpath }
    }

    return { gitUrl: cleanId, subdir: null }
  }

  const parts = cleanId.split('/').filter(Boolean)

  if (parts.length >= 2) {
    const [org, repoName, ...trailing] = parts
    const repositoryUrl = `https://github.com/${org}/${repoName}.git`
    const subpath = trailing.join('/').replace(/\/+$/, '') || null

    return { gitUrl: repositoryUrl, subdir: subpath }
  }

  throw new Error('Invalid plugin identifier.')
}

function extractGithubBrowsePrefix(gitUrl: string): string | null {
  const scpMatch = gitUrl.match(/^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/i)

  if (scpMatch) {
    return `https://github.com/${scpMatch[1]}/${scpMatch[2].replace(/\.git$/, '')}`
  }

  try {
    const parsed = new URL(gitUrl)

    if (parsed.hostname.toLowerCase() === 'github.com') {
      const elements = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean)

      if (elements.length >= 2) {
        return `https://github.com/${elements[0]}/${elements[1].replace(/\.git$/, '')}`
      }
    }
  } catch {
    return null
  }

  return null
}

function deriveBrowseUrl(gitUrl: string, subdir: string | null): string | null {
  const ghBase = extractGithubBrowsePrefix(gitUrl)

  if (ghBase) {
    return subdir ? `${ghBase}/tree/HEAD/${subdir}` : ghBase
  }

  if (/^https?:\/\//.test(gitUrl)) {
    const rawBase = gitUrl.replace(/\.git$/, '')
    return subdir ? `${rawBase}/tree/HEAD/${subdir}` : rawBase
  }

  return null
}

export function resolvePluginSourceLinks(identifier: string): PluginSourceLinks | null {
  try {
    const { gitUrl, subdir } = resolvePluginGitUrl(identifier)

    return {
      browseUrl: deriveBrowseUrl(gitUrl, subdir),
      gitUrl,
      subdir
    }
  } catch {
    return null
  }
}
