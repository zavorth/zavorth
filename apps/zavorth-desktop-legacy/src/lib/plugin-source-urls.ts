const GITHUB_VIEW_BRANCH_KEYWORDS = new Set(['tree', 'blob', 'commit'])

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
      const remainingPath = cleanId
        .slice('https://github.com/'.length)
        .split(/[?#]/)[0]
        .replace(/\/+$/, '')
      const pathSegments = remainingPath.split('/').filter(Boolean)

      if (
        pathSegments.length >= 3 &&
        pathSegments[2] &&
        GITHUB_VIEW_BRANCH_KEYWORDS.has(pathSegments[2])
      ) {
        const repoName = pathSegments[1].replace(/\.git$/, '')
        let subdirectoryPath: string | null = null

        if (pathSegments[2] === 'tree' && pathSegments.length >= 5) {
          subdirectoryPath = pathSegments.slice(4).join('/').replace(/\/+$/, '') || null
        }

        return {
          gitUrl: `https://github.com/${pathSegments[0]}/${repoName}.git`,
          subdir: subdirectoryPath
        }
      }
    }

    if (cleanId.includes('#')) {
      const poundIndex = cleanId.indexOf('#')
      const targetRepoUrl = cleanId.slice(0, poundIndex)
      const subPath = cleanId.slice(poundIndex + 1).replace(/^\/+|\/+$/g, '') || null

      return { gitUrl: targetRepoUrl, subdir: subPath }
    }

    const gitFolderToken = '.git/'
    if (cleanId.includes(gitFolderToken)) {
      const tokenIndex = cleanId.indexOf(gitFolderToken)
      const targetRepoUrl = cleanId.slice(0, tokenIndex + gitFolderToken.length - 1)
      const subPath = cleanId.slice(tokenIndex + gitFolderToken.length).replace(/^\/+|\/+$/g, '') || null

      return { gitUrl: targetRepoUrl, subdir: subPath }
    }

    return { gitUrl: cleanId, subdir: null }
  }

  const slashSegments = cleanId.split('/').filter(Boolean)
  if (slashSegments.length >= 2) {
    const [repoOwner, repoTarget, ...restPath] = slashSegments
    const targetRepoUrl = `https://github.com/${repoOwner}/${repoTarget}.git`
    const subPath = restPath.join('/').replace(/\/+$/, '') || null

    return { gitUrl: targetRepoUrl, subdir: subPath }
  }

  throw new Error('Invalid plugin identifier.')
}

function resolveGithubBrowseBase(gitRepoUrl: string): string | null {
  const sshRepoMatch = gitRepoUrl.match(/^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/i)
  if (sshRepoMatch) {
    return `https://github.com/${sshRepoMatch[1]}/${sshRepoMatch[2].replace(/\.git$/, '')}`
  }

  try {
    const parsedUri = new URL(gitRepoUrl)
    if (parsedUri.hostname.toLowerCase() === 'github.com') {
      const uriSegments = parsedUri.pathname.replace(/\/+$/, '').split('/').filter(Boolean)
      if (uriSegments.length >= 2) {
        return `https://github.com/${uriSegments[0]}/${uriSegments[1].replace(/\.git$/, '')}`
      }
    }
  } catch {
    return null
  }

  return null
}

function computeBrowseUrl(gitRepoUrl: string, subdirectory: string | null): string | null {
  const githubBase = resolveGithubBrowseBase(gitRepoUrl)
  if (githubBase) {
    return subdirectory ? `${githubBase}/tree/HEAD/${subdirectory}` : githubBase
  }

  if (/^https?:\/\//.test(gitRepoUrl)) {
    const cleanedBase = gitRepoUrl.replace(/\.git$/, '')
    return subdirectory ? `${cleanedBase}#${subdirectory}` : cleanedBase
  }

  return null
}

export function resolvePluginSourceLinks(sourceIdentifier: string): PluginSourceLinks {
  const { gitUrl, subdir } = resolvePluginGitUrl(sourceIdentifier)
  const browseUrl = computeBrowseUrl(gitUrl, subdir)
  return { gitUrl, browseUrl, subdir }
}

export const parsePluginSourceLinks = resolvePluginSourceLinks
