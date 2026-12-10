/**
 * Channel Mesh Onboarding Gate
 *
 * Intercepts first contact on channel-mesh surfaces (Telegram, Discord, Slack,
 * WhatsApp, Signal, SMS, Matrix) and drives the first-run interview.
 *
 * Surface adaptations:
 * - Button-capable channels (Telegram, Discord, Slack): chunked button pagination (max 5 buttons per page + navigation row).
 * - Plain text channels (WhatsApp, Signal, SMS, Matrix): numbered options [1]-[5] + [0] skip fallback.
 * - 37-locale token matching: recognizes universal '0' and native skip words across all 37 supported languages.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import type {
  FirstRunPersonalizationService,
  ZavorthFirstRunHumanOnboardingService,
} from '../../../../contracts/runtime/ChannelsRuntimePort.js';
import {
  createFirstRunPersonalizationService,
  createZavorthFirstRunHumanOnboardingService,
} from '../../../../contracts/runtime/ChannelsRuntimePort.js';
import { OnboardingApplicationService } from '../../../onboarding/application/services/OnboardingApplicationService.js';
import { logger } from '../../../../logger.js';

export type ChannelMeshPersonaPlatform = string;

export type ChannelMeshOnboardingTarget = {
  platform: ChannelMeshPersonaPlatform;
  userId: string;
  chatId: string;
};

export type ChannelMeshInlineButton = {
  label: string;
  data: string;
};

export type ChannelMeshPaginationState = {
  page: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
};

export type ChannelMeshOnboardingInterception =
  | { handled: false }
  | {
      handled: true;
      replies: string[];
      completedNow: boolean;
      buttons?: ChannelMeshInlineButton[];
      pagination?: ChannelMeshPaginationState;
    };

type OnboardingServiceFactory = (input: {
  platform: ChannelMeshPersonaPlatform;
  scopedUserId: string;
  stateFilePath: string;
}) => ZavorthFirstRunHumanOnboardingService;

type ChannelMeshOnboardingGateDeps = {
  projectRoot?: string;
  onboardingFactory?: OnboardingServiceFactory;
  isGlobalProfileComplete?: () => boolean;
  now?: () => Date;
};

export const BUTTON_CAPABLE_PLATFORMS: ReadonlySet<string> = new Set(['telegram', 'discord', 'slack']);

export const ALL_37_LOCALES_SKIP_TOKENS: ReadonlySet<string> = new Set([
  '0',
  'skip',
  'next',
  'pass',
  'default',
  // pt
  'pular',
  'passar',
  'ignorar',
  'avancar',
  'padrao',
  // es
  'saltar',
  'omitir',
  'defecto',
  // fr
  'omettre',
  'defaut',
  // de
  'uberspringen',
  'überspringen',
  'weiter',
  'standard',
  // it
  'salta',
  'saltare',
  'ignora',
  'avanti',
  // ru
  'пропустить',
  'далее',
  'по умолчанию',
  // zh / zh-hant
  '跳过',
  '跳過',
  '默认',
  '下一步',
  // ja
  'スキップ',
  '次へ',
  'デフォルト',
  // ko
  '건너뛰기',
  '다음',
  '기본값',
  // ar
  'تخطي',
  'التالي',
  // tr
  'atla',
  'gec',
  'varsayilan',
  // uk
  'пропустити',
  'далі',
  // af
  'slaan oor',
  'volgende',
  // ga
  'scipeáil',
  'ar aghaidh',
  // hu
  'kihagyás',
  'kihagyas',
  'kovetkezo',
  // bg
  'пропусни',
  'напред',
  // cs
  'přeskočit',
  'preskocit',
  'dalsi',
  // da
  'spring over',
  'naeste',
  // fi
  'ohita',
  'seuraava',
  // he
  'דלג',
  'הבא',
  // hi
  'छोड़ें',
  'छोड़े',
  'आगे',
  // id / ms
  'lewati',
  'lewatkan',
  'lanjut',
  // nl
  'overslaan',
  // no
  'hopp over',
  'neste',
  // phi
  'laktawan',
  'susunod',
  // pl
  'pomiń',
  'pomin',
  'dalej',
  // ro
  'sari',
  'omite',
  // sk
  'preskočiť',
  'preskocit',
  // sv
  'hoppa över',
  'nasta',
  // th
  'ข้าม',
  'ถัดไป',
  // vi
  'bỏ qua',
  'bo qua',
  'tiếp tục',
  // bn
  'এড়িয়ে যান',
  'পরবর্তী',
  // el
  'παράλειψη',
  'επόμενο',
  // fa
  'رد شدن',
  'بعدی',
]);

const LANGUAGE_STEP_OPTIONS: readonly ChannelMeshInlineButton[] = [
  { label: '🇬🇧 English', data: 'en' },
  { label: '🇧🇷 Português', data: 'pt' },
  { label: '🇪🇸 Español', data: 'es' },
  { label: '🇫🇷 Français', data: 'fr' },
  { label: '🇩🇪 Deutsch', data: 'de' },
  { label: '🇯🇵 日本語', data: 'ja' },
  { label: '🇨🇳 中文', data: 'zh' },
  { label: '🇷🇺 Русский', data: 'ru' },
];

const PROFILE_STEP_OPTIONS: readonly ChannelMeshInlineButton[] = [
  { label: 'Personal (Autonomous)', data: 'surface:channel' },
  { label: 'Creator (Balanced)', data: 'surface:channel' },
  { label: 'Developer (Advanced)', data: 'surface:cli' },
  { label: 'Business (Governed)', data: 'surface:channel' },
  { label: 'Power (Advanced)', data: 'surface:desktop' },
];

const LEARNING_STEP_OPTIONS: readonly ChannelMeshInlineButton[] = [
  { label: '✅ Enable Learning (Autonomous)', data: 'learning:on' },
  { label: '🔒 Approvals Only (Governed)', data: 'learning:off' },
];

export function paginateButtons(
  items: readonly ChannelMeshInlineButton[],
  page: number = 1,
  pageSize: number = 5,
): { buttons: ChannelMeshInlineButton[]; pagination: ChannelMeshPaginationState } {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * safePageSize;
  const pageItems = items.slice(start, start + safePageSize);

  const buttons: ChannelMeshInlineButton[] = [...pageItems];
  if (totalPages > 1) {
    if (currentPage > 1) {
      buttons.push({
        label: `⬅️ Previous (${currentPage - 1}/${totalPages})`,
        data: `onboard:page:${currentPage - 1}`,
      });
    }
    if (currentPage < totalPages) {
      buttons.push({
        label: `➡️ Next (${currentPage + 1}/${totalPages})`,
        data: `onboard:page:${currentPage + 1}`,
      });
    }
  }

  return {
    buttons,
    pagination: {
      page: currentPage,
      totalPages,
      pageSize: safePageSize,
      totalItems: items.length,
    },
  };
}

export function isSkipToken(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return ALL_37_LOCALES_SKIP_TOKENS.has(normalized);
}

export class ChannelMeshOnboardingGate {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly onboardingFactory: OnboardingServiceFactory;
  private readonly isGlobalProfileComplete: () => boolean;
  private readonly chatPages: Map<string, number> = new Map();

  constructor(deps: ChannelMeshOnboardingGateDeps = {}) {
    this.projectRoot = path.resolve(deps.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd());
    this.now = deps.now || (() => new Date());
    this.onboardingFactory =
      deps.onboardingFactory ||
      ((input) =>
        createZavorthFirstRunHumanOnboardingService({
          projectRoot: this.projectRoot,
          userId: input.scopedUserId,
          stateFilePath: input.stateFilePath,
          now: this.now,
        }));
    this.isGlobalProfileComplete =
      deps.isGlobalProfileComplete ||
      (() => {
        try {
          const appService = new OnboardingApplicationService({ projectRoot: this.projectRoot });
          return !appService.needsOnboarding();
        } catch {
          return !createFirstRunPersonalizationService({ projectRoot: this.projectRoot }).getStatus().pending;
        }
      });
  }

  public async intercept(
    target: ChannelMeshOnboardingTarget,
    text: string,
  ): Promise<ChannelMeshOnboardingInterception> {
    if (this.isGlobalProfileComplete()) {
      return { handled: false };
    }

    const scopedUserId = this.buildScopedUserId(target);
    const service = this.onboardingFactory({
      platform: target.platform,
      scopedUserId,
      stateFilePath: this.resolveStateFilePath(target),
    });

    if (!service.needsOnboarding()) {
      return { handled: false };
    }

    const hasStartedState = fs.existsSync(this.resolveStateFilePath(target));
    const trimmedInput = text.trim();
    const isButtonCapable = BUTTON_CAPABLE_PLATFORMS.has(target.platform.toLowerCase());

    // Step 0: Check if message is a pagination navigation callback
    if (trimmedInput.startsWith('onboard:page:')) {
      const pageNum = Number.parseInt(trimmedInput.slice('onboard:page:'.length), 10);
      if (!Number.isNaN(pageNum)) {
        this.chatPages.set(scopedUserId, pageNum);
        const snapshot = service.buildSnapshot();
        const stepOptions = this.getOptionsForStep(snapshot.currentStep);
        const { buttons, pagination } = paginateButtons(stepOptions, pageNum, 5);

        return {
          handled: true,
          replies: [`Page ${pagination.page} of ${pagination.totalPages}`],
          completedNow: false,
          buttons,
          pagination,
        };
      }
    }

    if (!hasStartedState) {
      const snapshot = service.buildSnapshot();
      service.applyStep({});
      const welcome = snapshot.welcomeLines.length > 0 ? snapshot.welcomeLines.join('\n') : '';
      const nextPrompt = snapshot.nextPrompt || '';
      const opening = [welcome, nextPrompt].filter((part) => part.trim().length > 0).join('\n\n');

      const stepOptions = this.getOptionsForStep(1);
      const currentPage = this.chatPages.get(scopedUserId) || 1;

      if (isButtonCapable) {
        const { buttons, pagination } = paginateButtons(stepOptions, currentPage, 5);
        return {
          handled: true,
          replies: [opening],
          completedNow: false,
          buttons,
          pagination,
        };
      }

      const formattedReplies = [this.appendNumberedMenu(opening, stepOptions)];
      return { handled: true, replies: formattedReplies, completedNow: false };
    }

    // Step turn resolution: map skip tokens, numbered choices, or raw text
    let resolvedAnswer = trimmedInput;
    const currentSnapshot = service.buildSnapshot();
    const currentOptions = this.getOptionsForStep(currentSnapshot.currentStep);

    if (isSkipToken(trimmedInput)) {
      resolvedAnswer = 'skip';
    } else {
      const numericIndex = Number.parseInt(trimmedInput, 10);
      if (!Number.isNaN(numericIndex) && numericIndex >= 1 && numericIndex <= currentOptions.length) {
        resolvedAnswer = currentOptions[numericIndex - 1].data;
      }
    }

    const result = service.answer(resolvedAnswer);
    this.chatPages.delete(scopedUserId);

    if (result.completedNow) {
      try {
        const appService = new OnboardingApplicationService({ projectRoot: this.projectRoot, now: this.now });
        appService.complete({ userId: scopedUserId, surface: 'channel' });
      } catch (error) { logger.debug('Safe operational fallback', error); }

      return {
        handled: true,
        replies: [result.summary],
        completedNow: true,
      };
    }

    const nextSnapshot = service.buildSnapshot();
    const nextOptions = this.getOptionsForStep(nextSnapshot.currentStep);

    if (isButtonCapable && nextOptions.length > 0) {
      const { buttons, pagination } = paginateButtons(nextOptions, 1, 5);
      return {
        handled: true,
        replies: [result.summary],
        completedNow: false,
        buttons,
        pagination,
      };
    }

    if (!isButtonCapable && nextOptions.length > 0) {
      const formatted = this.appendNumberedMenu(result.summary, nextOptions);
      return {
        handled: true,
        replies: [formatted],
        completedNow: false,
      };
    }

    return {
      handled: true,
      replies: [result.summary],
      completedNow: false,
    };
  }

  private getOptionsForStep(step: number): readonly ChannelMeshInlineButton[] {
    if (step === 1) return LANGUAGE_STEP_OPTIONS;
    if (step === 2) return PROFILE_STEP_OPTIONS;
    if (step === 3) return LEARNING_STEP_OPTIONS;
    return [];
  }

  private appendNumberedMenu(baseText: string, options: readonly ChannelMeshInlineButton[]): string {
    const lines = [baseText, ''];
    for (let i = 0; i < options.length; i++) {
      lines.push(`[${i + 1}] ${options[i].label}`);
    }
    lines.push('[0] Skip / Proceed with defaults');
    lines.push('');
    lines.push('Reply with a number (1-5), or 0 / "skip" to continue.');
    return lines.join('\n');
  }

  private buildScopedUserId(target: ChannelMeshOnboardingTarget): string {
    return `${target.platform}:${target.chatId}`;
  }

  private resolveStateFilePath(target: ChannelMeshOnboardingTarget): string {
    const scopeHash = createHash('sha256').update(`${target.platform}:${target.chatId}`).digest('hex').slice(0, 32);
    const directory = path.join(this.projectRoot, 'data', 'channel-mesh', 'onboarding');
    fs.mkdirSync(directory, { recursive: true });
    return path.join(directory, `${target.platform}-${scopeHash}.json`);
  }
}
