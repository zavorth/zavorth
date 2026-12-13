import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface SshHostResolutionOutcome {
  hostname: string | null;
  user: string | null;
  port: number | null;
  identityFile: string | null;
}

export interface SshConfigHostResolutionDeps {
  readFile?: (filePath: string) => string | null;
  homeDir?: string;
  globSync?: (pattern: string) => string[];
}

/** Pure OpenSSH config parsing and host enumeration for profile pickers. */
export class OpenSshConfigurationParser {
  private static readonly MAX_INCLUDE_TRAVERSAL_DEPTH = 8;

  public static parseHostDeclarations(configText: string | null | undefined): string[] {
    const identifiedHosts: string[] = [];
    const recordedHostKeys = new Set<string>();

    const rawLines = String(configText ?? '').split('\n');

    for (const rawLine of rawLines) {
      const cleanLine = rawLine.trim();
      if (!cleanLine || cleanLine.startsWith('#')) {
        continue;
      }

      const hostLineMatch = /^host\s+(.+)$/i.exec(cleanLine);
      if (!hostLineMatch || !hostLineMatch[1]) {
        continue;
      }

      const patternTokens = hostLineMatch[1].split(/\s+/);
      for (const token of patternTokens) {
        if (!token || token.includes('*') || token.includes('?') || token.startsWith('!')) {
          continue;
        }

        if (!recordedHostKeys.has(token)) {
          recordedHostKeys.add(token);
          identifiedHosts.push(token);
        }
      }
    }

    return identifiedHosts;
  }

  public static parseIncludeDirectives(configText: string | null | undefined): string[] {
    const includeTargets: string[] = [];
    const rawLines = String(configText ?? '').split('\n');

    for (const rawLine of rawLines) {
      const cleanLine = rawLine.trim();
      if (!cleanLine || cleanLine.startsWith('#')) {
        continue;
      }

      const matchDirective = /^include\s+(.+)$/i.exec(cleanLine);
      if (!matchDirective || !matchDirective[1]) {
        continue;
      }

      const tokens = matchDirective[1].split(/\s+/);
      for (const token of tokens) {
        if (token) {
          includeTargets.push(token);
        }
      }
    }

    return includeTargets;
  }

  public static traverseAndCollectHosts(rootPath = '', deps: SshConfigHostResolutionDeps = {}): string[] {
    const fileReader =
      deps.readFile ??
      ((targetFile: string): string | null => {
        try {
          return fs.readFileSync(targetFile, 'utf8');
        } catch {
          return null;
        }
      });

    const homeDirectory = deps.homeDir ?? os.homedir();
    const entryConfigPath = rootPath || path.join(homeDirectory, '.ssh', 'config');
    const defaultSshDirectory = path.join(homeDirectory, '.ssh');

    const aggregateHosts: string[] = [];
    const uniqueHostKeys = new Set<string>();
    const processedFiles = new Set<string>();

    const resolvePathTarget = (includeToken: string): string => {
      if (includeToken.startsWith('~/')) {
        return path.join(homeDirectory, includeToken.slice(2));
      }
      if (path.isAbsolute(includeToken)) {
        return includeToken;
      }
      return path.join(defaultSshDirectory, includeToken);
    };

    const walkHierarchy = (currentFile: string, currentDepth: number): void => {
      if (currentDepth > this.MAX_INCLUDE_TRAVERSAL_DEPTH || processedFiles.has(currentFile)) {
        return;
      }

      processedFiles.add(currentFile);
      const fileContents = fileReader(currentFile);
      if (fileContents === null) {
        return;
      }

      const discovered = this.parseHostDeclarations(fileContents);
      for (const host of discovered) {
        if (!uniqueHostKeys.has(host)) {
          uniqueHostKeys.add(host);
          aggregateHosts.push(host);
        }
      }

      const nestedIncludes = this.parseIncludeDirectives(fileContents);
      for (const includePattern of nestedIncludes) {
        const resolvedTarget = resolvePathTarget(includePattern);
        const matchedFiles = deps.globSync ? deps.globSync(resolvedTarget) : [resolvedTarget];

        for (const targetPath of matchedFiles) {
          walkHierarchy(targetPath, currentDepth + 1);
        }
      }
    };

    walkHierarchy(entryConfigPath, 0);
    return aggregateHosts;
  }

  public static parseSshVerboseQueryOutput(rawOutputText: string | null | undefined): SshHostResolutionOutcome {
    const resolutionOutcome: SshHostResolutionOutcome = {
      hostname: null,
      user: null,
      port: null,
      identityFile: null,
    };

    const outputLines = String(rawOutputText ?? '').split('\n');

    for (const rawLine of outputLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const separatorIndex = trimmed.indexOf(' ');
      if (separatorIndex === -1) continue;

      const attributeName = trimmed.slice(0, separatorIndex).toLowerCase();
      const attributeValue = trimmed.slice(separatorIndex + 1).trim();

      if (attributeName === 'hostname' && !resolutionOutcome.hostname) {
        resolutionOutcome.hostname = attributeValue;
      } else if (attributeName === 'user' && !resolutionOutcome.user) {
        resolutionOutcome.user = attributeValue;
      } else if (attributeName === 'port' && !resolutionOutcome.port) {
        resolutionOutcome.port = Number.parseInt(attributeValue, 10) || null;
      } else if (attributeName === 'identityfile' && !resolutionOutcome.identityFile) {
        resolutionOutcome.identityFile = attributeValue;
      }
    }

    return resolutionOutcome;
  }
}

export function parseSshConfigHosts(text: string | null | undefined): string[] {
  return OpenSshConfigurationParser.parseHostDeclarations(text);
}

export function parseSshConfigIncludes(text: string | null | undefined): string[] {
  return OpenSshConfigurationParser.parseIncludeDirectives(text);
}

export function collectSshConfigHosts(rootPath = '', deps: SshConfigHostResolutionDeps = {}): string[] {
  return OpenSshConfigurationParser.traverseAndCollectHosts(rootPath, deps);
}

export function parseSshGOutput(text: string | null | undefined): SshHostResolutionOutcome {
  return OpenSshConfigurationParser.parseSshVerboseQueryOutput(text);
}
