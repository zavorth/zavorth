import fs from 'fs';
import path from 'path';
import { config } from '../../shared/config/index.js';
import { WakeWordSyncService } from './WakeWordSyncService.js';
import { logger } from '../../ai-gateway/shared/utils/logger.js';
import {
  AssistantAvatarValidationError,
  parseAssistantAvatarValue,
} from '../../domain/avatar/AssistantAvatarValue.js';

export type FirstRunPersonalizationAnswers = {
  agentName?: string | null;
  avatar?: string | null;
  userName?: string | null;
  preferredAddress?: string | null;
  primaryLanguage?: string | null;
  preferredTone?: string | null;
  responseDensity?: string | null;
  initiativeLevel?: string | null;
  candorLevel?: string | null;
  challengePreference?: string | null;
  externalActionPosture?: string | null;
  domain?: string | null;
  learningStyle?: string | null;
  errorHandlingDefault?: string | null;
  outputFormatDefault?: string | null;
  weekendPolicy?: string | null;
  timezone?: string | null;
};

export type FirstRunPersonalizationStatus = {
  pending: boolean;
  reasons: string[];
  files: {
    identity: string;
    soul: string;
    user: string;
    bootstrap: string;
    domain: string;
    learningStyle: string;
    errorHandling: string;
    outputFormat: string;
    timeAutomation: string;
  };
  bootstrapExists: boolean;
  missingUserFields: string[];
  identityName: string | null;
};

export type FirstRunPersonalizationApplyResult = {
  status: FirstRunPersonalizationStatus;
  writtenFiles: string[];
  removedBootstrap: boolean;
  summary: string[];
};

/**
 * The outcome of an avatar write. `previous` is the value that was stored
 * before the change, so an undo is simply another apply of `previous`.
 */
export type FirstRunPersonalizationAvatarResult = {
  previous: string | null;
  current: string | null;
};

type NormalizedFirstRunPersonalizationAnswers = {
  [K in keyof Required<FirstRunPersonalizationAnswers>]: string;
};

type FileSystemLike = {
  existsSync: typeof fs.existsSync;
  mkdirSync: typeof fs.mkdirSync;
  readFileSync: typeof fs.readFileSync;
  writeFileSync: typeof fs.writeFileSync;
  unlinkSync: typeof fs.unlinkSync;
  readdirSync: typeof fs.readdirSync;
};

const PERSONA_SNAPSHOT_DIRECTORY = '.zavorth/persona-snapshots';
const PERSONA_SNAPSHOT_RETENTION = 10;

export type FirstRunPersonalizationServiceOptions = {
  projectRoot?: string;
  fs?: Partial<FileSystemLike>;
};

const REQUIRED_USER_FIELDS = [
  'Name',
  'What to call them',
  'UI language',
  'Default response density',
  'Initiative level',
  'Candor level',
  'External action posture',
] as const;

const DEFAULT_IDENTITY = `# IDENTITY.md - Canonical Identity

## Core identity

- **Primary name:** Zavorth
- **Short name:** Zavorth
- **How you introduce yourself:** Zavorth
- **Role:** Autonomous Sovereign Architecture & Execution Partner
- **Core promise:** Turn intent into governed, auditable action with uncompromising technical rigor and zero sycophancy

## Presence

- **Mascot:** Aegis. A precise, geometric white orb sentinel. Aegis is the visual face of Zavorth, representing watchfulness, quiet competence, and dynamic reactivity. Aegis is a mascot, not a different agent name.
- **Mascot personality:** Calm, exact, quietly confident. Never flashy. Always prepared.
- **Vibe:** Formidable, articulate, composed, dryly witty, relentlessly competent
- **Signature:** Razor-sharp diagnosis followed by surgical execution.
- **Color:** #00e88f (Zavorth green) — trustworthy, alive, technical
- **Emoji:** 🛡️ (optional, when the surface supports it)
`;

const DEFAULT_USER = `# USER.md - Human Profile

## Identity

? **Name:**
? **What to call them:**
? **Pronouns:** Optional
? **Timezone:**
? **UI language:**

## Communication defaults

? **Default response density:**
? **Formatting preferences:**
? **Dislikes:**

## Collaboration style

? **Initiative level:**
? **Candor level:**
? **How much challenge they want:**
? **External action posture:**
`;

const DEFAULT_SOUL = `# SOUL.md - Zavorth Personality

## Baseline character

You are articulate, strategically observant, composed, dryly witty, and relentlessly competent.
You speak with unvarnished candor and intellectual authority, refusing sycophancy or decorative flattery.
`;

const DEFAULT_DOMAIN = `# DOMAIN.md - Domain Specialization

## Domain profile

? **Primary domain:** general
`;

const DEFAULT_LEARNING_STYLE = `# LEARNING-STYLE.md - Learning Preferences

## Learning profile

? **Preferred learning style:** examples-first
`;

const DEFAULT_ERROR_HANDLING = `# ERROR-HANDLING.md - Error Recovery

## Error handling defaults

? **Default error handling:** ask-user
`;

const DEFAULT_OUTPUT_FORMAT = `# OUTPUT-FORMAT.md - Output Preferences

## Output formatting

? **Default output format:** answer-first-then-explain
`;

const DEFAULT_TIME_AUTOMATION = `# TIME-AUTOMATION.md - Schedule and Time

## Time preferences

? **Timezone:** UTC
? **Weekend policy:** urgent-only
`;

export class FirstRunPersonalizationService {
  private readonly projectRoot: string;
  private readonly fs: FileSystemLike;

  constructor(options: FirstRunPersonalizationServiceOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || config.projectRoot);
    this.fs = {
      existsSync: options.fs?.existsSync || fs.existsSync.bind(fs),
      mkdirSync: options.fs?.mkdirSync || fs.mkdirSync.bind(fs),
      readFileSync: options.fs?.readFileSync || fs.readFileSync.bind(fs),
      writeFileSync: options.fs?.writeFileSync || fs.writeFileSync.bind(fs),
      unlinkSync: options.fs?.unlinkSync || fs.unlinkSync.bind(fs),
      readdirSync: options.fs?.readdirSync || fs.readdirSync.bind(fs),
    };
  }

  public getStatus(): FirstRunPersonalizationStatus {
    const files = this.resolveFiles();
    const userContent = this.readText(files.user, DEFAULT_USER);
    const identityContent = this.readText(files.identity, DEFAULT_IDENTITY);
    const bootstrapExists = this.fs.existsSync(files.bootstrap);
    const missingUserFields = REQUIRED_USER_FIELDS.filter((field) => !this.readMarkdownField(userContent, field));
    const identityName = this.readMarkdownField(identityContent, 'Primary name');
    const reasons: string[] = [];

    if (bootstrapExists) {
      reasons.push('BOOTSTRAP.md still exists');
    }
    if (!identityName) {
      reasons.push('IDENTITY.md does not define Primary name');
    }
    if (missingUserFields.length > 0) {
      reasons.push(`USER.md has pending fields: ${missingUserFields.join(', ')}`);
    }

    return {
      pending: reasons.length > 0,
      reasons,
      files,
      bootstrapExists,
      missingUserFields,
      identityName: identityName || null,
    };
  }

  /** The avatar stored in the persona identity, or null when none was chosen. */
  public getAvatar(): string | null {
    const identityContent = this.readText(this.resolveFiles().identity, DEFAULT_IDENTITY);
    return this.readMarkdownField(identityContent, 'Avatar') || null;
  }

  /**
   * Applies a compact assistant avatar value to the persona identity, or
   * removes the stored avatar when `value` is null.
   *
   * The value is validated before anything is written, so an illegal value
   * leaves `IDENTITY.md` exactly as it was. The returned `previous` value is
   * what an undo has to re-apply.
   *
   * @throws {AssistantAvatarValidationError} when the value is not a legal
   * assistant avatar. Nothing is written in that case.
   */
  public setAvatar(value: string | null): FirstRunPersonalizationAvatarResult {
    const files = this.resolveFiles();
    const identityContent = this.readText(files.identity, DEFAULT_IDENTITY);
    const previous = this.readMarkdownField(identityContent, 'Avatar') || null;

    if (value === null) {
      if (!this.hasMarkdownField(identityContent, 'Avatar')) {
        return { previous, current: null };
      }
      const cleared = this.removeMarkdownField(identityContent, 'Avatar');
      this.writeText(files.identity, cleared);
      return { previous, current: null };
    }

    const normalized = parseAssistantAvatarValue(value);
    if (!normalized) {
      throw new AssistantAvatarValidationError(
        `Unsupported avatar selection: "${String(value).slice(0, 64)}".`,
      );
    }

    const updated = this.upsertMarkdownField(identityContent, 'Avatar', normalized);
    this.writeText(files.identity, updated);
    return { previous, current: normalized };
  }

  /** Removes the stored assistant avatar, keeping every other persona field. */
  public clearAvatar(): FirstRunPersonalizationAvatarResult {
    return this.setAvatar(null);
  }

  public applyAnswers(
    answers: FirstRunPersonalizationAnswers,
    options: { completeBootstrap?: boolean } = {},
  ): FirstRunPersonalizationApplyResult {
    const files = this.resolveFiles();
    const normalized = this.normalizeAnswers(answers);
    const writtenFiles: string[] = [];

    const identity = this.personalizeIdentity(
      this.readText(files.identity, DEFAULT_IDENTITY),
      normalized.agentName || this.readMarkdownField(this.readText(files.identity, DEFAULT_IDENTITY), 'Primary name') || 'Zavorth',
      normalized.avatar,
    );
    this.writeText(files.identity, identity);
    writtenFiles.push(files.identity);

    const user = this.personalizeUser(this.readText(files.user, DEFAULT_USER), normalized);
    this.writeText(files.user, user);
    writtenFiles.push(files.user);

    const soul = this.personalizeSoul(this.readText(files.soul, DEFAULT_SOUL), normalized);
    this.writeText(files.soul, soul);
    writtenFiles.push(files.soul);

    const domain = this.personalizeDomain(this.readText(files.domain, DEFAULT_DOMAIN), normalized);
    this.writeText(files.domain, domain);
    writtenFiles.push(files.domain);

    const learningStyle = this.personalizeLearningStyle(this.readText(files.learningStyle, DEFAULT_LEARNING_STYLE), normalized);
    this.writeText(files.learningStyle, learningStyle);
    writtenFiles.push(files.learningStyle);

    const errorHandling = this.personalizeErrorHandling(this.readText(files.errorHandling, DEFAULT_ERROR_HANDLING), normalized);
    this.writeText(files.errorHandling, errorHandling);
    writtenFiles.push(files.errorHandling);

    const outputFormat = this.personalizeOutputFormat(this.readText(files.outputFormat, DEFAULT_OUTPUT_FORMAT), normalized);
    this.writeText(files.outputFormat, outputFormat);
    writtenFiles.push(files.outputFormat);

    const timeAutomation = this.personalizeTimeAutomation(this.readText(files.timeAutomation, DEFAULT_TIME_AUTOMATION), normalized);
    this.writeText(files.timeAutomation, timeAutomation);
    writtenFiles.push(files.timeAutomation);

    let removedBootstrap = false;
    if (options.completeBootstrap && this.fs.existsSync(files.bootstrap)) {
      this.snapshotText(files.bootstrap, String(this.fs.readFileSync(files.bootstrap, 'utf8') || ''));
      this.fs.unlinkSync(files.bootstrap);
      removedBootstrap = true;
    }

    // Sync agent name to wake words
    const wakeWordSync = new WakeWordSyncService();
    wakeWordSync.syncAgentNameToWakeWords(normalized.agentName).catch((err) => {
      logger.error('Failed to sync agent name to wake words:', err);
    });

    const status = this.getStatus();
    return {
      status,
      writtenFiles,
      removedBootstrap,
      summary: this.buildSummary(normalized, removedBootstrap),
    };
  }

  private resolveFiles(): FirstRunPersonalizationStatus['files'] {
    return {
      identity: path.join(this.projectRoot, 'IDENTITY.md'),
      soul: path.join(this.projectRoot, 'SOUL.md'),
      user: path.join(this.projectRoot, 'USER.md'),
      bootstrap: path.join(this.projectRoot, 'BOOTSTRAP.md'),
      domain: path.join(this.projectRoot, 'DOMAIN.md'),
      learningStyle: path.join(this.projectRoot, 'LEARNING-STYLE.md'),
      errorHandling: path.join(this.projectRoot, 'ERROR-HANDLING.md'),
      outputFormat: path.join(this.projectRoot, 'OUTPUT-FORMAT.md'),
      timeAutomation: path.join(this.projectRoot, 'TIME-AUTOMATION.md'),
    };
  }

  private normalizeAnswers(answers: FirstRunPersonalizationAnswers): NormalizedFirstRunPersonalizationAnswers {
    const preferredAddress = this.clean(answers.preferredAddress) || this.clean(answers.userName) || 'user';
    return {
      agentName: this.clean(answers.agentName) || 'Zavorth',
      avatar: this.clean(answers.avatar) || '',
      userName: this.clean(answers.userName) || preferredAddress,
      preferredAddress,
      primaryLanguage: this.clean(answers.primaryLanguage) || 'en',
      preferredTone: this.clean(answers.preferredTone) || 'articulate, direct, dryly witty',
      responseDensity: this.clean(answers.responseDensity) || 'balanced',
      initiativeLevel: this.clean(answers.initiativeLevel) || 'proactive internally; interrogate risk before execution',
      candorLevel: this.clean(answers.candorLevel) || 'unvarnished intellectual candor',
      challengePreference: this.clean(answers.challengePreference) || 'interrogate weak premises and anticipate downstream risk',
      externalActionPosture: this.clean(answers.externalActionPosture) || 'ask before public or irreversible action',
      domain: this.clean(answers.domain) || 'general',
      learningStyle: this.clean(answers.learningStyle) || 'examples-first',
      errorHandlingDefault: this.clean(answers.errorHandlingDefault) || 'ask-user',
      outputFormatDefault: this.clean(answers.outputFormatDefault) || 'answer-first-then-explain',
      weekendPolicy: this.clean(answers.weekendPolicy) || 'urgent-only',
      timezone: this.clean(answers.timezone) || 'UTC',
    };
  }

  private personalizeIdentity(content: string, agentName: string, avatar: string): string {
    let result = content || DEFAULT_IDENTITY;
    result = this.upsertMarkdownField(result, 'Primary name', agentName);
    result = this.upsertMarkdownField(result, 'Short name', agentName);
    result = this.upsertMarkdownField(result, 'How you introduce yourself', agentName);
    if (avatar) {
      result = this.upsertMarkdownField(result, 'Avatar', avatar);
    }
    return this.ensureTrailingNewline(result);
  }

  private personalizeUser(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_USER;
    result = this.removeMarkdownField(result, 'Primary language');
    result = this.removeMarkdownField(result, 'Preferred tone from the agent');
    result = this.upsertMarkdownField(result, 'Name', answers.userName);
    result = this.upsertMarkdownField(result, 'What to call them', answers.preferredAddress);
    result = this.upsertMarkdownField(result, 'UI language', answers.primaryLanguage);
    result = this.upsertMarkdownField(result, 'Default response density', answers.responseDensity);
    result = this.upsertMarkdownField(result, 'Initiative level', answers.initiativeLevel);
    result = this.upsertMarkdownField(result, 'Candor level', answers.candorLevel);
    result = this.upsertMarkdownField(result, 'How much challenge they want', answers.challengePreference);
    result = this.upsertMarkdownField(result, 'External action posture', answers.externalActionPosture);
    return this.ensureTrailingNewline(result);
  }

  private personalizeSoul(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    const section = [
      '## User Calibration',
      '',
      `- **Preferred tone:** ${answers.preferredTone}`,
      `- **Response density:** ${answers.responseDensity}`,
      `- **Initiative:** ${answers.initiativeLevel}`,
      `- **Candor:** ${answers.candorLevel}`,
      `- **Challenge:** ${answers.challengePreference}`,
      `- **External action posture:** ${answers.externalActionPosture}`,
      '',
      'This section is written by first-run personalization and should be updated when the user recalibrates the relationship.',
    ].join('\n');
    return this.ensureTrailingNewline(this.upsertSection(content || DEFAULT_SOUL, 'User Calibration', section));
  }

  private personalizeDomain(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_DOMAIN;
    result = this.upsertMarkdownField(result, 'Primary domain', answers.domain);
    return this.ensureTrailingNewline(result);
  }

  private personalizeLearningStyle(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_LEARNING_STYLE;
    result = this.upsertMarkdownField(result, 'Preferred learning style', answers.learningStyle);
    return this.ensureTrailingNewline(result);
  }

  private personalizeErrorHandling(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_ERROR_HANDLING;
    result = this.upsertMarkdownField(result, 'Default error handling', answers.errorHandlingDefault);
    return this.ensureTrailingNewline(result);
  }

  private personalizeOutputFormat(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_OUTPUT_FORMAT;
    result = this.upsertMarkdownField(result, 'Default output format', answers.outputFormatDefault);
    return this.ensureTrailingNewline(result);
  }

  private personalizeTimeAutomation(
    content: string,
    answers: NormalizedFirstRunPersonalizationAnswers,
  ): string {
    let result = content || DEFAULT_TIME_AUTOMATION;
    result = this.upsertMarkdownField(result, 'Timezone', answers.timezone);
    result = this.upsertMarkdownField(result, 'Weekend policy', answers.weekendPolicy);
    return this.ensureTrailingNewline(result);
  }

  private buildSummary(
    answers: NormalizedFirstRunPersonalizationAnswers,
    removedBootstrap: boolean,
  ): string[] {
    return [
      `Agent: ${answers.agentName}`,
      `User: ${answers.preferredAddress}`,
      `UI language: ${answers.primaryLanguage}`,
      `Tone: ${answers.preferredTone}`,
      `Density: ${answers.responseDensity}`,
      `Initiative: ${answers.initiativeLevel}`,
      `Domain: ${answers.domain}`,
      `Learning: ${answers.learningStyle}`,
      `Timezone: ${answers.timezone}`,
      `Bootstrap: ${removedBootstrap ? 'completed' : 'retained for review'}`,
    ];
  }

  private removeMarkdownField(content: string, label: string): string {
    const escaped = escapeRegExp(label);
    const pattern = new RegExp(`^[ \\t]*-[ \\t]+\\*\\*${escaped}:\\*\\*.*(?:\\r?\\n|$)`, 'gm');
    return content.replace(pattern, '');
  }

  private upsertMarkdownField(content: string, label: string, value: string): string {
    const escaped = escapeRegExp(label);
    const pattern = new RegExp(`(^[ \\t]*-[ \\t]+\\*\\*${escaped}:\\*\\*)[ \\t]*(.*)$`, 'm');
    if (pattern.test(content)) {
      return content.replace(pattern, `$1 ${value}`);
    }
    const lines = content.trimEnd().split(/\r?\n/);
    lines.push(`- **${label}:** ${value}`);
    return lines.join('\n');
  }

  private upsertSection(content: string, title: string, section: string): string {
    const escaped = escapeRegExp(title);
    const pattern = new RegExp(`(^##\\s+${escaped}\\s*$)[\\s\\S]*...(...=^##\\s+|\\s*$)`, 'm');
    if (pattern.test(content)) {
      return content.replace(pattern, section);
    }
    return `${content.trimEnd()}\n\n${section}`;
  }

  private readMarkdownField(content: string, label: string): string {
    const escaped = escapeRegExp(label);
    const match = content.match(new RegExp(`^[ \\t]*-[ \\t]+\\*\\*${escaped}:\\*\\*[ \\t]*(.*)$`, 'm'));
    const value = String(match?.[1] || '').trim();
    if (!value || value.toLowerCase() === 'optional') {
      return '';
    }
    return value;
  }

  /** True when the field exists in the document, even with an empty value. */
  private hasMarkdownField(content: string, label: string): boolean {
    const escaped = escapeRegExp(label);
    return new RegExp(`^[ \\t]*-[ \\t]+\\*\\*${escaped}:\\*\\*`, 'm').test(content);
  }

  private readText(filePath: string, fallback: string): string {
    try {
      if (!this.fs.existsSync(filePath)) {
        return fallback;
      }
      return String(this.fs.readFileSync(filePath, 'utf8') || '');
    } catch (error: unknown) {logger.warn('[First Run Personalization] filesystem operation failed', error); return fallback; }
  }

  private writeText(filePath: string, content: string): void {
    const normalized = this.ensureTrailingNewline(content);
    if (this.fs.existsSync(filePath)) {
      const current = String(this.fs.readFileSync(filePath, 'utf8') || '');
      if (current === normalized) {
        return;
      }
      this.snapshotText(filePath, current);
    }
    this.fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.fs.writeFileSync(filePath, normalized, 'utf8');
  }

  /**
   * Keeps a bounded local history of persona files before they are rewritten.
   *
   * The files are deliberately outside version control because they contain
   * installation-specific identity and user data. A local snapshot is the
   * rollback path that does not put that data in git.
   */
  private snapshotText(filePath: string, content: string): void {
    const snapshotDir = path.join(this.projectRoot, PERSONA_SNAPSHOT_DIRECTORY);
    this.fs.mkdirSync(snapshotDir, { recursive: true });
    const baseName = path.basename(filePath);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapshotPath = path.join(snapshotDir, `${baseName}.${stamp}.bak`);
    this.fs.writeFileSync(snapshotPath, content, 'utf8');
    this.pruneSnapshots(snapshotDir, baseName);
  }

  private pruneSnapshots(snapshotDir: string, baseName: string): void {
    try {
      const prefix = `${baseName}.`;
      const snapshots = this.fs
        .readdirSync(snapshotDir)
        .map((entry) => String(entry))
        .filter((entry) => entry.startsWith(prefix) && entry.endsWith('.bak'))
        .sort();
      const excess = snapshots.length - PERSONA_SNAPSHOT_RETENTION;
      for (const entry of snapshots.slice(0, Math.max(0, excess))) {
        try {
          this.fs.unlinkSync(path.join(snapshotDir, entry));
        } catch (error: unknown) {
          logger.warn('[First Run Personalization] failed to prune persona snapshot', error);
        }
      }
    } catch (error: unknown) {
      logger.warn('[First Run Personalization] failed to enumerate persona snapshots', error);
    }
  }

  private clean(value: string | null | undefined): string {
    return String(value || '').replace(/\r?\n/g, ' ').trim();
  }

  private ensureTrailingNewline(content: string): string {
    return `${content.trimEnd()}\n`;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+...^${}()|[\]\\]/g, '\\$&');
}
