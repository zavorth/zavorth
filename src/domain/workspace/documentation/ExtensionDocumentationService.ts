import crypto from 'crypto';
import type { ZavorthExtensionManifest } from '../../../contracts/ZavorthExtensionContract.js';
import {
  EXTENSION_DOCUMENTATION_STATUSES,
  type ExtensionDocumentationArtifact,
  type ExtensionDocumentationExample,
  type ExtensionDocumentationManifest,
  type ExtensionDocumentationStatus,
  type ExtensionDocumentationVerificationResult,
} from '../../../contracts/documentation/ExtensionDocumentationContract.js';
import { ZavorthExtensionRegistryService } from '../../../application/services/ZavorthExtensionRegistryService.js';

const UNSAFE_ARG_PATTERN = /[\r\n\0;|&`$<>]/;

export class ExtensionDocumentationService {
  private readonly registry = new ZavorthExtensionRegistryService();

  public fromExtensionManifest(
    canonical: ZavorthExtensionManifest,
    options: {
      status: ExtensionDocumentationStatus;
      title?: Record<string, string>;
      summary?: Record<string, string>;
      examples?: ExtensionDocumentationExample[];
    },
  ): ExtensionDocumentationManifest {
    const certification = this.registry.certify(canonical);
    if (certification.status !== 'certified') {
      throw new Error('Extension manifest rejected: uncertified extension manifest.');
    }

    const capabilities = Array.from(
      new Set(
        (canonical.contributions || []).flatMap((contribution) => contribution.capabilityIds || []),
      ),
    );

    return {
      id: canonical.id,
      contractVersion: canonical.schemaVersion,
      status: options.status,
      capabilities,
      title: {
        'en-US': canonical.label,
        ...(options.title || {}),
      },
      summary: {
        'en-US': canonical.summary,
        ...(options.summary || {}),
      },
      examples: (options.examples || []).map((example) => ({
        ...example,
        args: [...example.args],
      })),
    };
  }

  public generate(
    manifests: ExtensionDocumentationManifest[],
    locale = 'en-US',
  ): ExtensionDocumentationArtifact[] {
    return manifests.map((manifest) => {
      this.validateManifest(manifest);
      const title = this.resolveLocalizedCopy(manifest.title, locale);
      const summary = this.resolveLocalizedCopy(manifest.summary, locale);
      const digest = this.computeDigest(manifest);
      const markdownLines = [
        `# ${title}`,
        '',
        summary,
        '',
        `- ID: \`${manifest.id}\``,
        `- Contract: \`${manifest.contractVersion}\``,
        `- Status: \`${manifest.status}\``,
        `- Capabilities: ${manifest.capabilities.map((cap) => `\`${cap}\``).join(', ') || 'none'}`,
      ];

      return {
        id: manifest.id,
        locale,
        contractVersion: manifest.contractVersion,
        status: manifest.status,
        capabilities: [...manifest.capabilities],
        digest,
        markdown: markdownLines.join('\n'),
        examples: manifest.examples.map((example) => ({
          ...example,
          args: [...example.args],
        })),
      };
    });
  }

  public verifyNoDrift(
    manifests: ExtensionDocumentationManifest[],
    artifacts: ExtensionDocumentationArtifact[],
  ): ExtensionDocumentationVerificationResult {
    const findings: string[] = [];
    const artifactCounts = new Map<string, number>();
    for (const artifact of artifacts) {
      artifactCounts.set(artifact.id, (artifactCounts.get(artifact.id) || 0) + 1);
    }
    for (const [id, count] of artifactCounts.entries()) {
      if (count > 1) {
        findings.push(`duplicate-artifact:${id}`);
      }
    }

    const manifestMap = new Map<string, ExtensionDocumentationManifest>();
    for (const manifest of manifests) {
      manifestMap.set(manifest.id, manifest);
    }

    const artifactMap = new Map<string, ExtensionDocumentationArtifact>();
    for (const artifact of artifacts) {
      if (!artifactMap.has(artifact.id)) {
        artifactMap.set(artifact.id, artifact);
      }
    }

    for (const manifest of manifests) {
      const artifact = artifactMap.get(manifest.id);
      if (!artifact) {
        findings.push(`missing-artifact:${manifest.id}`);
        continue;
      }
      const expectedDigest = this.computeDigest(manifest);
      if (artifact.digest !== expectedDigest) {
        findings.push(`stale-artifact:${manifest.id}`);
      }
    }

    for (const artifact of artifactMap.values()) {
      if (!manifestMap.has(artifact.id)) {
        findings.push(`orphan-artifact:${artifact.id}`);
      }
    }

    return {
      ok: findings.length === 0,
      findings,
    };
  }

  public async verifyExamples(
    artifacts: ExtensionDocumentationArtifact[],
    runner: (command: string, args: string[]) => Promise<{ exitCode: number }>,
    timeoutMs = 5000,
  ): Promise<ExtensionDocumentationVerificationResult> {
    const findings: string[] = [];

    for (const artifact of artifacts) {
      for (const example of artifact.examples) {
        this.validateExample(example);
        const outcome = await this.executeExample(example, runner, timeoutMs);
        if (outcome === 'timeout') {
          findings.push(`${artifact.id}:${example.id}:timeout`);
        } else if (outcome === 'runner-error') {
          findings.push(`${artifact.id}:${example.id}:runner-error`);
        } else if (outcome === 'invalid-result') {
          findings.push(`${artifact.id}:${example.id}:invalid-result`);
        } else if (outcome === 'exit-code-mismatch') {
          findings.push(`${artifact.id}:${example.id}:exit-code-mismatch`);
        }
      }
    }

    return {
      ok: findings.length === 0,
      findings,
    };
  }

  private validateManifest(manifest: ExtensionDocumentationManifest): void {
    if (
      !EXTENSION_DOCUMENTATION_STATUSES.includes(
        manifest.status as ExtensionDocumentationStatus,
      )
    ) {
      throw new Error(`Invalid documentation status: ${String(manifest.status)}`);
    }

    const seenExamples = new Set<string>();
    for (const example of manifest.examples || []) {
      if (seenExamples.has(example.id)) {
        throw new Error(`Duplicate documentation example: ${example.id}`);
      }
      seenExamples.add(example.id);
      this.validateExample(example);
    }
  }

  private validateExample(example: ExtensionDocumentationExample): void {
    if (
      !example.command ||
      UNSAFE_ARG_PATTERN.test(example.command) ||
      !Array.isArray(example.args) ||
      example.args.some((arg) => typeof arg !== 'string' || UNSAFE_ARG_PATTERN.test(arg))
    ) {
      throw new Error(`Unsafe example arguments in example: ${example.id}`);
    }
  }

  private resolveLocalizedCopy(table: Record<string, string>, locale: string): string {
    if (table[locale]) {
      return table[locale]!;
    }
    const prefix = locale.split('-')[0]?.toLowerCase() || '';
    if (prefix) {
      const prefixKey = Object.keys(table).find((key) =>
        key.toLowerCase().startsWith(`${prefix}-`),
      );
      if (prefixKey && table[prefixKey]) {
        return table[prefixKey]!;
      }
    }
    if (table['en-US']) {
      return table['en-US']!;
    }
    const first = Object.values(table).find((val) => typeof val === 'string' && val.length > 0);
    return first || '';
  }

  private computeDigest(manifest: ExtensionDocumentationManifest): string {
    const canonicalPayload = JSON.stringify({
      id: manifest.id,
      contractVersion: manifest.contractVersion,
      status: manifest.status,
      capabilities: [...manifest.capabilities],
      title: manifest.title,
      summary: manifest.summary,
      examples: manifest.examples,
    });
    return crypto.createHash('sha256').update(canonicalPayload).digest('hex');
  }

  private async executeExample(
    example: ExtensionDocumentationExample,
    runner: (command: string, args: string[]) => Promise<{ exitCode: number }>,
    timeoutMs: number,
  ): Promise<'ok' | 'timeout' | 'runner-error' | 'invalid-result' | 'exit-code-mismatch'> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs);
      });
      const runPromise = runner(example.command, [...example.args]).then(
        (result) => {
          if (!result || typeof result.exitCode !== 'number' || !Number.isFinite(result.exitCode)) {
            return 'invalid-result' as const;
          }
          if (result.exitCode !== example.expectedExitCode) {
            return 'exit-code-mismatch' as const;
          }
          return 'ok' as const;
        },
        () => 'runner-error' as const,
      );
      return await Promise.race([runPromise, timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
