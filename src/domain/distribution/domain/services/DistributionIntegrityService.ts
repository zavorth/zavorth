/**
 * Distribution Integrity Service
 *
 * Computes cryptographic digests, creates release distribution manifests,
 * and verifies standalone package integrity against tampering and corruption.
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type {
  DistributionFileEntry,
  DistributionManifest,
  DistributionVerificationResult,
} from '../models/DistributionManifest.js';

export class DistributionIntegrityService {
  /**
   * Computes SHA256 hex digest of a given file.
   */
  public computeFileHash(filePath: string): string {
    const fileBuffer = readFileSync(filePath);
    return createHash('sha256').update(fileBuffer).digest('hex');
  }

  /**
   * Generates a DistributionManifest for all release artifacts inside distDir.
   */
  public generateManifest(
    distDir: string,
    version: string,
    platform: string = process.platform,
    arch: string = process.arch,
  ): DistributionManifest {
    const files: DistributionFileEntry[] = [];
    this.collectFilesRecursively(distDir, distDir, files);

    // Sort by name for deterministic manifest output
    files.sort((a, b) => a.name.localeCompare(b.name));

    return {
      version,
      buildTimestamp: new Date().toISOString(),
      platform,
      arch,
      files,
    };
  }

  /**
   * Verifies the contents of distDir against the given manifest.
   */
  public verifyDistribution(
    distDir: string,
    manifest: DistributionManifest,
  ): DistributionVerificationResult {
    const missingFiles: string[] = [];
    const corruptedFiles: string[] = [];
    const details: string[] = [];

    for (const entry of manifest.files) {
      const fullPath = join(distDir, entry.name);

      if (!existsSync(fullPath)) {
        missingFiles.push(entry.name);
        details.push(`Missing required file: ${entry.name}`);
        continue;
      }

      const currentStat = statSync(fullPath);
      if (currentStat.size !== entry.size) {
        corruptedFiles.push(entry.name);
        details.push(
          `Size mismatch on ${entry.name}: expected ${entry.size} bytes, found ${currentStat.size} bytes`,
        );
        continue;
      }

      const currentHash = this.computeFileHash(fullPath);
      if (currentHash !== entry.sha256) {
        corruptedFiles.push(entry.name);
        details.push(
          `Checksum mismatch on ${entry.name}: expected ${entry.sha256}, calculated ${currentHash}`,
        );
        continue;
      }
    }

    const valid = missingFiles.length === 0 && corruptedFiles.length === 0;

    return {
      valid,
      missingFiles,
      corruptedFiles,
      details,
    };
  }

  private collectFilesRecursively(
    rootDir: string,
    currentDir: string,
    collected: DistributionFileEntry[],
  ): void {
    if (!existsSync(currentDir)) {
      return;
    }

    const entries = readdirSync(currentDir);
    for (const entry of entries) {
      // Exclude manifest file itself from digest to prevent circular dependency
      if (entry === 'release-manifest.json') {
        continue;
      }

      const fullPath = join(currentDir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        this.collectFilesRecursively(rootDir, fullPath, collected);
      } else if (stat.isFile()) {
        const relativeName = relative(rootDir, fullPath).replace(/\\/g, '/');
        const sha256 = this.computeFileHash(fullPath);
        collected.push({
          name: relativeName,
          size: stat.size,
          sha256,
        });
      }
    }
  }
}
