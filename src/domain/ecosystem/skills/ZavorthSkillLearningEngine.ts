import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';

export interface TrajectoryTurn {
  turnIndex: number;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: Array<{ name: string; args: Record<string, unknown>; result?: unknown }>;
}

export interface SynthesizedSkillPackage {
  name: string;
  description: string;
  category: string;
  frontmatter: Record<string, unknown>;
  skillMarkdown: string;
  referenceFiles?: Array<{ relativePath: string; content: string }>;
  steps?: Array<string>;
}

export interface ISkillLearningEngine {
  synthesizeSkillFromTrajectory(
    trajectory: Array<TrajectoryTurn>,
    options?: { skillName?: string; domainContext?: string; scrubSecrets?: boolean }
  ): Promise<SynthesizedSkillPackage>;
  exportToSkillDirectory(pkg: SynthesizedSkillPackage, targetDir: string): Promise<string>;
}

interface SecretScrubPattern {
  name: string;
  regex: RegExp;
  replacement: string;
}

/**
 * Autonomous Experiential Skill Synthesizer (R4).
 * Extracts procedural knowledge, tool patterns, and structured guidance from agent trajectories,
 * scrubs sensitive credentials, and packages clean, standard-compliant SKILL.md bundles.
 */
export class ZavorthSkillLearningEngine implements ISkillLearningEngine {
  private readonly secretPatterns: SecretScrubPattern[] = [
    // OpenAI / Anthropic / AI Studio API Keys
    {
      name: 'OpenAI API Key',
      regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g,
      replacement: '[REDACTED_API_KEY]',
    },
    {
      name: 'Anthropic API Key',
      regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
      replacement: '[REDACTED_API_KEY]',
    },
    {
      name: 'Google AI API Key',
      regex: /\bAIza[0-9A-Za-z_-]{30,40}\b/g,
      replacement: '[REDACTED_API_KEY]',
    },
    // JWT Tokens (3 base64url segments separated by dots)
    {
      name: 'JSON Web Token',
      regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
      replacement: '[REDACTED_JWT]',
    },
    // Bearer Authorization Header values
    {
      name: 'Bearer Token',
      regex: /\bBearer\s+[A-Za-z0-9_\-.~+/]+=*\b/gi,
      replacement: 'Bearer [REDACTED_TOKEN]',
    },
    // Private Key Blocks (RSA, EC, DSA, OPENSSH)
    {
      name: 'Private Key Block',
      regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
      replacement: '[REDACTED_PRIVATE_KEY]',
    },
    // AWS Access Key IDs
    {
      name: 'AWS Access Key ID',
      regex: /\b(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}\b/g,
      replacement: '[REDACTED_AWS_KEY]',
    },
    // Generic Key/Token key-value assignments
    {
      name: 'Generic Key Assignment',
      regex: /(\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|secret[_-]?key|client[_-]?secret)\b\s*[:=]\s*["']?)([A-Za-z0-9_\-.~+/]{16,})(["']?)/gi,
      replacement: '$1[REDACTED_SECRET]$3',
    },
    // Passwords in key-value format
    {
      name: 'Password Assignment',
      regex: /(\b(?:password|passwd|pwd|secret)\b\s*[:=]\s*["'])([^"'\r\n]{4,})(["'])/gi,
      replacement: '$1[REDACTED_PASSWORD]$3',
    },
  ];

  /**
   * Sanitizes all occurrences of known secret and credential patterns from text.
   */
  public scrubSecrets(text: string): string {
    if (!text || typeof text !== 'string') {
      return '';
    }

    let result = text;
    for (const pattern of this.secretPatterns) {
      result = result.replace(pattern.regex, pattern.replacement);
    }
    return result;
  }

  /**
   * Recursively sanitizes secrets from any data structure.
   */
  public scrubObject<T>(input: T): T {
    if (input === null || input === undefined) {
      return input;
    }

    if (typeof input === 'string') {
      return this.scrubSecrets(input) as unknown as T;
    }

    if (Array.isArray(input)) {
      return input.map((item: unknown) => this.scrubObject(item)) as unknown as T;
    }

    if (typeof input === 'object') {
      const sanitized: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
        sanitized[key] = this.scrubObject(value);
      }
      return sanitized as T;
    }

    return input;
  }

  /**
   * Synthesizes a reusable skill package from a multi-turn agent trajectory.
   */
  public async synthesizeSkillFromTrajectory(
    trajectory: Array<TrajectoryTurn>,
    options?: { skillName?: string; domainContext?: string; scrubSecrets?: boolean }
  ): Promise<SynthesizedSkillPackage> {
    if (!Array.isArray(trajectory) || trajectory.length === 0) {
      throw new Error('Cannot synthesize skill: Trajectory turns array is empty.');
    }

    const shouldScrub = options?.scrubSecrets !== false;
    const processedTrajectory: Array<TrajectoryTurn> = shouldScrub
      ? this.scrubObject(trajectory)
      : trajectory;

    const sortedTurns = [...processedTrajectory].sort((a, b) => a.turnIndex - b.turnIndex);

    const userTurns = sortedTurns.filter((turn) => turn.role === 'user');
    const assistantTurns = sortedTurns.filter((turn) => turn.role === 'assistant');
    const toolTurns = sortedTurns.filter((turn) => turn.role === 'tool' || (turn.toolCalls && turn.toolCalls.length > 0));

    const skillName = options?.skillName
      ? this.sanitizeSkillName(options.skillName)
      : this.deriveSkillName(userTurns, toolTurns);

    const category = this.deriveCategory(toolTurns, options?.domainContext);
    const description = this.deriveDescription(userTurns, assistantTurns, skillName);
    const steps = this.extractProceduralSteps(sortedTurns);
    const toolSignatures = this.extractToolSignatures(sortedTurns);
    const triggers = this.extractTriggers(userTurns, skillName);

    const frontmatter: Record<string, unknown> = {
      name: skillName,
      description,
      version: '1.0.0',
      category,
      triggers,
      tools: toolSignatures.map((ts) => ts.name),
      author: 'ZavorthSkillLearningEngine',
      createdAt: new Date().toISOString(),
    };

    const referenceFiles = this.generateReferenceFiles(skillName, toolSignatures, sortedTurns);
    const skillMarkdown = this.generateSkillMarkdown({
      name: skillName,
      description,
      category,
      frontmatter,
      steps,
      referenceFiles,
    });

    return {
      name: skillName,
      description,
      category,
      frontmatter,
      skillMarkdown,
      referenceFiles,
      steps,
    };
  }

  /**
   * Exports the synthesized skill package into a target directory structure.
   */
  public async exportToSkillDirectory(
    pkg: SynthesizedSkillPackage,
    targetDir: string
  ): Promise<string> {
    if (!pkg || !pkg.name) {
      throw new Error('Invalid skill package provided for export.');
    }

    if (!targetDir || typeof targetDir !== 'string') {
      throw new Error('Target directory path must be a valid non-empty string.');
    }

    const resolvedTarget = path.resolve(targetDir);
    fs.mkdirSync(resolvedTarget, { recursive: true });

    // Write primary SKILL.md
    const skillMdPath = path.join(resolvedTarget, 'SKILL.md');
    fs.writeFileSync(skillMdPath, pkg.skillMarkdown, 'utf8');

    // Write all supporting reference and step files
    if (pkg.referenceFiles && pkg.referenceFiles.length > 0) {
      for (const refFile of pkg.referenceFiles) {
        const fullFilePath = path.join(resolvedTarget, refFile.relativePath);
        const parentDir = path.dirname(fullFilePath);
        fs.mkdirSync(parentDir, { recursive: true });
        fs.writeFileSync(fullFilePath, refFile.content, 'utf8');
      }
    }

    // Write dedicated steps guide if steps array is present
    if (pkg.steps && pkg.steps.length > 0) {
      const stepsDirPath = path.join(resolvedTarget, 'steps');
      fs.mkdirSync(stepsDirPath, { recursive: true });
      const stepsPlanPath = path.join(stepsDirPath, 'execution_plan.md');
      if (!fs.existsSync(stepsPlanPath)) {
        const stepsContent = [
          `# Procedural Execution Plan: ${pkg.name}`,
          '',
          ...pkg.steps.map((step, idx) => `### Step ${idx + 1}\n${step}\n`),
        ].join('\n');
        fs.writeFileSync(stepsPlanPath, stepsContent, 'utf8');
      }
    }

    return resolvedTarget;
  }

  /**
   * Extracts procedural execution steps from trajectory turns.
   */
  public extractProceduralSteps(turns: Array<TrajectoryTurn>): Array<string> {
    const steps: Array<string> = [];
    const currentStepDesc = '';

    for (const turn of turns) {
      if (turn.role === 'user' && !currentStepDesc) {
        const goalSnippet = turn.content.trim().split('\n')[0].replace(/^[#\s*-]+/, '');
        if (goalSnippet) {
          steps.push(`Identify objective: ${goalSnippet}`);
        }
      }

      if (turn.toolCalls && turn.toolCalls.length > 0) {
        for (const call of turn.toolCalls) {
          const argKeys = Object.keys(call.args || {});
          const argSummary = argKeys.length > 0 ? ` with parameters [${argKeys.join(', ')}]` : '';
          steps.push(`Execute tool '${call.name}'${argSummary} to process necessary state.`);
        }
      }

      if (turn.role === 'assistant') {
        const lines = turn.content.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (/^(?:step\s*\d+|[0-9]+\.)\s+/i.test(trimmed)) {
            steps.push(trimmed.replace(/^(?:step\s*\d+[:.-]?|[0-9]+[.)])\s*/i, ''));
          }
        }
      }
    }

    if (steps.length === 0) {
      steps.push('Analyze incoming task request and validate inputs.');
      steps.push('Execute required operational tools to achieve the desired state.');
      steps.push('Verify operational outputs and return final result.');
    }

    // Deduplicate adjacent identical steps
    const deduped: Array<string> = [];
    for (const step of steps) {
      if (deduped.length === 0 || deduped[deduped.length - 1] !== step) {
        deduped.push(step);
      }
    }

    return deduped;
  }

  /**
   * Extracts unique tool signatures and usage statistics from trajectory.
   */
  public extractToolSignatures(
    turns: Array<TrajectoryTurn>
  ): Array<{ name: string; count: number; sampleArgs: Record<string, unknown> }> {
    const toolMap = new Map<string, { count: number; sampleArgs: Record<string, unknown> }>();

    for (const turn of turns) {
      if (turn.toolCalls && turn.toolCalls.length > 0) {
        for (const call of turn.toolCalls) {
          const existing = toolMap.get(call.name);
          if (existing) {
            existing.count += 1;
          } else {
            toolMap.set(call.name, {
              count: 1,
              sampleArgs: { ...(call.args || {}) },
            });
          }
        }
      }
    }

    const signatures: Array<{ name: string; count: number; sampleArgs: Record<string, unknown> }> = [];
    for (const [name, info] of toolMap.entries()) {
      signatures.push({
        name,
        count: info.count,
        sampleArgs: info.sampleArgs,
      });
    }

    return signatures;
  }

  /**
   * Generates clean SKILL.md markdown with YAML frontmatter header.
   */
  private generateSkillMarkdown(pkg: {
    name: string;
    description: string;
    category: string;
    frontmatter: Record<string, unknown>;
    steps?: Array<string>;
    referenceFiles?: Array<{ relativePath: string; content: string }>;
  }): string {
    const yamlHeader = yaml.dump(pkg.frontmatter, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
      forceQuotes: false,
    });

    const stepsSection = pkg.steps && pkg.steps.length > 0
      ? pkg.steps.map((step, idx) => `${idx + 1}. ${step}`).join('\n')
      : '1. Execute primary action based on domain context.';

    const toolsSection = Array.isArray(pkg.frontmatter.tools) && pkg.frontmatter.tools.length > 0
      ? (pkg.frontmatter.tools as string[]).map((t) => `- \`${t}\``).join('\n')
      : '- No external tools required.';

    return [
      '---',
      yamlHeader.trim(),
      '---',
      '',
      `# ${pkg.name}`,
      '',
      '## Overview',
      pkg.description,
      '',
      '## Category',
      `\`${pkg.category}\``,
      '',
      '## Required Tools',
      toolsSection,
      '',
      '## Procedural Execution Steps',
      stepsSection,
      '',
      '## Error Recovery & Resilience',
      '- If tool execution fails, verify input arguments and retry with corrected boundaries.',
      '- Inspect error logs and consult references for standard fallback policies.',
      '',
      '## Best Practices',
      '- Ensure all external inputs are scrubbed of credentials before processing.',
      '- Maintain atomic state transformations and verify intermediate results.',
      '',
    ].join('\n');
  }

  /**
   * Generates supporting reference documents for the skill package.
   */
  private generateReferenceFiles(
    skillName: string,
    toolSignatures: Array<{ name: string; count: number; sampleArgs: Record<string, unknown> }>,
    _turns: Array<TrajectoryTurn>
  ): Array<{ relativePath: string; content: string }> {
    const references: Array<{ relativePath: string; content: string }> = [];

    // Reference 1: Tool usage patterns
    if (toolSignatures.length > 0) {
      const toolDocs = toolSignatures.map((sig) => {
        const sampleJson = JSON.stringify(sig.sampleArgs, null, 2);
        return [
          `### Tool: \`${sig.name}\``,
          `- Invocations observed: ${sig.count}`,
          '- Sample Arguments:',
          '```json',
          sampleJson,
          '```',
        ].join('\n');
      }).join('\n\n');

      references.push({
        relativePath: 'references/tool_patterns.md',
        content: [
          `# Tool Reference Guide for ${skillName}`,
          '',
          'This document details the observed tool usage patterns and parameter structures extracted from execution trajectories.',
          '',
          toolDocs,
          '',
        ].join('\n'),
      });
    }

    // Reference 2: Operational guidelines
    references.push({
      relativePath: 'references/guidelines.md',
      content: [
        `# Operational Guidelines: ${skillName}`,
        '',
        '## Execution Protocol',
        '1. Validate environment readiness and configuration keys.',
        '2. Follow sequential step order as documented in SKILL.md.',
        '3. Log diagnostic events when unexpected state arises.',
        '',
        '## Safety & Security Invariants',
        '- Never expose unredacted secrets or private tokens in execution output.',
        '- Ensure all filesystem operations operate strictly within designated target roots.',
        '',
      ].join('\n'),
    });

    return references;
  }

  private sanitizeSkillName(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'learned-skill';
  }

  private deriveSkillName(userTurns: Array<TrajectoryTurn>, toolTurns: Array<TrajectoryTurn>): string {
    if (userTurns.length > 0 && userTurns[0].content) {
      const firstLine = userTurns[0].content.trim().split('\n')[0];
      const words = firstLine
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .slice(0, 4)
        .join('-');
      if (words.length >= 3) {
        return this.sanitizeSkillName(words);
      }
    }

    if (toolTurns.length > 0 && toolTurns[0].toolCalls && toolTurns[0].toolCalls.length > 0) {
      return this.sanitizeSkillName(`learned-${toolTurns[0].toolCalls[0].name}`);
    }

    return 'learned-operational-skill';
  }

  private deriveCategory(toolTurns: Array<TrajectoryTurn>, domainContext?: string): string {
    if (domainContext && typeof domainContext === 'string' && domainContext.trim()) {
      return domainContext.trim().toLowerCase();
    }

    const toolNames = new Set<string>();
    for (const turn of toolTurns) {
      if (turn.toolCalls) {
        for (const call of turn.toolCalls) {
          toolNames.add(call.name.toLowerCase());
        }
      }
    }

    for (const tool of toolNames) {
      if (tool.includes('file') || tool.includes('read') || tool.includes('write')) {
        return 'filesystem';
      }
      if (tool.includes('git') || tool.includes('code') || tool.includes('compile') || tool.includes('test')) {
        return 'development';
      }
      if (tool.includes('http') || tool.includes('fetch') || tool.includes('web') || tool.includes('scrape')) {
        return 'networking';
      }
      if (tool.includes('db') || tool.includes('sql') || tool.includes('query')) {
        return 'database';
      }
      if (tool.includes('process') || tool.includes('exec') || tool.includes('command') || tool.includes('shell')) {
        return 'system-administration';
      }
    }

    return 'automation';
  }

  private deriveDescription(
    userTurns: Array<TrajectoryTurn>,
    assistantTurns: Array<TrajectoryTurn>,
    skillName: string
  ): string {
    if (userTurns.length > 0 && userTurns[0].content.trim()) {
      const summary = userTurns[0].content.trim().split('\n')[0];
      return `Autonomous procedural skill learned from trajectory to execute: ${summary.slice(0, 140)}`;
    }

    if (assistantTurns.length > 0 && assistantTurns[0].content.trim()) {
      const summary = assistantTurns[0].content.trim().split('\n')[0];
      return `Synthesized skill capability for: ${summary.slice(0, 140)}`;
    }

    return `Autonomous procedural skill for ${skillName} synthesized by ZavorthSkillLearningEngine.`;
  }

  private extractTriggers(userTurns: Array<TrajectoryTurn>, skillName: string): Array<string> {
    const triggers = new Set<string>();
    triggers.add(skillName.replace(/-/g, ' '));

    for (const turn of userTurns) {
      const firstLine = turn.content.trim().split('\n')[0];
      if (firstLine && firstLine.length < 80) {
        triggers.add(firstLine);
      }
    }

    return Array.from(triggers).slice(0, 5);
  }
}
