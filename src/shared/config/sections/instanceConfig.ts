import { readZavorthEnv } from '../configHelpers.js';

export function buildInstanceConfig() {
  return {
    zavorthInstance: readZavorthEnv('ZAVORTH_INSTANCE', ''),
  };
}
