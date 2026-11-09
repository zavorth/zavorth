import { t } from "../../../i18n/index.ts";
import { registerCronEnglish } from "../../../i18n/locales/en-cron.ts";
import type { CronFormState } from "../../../lib/cron/types.ts";
import type { AutomationSuggestion } from "../contracts/AutomationContracts.ts";

registerCronEnglish();

const WEEKDAY_MORNINGS: Partial<CronFormState> = {
  scheduleKind: "cron",
  cronExpr: "0 9 * * 1-5",
};
const EVERY_MORNING: Partial<CronFormState> = { scheduleKind: "cron", cronExpr: "0 8 * * *" };
const WEEKLY: Partial<CronFormState> = { scheduleKind: "cron", cronExpr: "0 9 * * 1" };
const HOURLY: Partial<CronFormState> = {
  scheduleKind: "every",
  everyAmount: "1",
  everyUnit: "hours",
};

function createAutomationSuggestion(
  id: string,
  emoji: string,
  scheduleKey: string,
  schedule: Partial<CronFormState>,
): AutomationSuggestion {
  return {
    id,
    emoji,
    nameKey: `cron.suggestions.ideas.${id}.name`,
    taglineKey: `cron.suggestions.ideas.${id}.tagline`,
    promptKey: `cron.suggestions.ideas.${id}.prompt`,
    scheduleKey,
    schedule,
  };
}

export const CRON_SUGGESTIONS: AutomationSuggestion[] = [
  createAutomationSuggestion("repoPulse", "🐙", "cron.suggestions.schedules.weekdayMornings", WEEKDAY_MORNINGS),
  createAutomationSuggestion(
    "standupGhostwriter",
    "👻",
    "cron.suggestions.schedules.weekdayMornings",
    WEEKDAY_MORNINGS,
  ),
  createAutomationSuggestion("hackerNewsScout", "🔭", "cron.suggestions.schedules.everyMorning", EVERY_MORNING),
  createAutomationSuggestion("dependencyRadar", "🛰️", "cron.suggestions.schedules.weekly", WEEKLY),
  createAutomationSuggestion("watchdog", "🦉", "cron.suggestions.schedules.hourly", HOURLY),
  createAutomationSuggestion("polyglotMinute", "🗣️", "cron.suggestions.schedules.everyMorning", EVERY_MORNING),
];

export function suggestionFormPatch(idea: AutomationSuggestion): Partial<CronFormState> {
  return {
    name: t(idea.nameKey),
    payloadText: t(idea.promptKey),
    payloadKind: "agentTurn",
    sessionTarget: "isolated",
    wakeMode: "now",
    deleteAfterRun: false,
    enabled: true,
    ...idea.schedule,
  };
}
