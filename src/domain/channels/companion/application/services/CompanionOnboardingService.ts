import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import {
  CompanionProfileValidationError,
  DEFAULT_BRIEF_TIME,
  DEFAULT_QUIET_HOURS,
  HH_MM_PATTERN,
  type CompanionDiscoveryCandidate,
  type CompanionProfile,
  type CompanionSetupProposal,
  type ICompanionDiscoverySource,
} from '../../contracts/CompanionProfileContracts.js';
import { CompanionProfileService } from './CompanionProfileService.js';

export interface CompanionOnboardingServiceOptions {
  readonly profileService?: CompanionProfileService;
  readonly discoverySources?: readonly ICompanionDiscoverySource[];
  readonly now?: () => Date;
}

export interface CompanionOnboardingApplyInput {
  readonly watchSources?: readonly string[];
  readonly briefTime?: string;
  readonly quietStart?: string;
  readonly quietEnd?: string;
  readonly notes?: Record<string, unknown>;
}

const CARD_LIST_MAX = 8;
const QUESTION_CAP = 2;
const QUESTION_CONNECTORS = 'Which tools or connectors do you open every day?';
const QUESTION_REPOSITORIES = 'Which project should Thea follow closely?';

/**
 * The U0.5 discovery ladder: run every injected discovery source, fold the
 * outcome into ONE proposal card carrying at most two questions, and write
 * the profile only when the operator answers with the single "yes" that is
 * `/companion apply`. A failing source logs loudly and never kills the rest.
 */
export class CompanionOnboardingService {
  private readonly profileService: CompanionProfileService;
  private readonly discoverySources: readonly ICompanionDiscoverySource[];
  private readonly now: () => Date;

  public constructor(options: CompanionOnboardingServiceOptions = {}) {
    this.profileService = options.profileService ?? new CompanionProfileService();
    this.discoverySources = options.discoverySources ?? [];
    this.now = options.now ?? (() => new Date());
  }

  public getProfile(): CompanionProfile | null {
    return this.profileService.getProfile();
  }

  public async buildProposal(): Promise<CompanionSetupProposal> {
    const candidates = await this.discoverCandidates();
    const questions = this.buildQuestions(candidates);
    return {
      candidates,
      questions,
      card: this.buildCard(candidates, questions),
    };
  }

  public async applyProposal(input: CompanionOnboardingApplyInput = {}): Promise<CompanionProfile> {
    const briefTime = input.briefTime ?? DEFAULT_BRIEF_TIME;
    const quietStart = input.quietStart ?? DEFAULT_QUIET_HOURS.start;
    const quietEnd = input.quietEnd ?? DEFAULT_QUIET_HOURS.end;
    const issues: string[] = [];
    if (!HH_MM_PATTERN.test(briefTime)) {
      issues.push(`briefTime: "${briefTime}" is not a valid 24-hour HH:MM time.`);
    }
    if (!HH_MM_PATTERN.test(quietStart)) {
      issues.push(`quietStart: "${quietStart}" is not a valid 24-hour HH:MM time.`);
    }
    if (!HH_MM_PATTERN.test(quietEnd)) {
      issues.push(`quietEnd: "${quietEnd}" is not a valid 24-hour HH:MM time.`);
    }
    if (issues.length > 0) {
      throw new CompanionProfileValidationError(issues);
    }
    const watchSources =
      input.watchSources !== undefined
        ? input.watchSources
        : (await this.discoverCandidates()).map((candidate) => candidate.id);
    const profile: CompanionProfile = {
      version: 1,
      watchSources: [...watchSources],
      briefTime,
      quietHours: { start: quietStart, end: quietEnd },
      onboardedAt: this.now().toISOString(),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    };
    return this.profileService.saveProfile(profile);
  }

  private async discoverCandidates(): Promise<CompanionDiscoveryCandidate[]> {
    const candidates: CompanionDiscoveryCandidate[] = [];
    const seen = new Set<string>();
    for (const source of this.discoverySources) {
      let discovered: readonly CompanionDiscoveryCandidate[];
      try {
        discovered = await source.discover();
      } catch (error: unknown) {
        logger.error(
          `[CompanionOnboarding] A discovery source of kind '${source.sourceKind}' failed; it was skipped so the remaining sources still run.`,
          { error: error instanceof Error ? error.message : String(error) },
        );
        continue;
      }
      for (const candidate of discovered) {
        const key = `${candidate.kind}:${candidate.id}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        candidates.push(candidate);
      }
    }
    return candidates;
  }

  private buildQuestions(candidates: readonly CompanionDiscoveryCandidate[]): string[] {
    const questions: string[] = [];
    if (!candidates.some((candidate) => candidate.kind === 'connector')) {
      questions.push(QUESTION_CONNECTORS);
    }
    if (!candidates.some((candidate) => candidate.kind === 'repository')) {
      questions.push(QUESTION_REPOSITORIES);
    }
    return questions.slice(0, QUESTION_CAP);
  }

  private buildCard(
    candidates: readonly CompanionDiscoveryCandidate[],
    questions: readonly string[],
  ): string {
    const connectors = candidates.filter((candidate) => candidate.kind === 'connector');
    const repositories = candidates.filter((candidate) => candidate.kind === 'repository');
    return [
      'Thea companion setup proposal',
      `Watch: ${this.formatCount(connectors.length, 'connector', 'connectors')} (${this.formatList(connectors.map((candidate) => candidate.id))}), ` +
        `${this.formatCount(repositories.length, 'repository', 'repositories')} (${this.formatList(repositories.map((candidate) => candidate.label))})`,
      `Daily brief at ${DEFAULT_BRIEF_TIME}`,
      `Quiet hours ${DEFAULT_QUIET_HOURS.start} - ${DEFAULT_QUIET_HOURS.end}`,
      ...questions.map((question) => `Question: ${question}`),
      'Say yes (or run /companion apply) to save; override anything in your reply.',
    ].join('\n');
  }

  private formatCount(count: number, singular: string, plural: string): string {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  private formatList(values: readonly string[], max: number = CARD_LIST_MAX): string {
    if (values.length === 0) {
      return 'none';
    }
    if (values.length > max) {
      return `${values.slice(0, max).join(', ')}, …`;
    }
    return values.join(', ');
  }
}
