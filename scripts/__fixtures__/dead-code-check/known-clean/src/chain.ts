export const VERBOSE_LABEL = 'verbose';

export function describe(value: string): string {
  return `${VERBOSE_LABEL}:${value}`;
}

export function summarize(value: string): string {
  return describe(value).slice(0, 8);
}