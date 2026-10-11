/**
 * PathBlocklist — composable deny policies for the canonical workspace
 * containment primitive. Rules receive the root-relative POSIX path and the
 * absolute path; the first matching rule id wins. Blocklists are immutable
 * values combined with concat() — no shared mutable state.
 */

/** A single named deny rule. */
export interface PathBlocklistRule {
  readonly id: string;
  matches(relativePosixPath: string, absolutePath: string): boolean;
}

/** Immutable, composable set of deny rules. */
export class PathBlocklist {
  private constructor(private readonly rules: readonly PathBlocklistRule[]) {}

  static of(...rules: readonly PathBlocklistRule[]): PathBlocklist {
    return new PathBlocklist([...rules]);
  }

  /** Combines blocklists without mutating either side. */
  concat(...others: readonly PathBlocklist[]): PathBlocklist {
    const merged: PathBlocklistRule[] = [...this.rules];
    for (const other of others) {
      merged.push(...other.rules);
    }
    return new PathBlocklist(merged);
  }

  /** Returns the id of the first matching rule, or null when clear. */
  evaluate(relativePosixPath: string, absolutePath: string): string | null {
    for (const rule of this.rules) {
      if (rule.matches(relativePosixPath, absolutePath)) {
        return rule.id;
      }
    }
    return null;
  }

  get size(): number {
    return this.rules.length;
  }
}

/** Matches an exact basename or any of its aliases (case-insensitive). */
export function blockedBasenameRule(id: string, basenames: readonly string[]): PathBlocklistRule {
  const set = new Set(basenames.map((name) => name.toLowerCase()));
  return {
    id,
    matches: (_relative, absolutePath) => {
      const basename = absolutePath.replace(/\\/g, '/').split('/').pop() ?? '';
      return set.has(basename.toLowerCase());
    },
  };
}

/** Matches a basename prefix pattern (e.g. '.env.' for '.env.local'). */
export function blockedBasenamePrefixRule(id: string, prefixes: readonly string[]): PathBlocklistRule {
  return {
    id,
    matches: (_relative, absolutePath) => {
      const basename = (absolutePath.replace(/\\/g, '/').split('/').pop() ?? '').toLowerCase();
      return prefixes.some((prefix) => basename.startsWith(prefix.toLowerCase()));
    },
  };
}

/** Matches an extension suffix (e.g. '.pem', '.key'). */
export function blockedExtensionRule(id: string, extensions: readonly string[]): PathBlocklistRule {
  return {
    id,
    matches: (_relative, absolutePath) => {
      const basename = (absolutePath.replace(/\\/g, '/').split('/').pop() ?? '').toLowerCase();
      return extensions.some((extension) => basename.endsWith(extension.toLowerCase()));
    },
  };
}

/** Matches any path segment equal to one of the directory names (e.g. '.git'). */
export function blockedSegmentRule(id: string, segments: readonly string[]): PathBlocklistRule {
  const set = new Set(segments.map((segment) => segment.toLowerCase()));
  return {
    id,
    matches: (relativePosix) => {
      const parts = relativePosix.toLowerCase().split('/');
      return parts.some((part) => set.has(part));
    },
  };
}

/** Credential material: env files, private keys, provider credentials. */
export function sensitiveCredentialsBlocklist(): PathBlocklist {
  return PathBlocklist.of(
    blockedBasenameRule('sensitive.env', ['.env', '.npmrc', '.pypirc', 'id_rsa', 'id_dsa', 'id_ed25519']),
    {
      // '.env.*' variants are blocked, but template files ('.env.example',
      // '.env.sample') remain readable — legacy WorkspaceFsPolicy behavior.
      id: 'sensitive.env-variants',
      matches: (_relative, absolutePath) => {
        const basename = (absolutePath.replace(/\\/g, '/').split('/').pop() ?? '').toLowerCase();
        return basename.startsWith('.env.') && !basename.endsWith('.example') && !basename.endsWith('.sample');
      },
    },
    blockedExtensionRule('sensitive.keys', ['.pem', '.key', '.p12', '.pfx', '.kubeconfig']),
    blockedBasenameRule('sensitive.credentials', [
      'credentials',
      'credentials.json',
      'secrets.json',
      'secrets.yaml',
      'kubeconfig',
    ]),
    blockedSegmentRule('sensitive.cloud-dirs', ['.ssh', '.aws', '.azure', '.gcp', '.kube']),
    {
      // Files carrying credential material in their name (secret/token/
      // credential/private-key tokens), with the legacy template allowance
      // for '.example' / '.sample' files.
      id: 'sensitive.name-pattern',
      matches: (_relative, absolutePath) => {
        const basename = (absolutePath.replace(/\\/g, '/').split('/').pop() ?? '').toLowerCase();
        if (basename.endsWith('.example') || basename.endsWith('.sample')) {
          return false;
        }
        return /(^|[-_.])(secret|token|credential|private-key)([-_.]|$)/.test(basename);
      },
    },
  );
}

/** Version-control metadata directories. */
export function vcsMetadataBlocklist(): PathBlocklist {
  return PathBlocklist.of(blockedSegmentRule('vcs.git-metadata', ['.git']));
}
