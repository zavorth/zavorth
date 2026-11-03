import { readZavorthEnv } from '../configHelpers.js';

export function buildLocaleConfig() {
  return {
    zavorthLocale: readZavorthEnv('ZAVORTH_LANG', ''),
  };
}
