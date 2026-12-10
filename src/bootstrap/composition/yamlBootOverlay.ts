import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { z } from 'zod';

export const ZavorthBootOverlaySchema = z.object({
  version: z.union([z.string(), z.number()]).optional(),
  env: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  services: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  plugins: z.object({
    enabled: z.array(z.string()).optional(),
    disabled: z.array(z.string()).optional(),
  }).optional(),
});

export type ZavorthBootOverlay = z.infer<typeof ZavorthBootOverlaySchema>;

export function loadYamlBootOverlay(projectRoot: string = process.cwd()): {
  readonly filePath: string | null;
  readonly overlay: ZavorthBootOverlay;
} {
  const candidates = [
    path.join(projectRoot, 'zavorth.yml'),
    path.join(projectRoot, 'zavorth.yaml'),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const rawText = fs.readFileSync(candidate, 'utf8');
    const parsedYaml = yaml.load(rawText);
    const parsed = ZavorthBootOverlaySchema.safeParse(parsedYaml ?? {});
    if (parsed.success) {
      return { filePath: candidate, overlay: parsed.data };
    }
  }
  return { filePath: null, overlay: {} };
}

export function mergeOverlayIntoEnv(
  baseEnv: Readonly<Record<string, string | undefined>>,
  overlay: ZavorthBootOverlay,
): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = { ...baseEnv };
  if (overlay.env) {
    for (const [key, value] of Object.entries(overlay.env)) {
      if (merged[key] === undefined) {
        merged[key] = String(value);
      }
    }
  }
  return merged;
}
