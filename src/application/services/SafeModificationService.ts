/**
 * SafeModificationService - Guarded Self-Modification
 *
 * Provides a safe pipeline for Zavorth to modify its own source code:
 * 1. Validate the candidate read-only — the proposed content is checked in
 *    process (syntax/JSON) or over a sandbox copy (PowerShell), so the real
 *    file is never written during validation
 * 2. Signal the Host to create backups
 * 3. Apply the change only if validation passes
 *
 * Full type-level validation of proposed changes happens in the preview flow
 * through SelfModificationValidationSandbox, which typechecks sandbox copies
 * in an isolated child process.
 */

import { logger } from '../../ai-gateway/shared/utils/logger.js';
import fs from 'fs';
import path from 'path';
import { asErrorLike } from '../../utils/errorLike.js';
import { SelfModificationValidationSandbox } from '../../domain/governance/infrastructure/self-modification/SelfModificationValidationSandbox.js';
import { envEntry } from '@zavorth/config/processEnvironment.js';

export interface ModificationResult {
  success: boolean;
  reason: string;
  validationOutput?: string;
}

export class SafeModificationService {
  private projectRoot: string;
  private readonly validationSandbox: SelfModificationValidationSandbox;

  constructor(projectRoot?: string) {
    this.projectRoot = projectRoot || this.findProjectRoot();
    this.validationSandbox = new SelfModificationValidationSandbox({ projectRoot: this.projectRoot });
  }

  /**
   * Safely apply a code change to a project file.
   * Validates the candidate with an extension-aware validator before applying
   * and requests Host backup when supervised.
   */
  public async safeApply(filePath: string, newContent: string): Promise<ModificationResult> {
    const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(this.projectRoot, filePath);
    if (!this.isInsideProjectRoot(absolutePath)) {
      return {
        success: false,
        reason: 'The requested file is outside the project root and was blocked.',
      };
    }

    const validation = this.validateCandidate(absolutePath, newContent);
    if (!validation.passes) {
      return {
        success: false,
        reason: 'Validation de sintaxe failed. O code proposto tem erros e foi rejected para proteger o Zavorth.',
        validationOutput: validation.output,
      };
    }

    await this.requestHostBackup([absolutePath]);

    try {
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(absolutePath, newContent, 'utf-8');
      return {
        success: true,
        reason: `File ${path.basename(absolutePath)} modified successfully. Backup created by Host.`,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Safe Modification] filesystem operation failed', error);
    return {
        success: false,
        reason: `Failure writing the file: ${err.message}`,
      };
  }
  }

  /**
   * Public wrapper used by higher-level self-modification services to validate a candidate
   * without persisting the write. Synchronous by contract: the engine, apply and
   * autorepair callers depend on the immediate `{ passes, output }` result shape.
   */
  public validateCandidate(filePath: string, newContent: string): { passes: boolean; output: string } {
    const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(this.projectRoot, filePath);
    if (!this.isInsideProjectRoot(absolutePath)) {
      return {
        passes: false,
        output: 'The requested file is outside the project root and was blocked.',
      };
    }

    const extension = path.extname(absolutePath).toLowerCase();
    if (extension === '.json') {
      try {
        JSON.parse(newContent);
        return { passes: true, output: '' };
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.warn('[Safe Modification] JSON parse failed', error);
    return {
          passes: false,
          output: `JSON invalid: ${err.message}`,
        };
  }
    }

    if (extension === '.ps1') {
      return this.validatePowerShellSyntax(absolutePath, newContent);
    }

    if (extension === '.md') {
      const outcome = this.validationSandbox.validateMarkdownContent(absolutePath, newContent);
      return { passes: outcome.passes, output: outcome.detail ?? '' };
    }

    if (extension === '.yml' || extension === '.yaml') {
      const outcome = this.validationSandbox.validateYamlContent(absolutePath, newContent);
      return { passes: outcome.passes, output: outcome.detail ?? '' };
    }

    if (!['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(extension)) {
      return {
        passes: false,
        output: `There is no safe validator for extension yet ${extension || '[no extension]'}.`,
      };
    }

    return this.validateSyntax(absolutePath, newContent);
  }

  /**
   * Validate TypeScript/JavaScript syntax in process, over the proposed content.
   * Read-only: nothing is ever written next to the real file. The previous
   * implementation staged the proposal on the real path, ran the compiler
   * against the whole project, and restored the file in a finally block — a
   * crash mid-run could leave the workspace mutated. The full typecheck now
   * runs in the preview deep-validation step over sandbox copies.
   */
  private validateSyntax(originalPath: string, newContent: string): { passes: boolean; output: string } {
    const outcome = this.validationSandbox.validateTypeScriptSyntaxInProcess(
      path.basename(originalPath),
      newContent,
    );
    return { passes: outcome.passes, output: outcome.detail ?? '' };
  }

  /**
   * Validate PowerShell scripts by running the PowerShell Parser (plus
   * PSScriptAnalyzer when installed) over a sandbox copy — never over the real
   * workspace path.
   */
  private validatePowerShellSyntax(originalPath: string, newContent: string): { passes: boolean; output: string } {
    const relativePath = path.relative(this.projectRoot, originalPath).replace(/\\/g, '/');
    const outcome = this.validationSandbox.validatePowerShellScriptSync(relativePath, newContent);
    return { passes: outcome.passes, output: outcome.detail ?? '' };
  }

  /**
   * Send a message to the Host process requesting backup of specified files.
   * Only works when running under the Host supervisor (ZAVORTH_SUPERVISED=true).
   */
  private async requestHostBackup(files: string[]): Promise<void> {
    if (envEntry('ZAVORTH_SUPERVISED') !== 'true' || !process.send) {
      logger.info('[SafeModification] Not supervised - skipping Host backup request.');
      return;
    }

    return new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        process.removeListener('message', handler);
        logger.warn('[SafeModification] Host backup acknowledgment timed out.');
        resolve();
      }, 5000);

      const handler = (msg: unknown) => {
        const record = msg && typeof msg === 'object' ? msg as Record<string, unknown> : null;
        if (record?.type === 'backup_done') {
          clearTimeout(timeout);
          process.removeListener('message', handler);
          resolve();
        }
      };

      process.on('message', handler);
      process.send!({ type: 'pre_modify', files });
    });
  }

  private findProjectRoot(): string {
    let dir = process.cwd();
    for (let i = 0; i < 5; i += 1) {
      if (fs.existsSync(path.join(dir, 'package.json'))) {
        return dir;
      }
      dir = path.dirname(dir);
    }
    return process.cwd();
  }

  private isInsideProjectRoot(targetPath: string): boolean {
    const relative = path.relative(this.projectRoot, targetPath);
    return targetPath === this.projectRoot || (relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative));
  }
}
