import type { InterpolationVars } from './types.js';

export function interpolate(template: string, vars: InterpolationVars): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(`{${key}}`, String(value));
  }
  return result;
}
