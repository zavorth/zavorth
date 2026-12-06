import { z } from 'zod';

export const ThemeModBackdropKindSchema = z.enum([
  'none',
  'dot-grid',
  'gradient',
  'particles',
  'aurora',
]);

export const ThemeModReactionKindSchema = z.enum([
  'none',
  'confetti',
  'pulse',
  'shimmer',
  'aurora-flash',
]);

export const ThemeModWindowMaterialSchema = z.enum([
  'none',
  'mica',
  'acrylic',
  'tabbed',
]);

export const ThemeModPaletteSchema = z.object({
  canvas: z.string().min(4),
  foreground: z.string().min(4),
  accent: z.string().min(4),
  userBubbleBg: z.string().min(4).optional(),
  assistantAreaBg: z.string().min(4).optional(),
  sidebarBg: z.string().min(4).optional(),
});

export const ThemeModBackdropSchema = z.object({
  kind: ThemeModBackdropKindSchema.default('none'),
  primaryColor: z.string().min(4).optional(),
  secondaryColor: z.string().min(4).optional(),
  speed: z.number().min(0.1).max(4).default(1),
  density: z.number().min(0.1).max(3).default(1),
  surfaceAlpha: z.number().min(0.6).max(1).default(0.92),
  blurPx: z.number().min(0).max(32).default(10),
  windowMaterial: ThemeModWindowMaterialSchema.default('none'),
});

export const ThemeModReactionsSchema = z.object({
  onMerge: ThemeModReactionKindSchema.default('none'),
  onTestsPass: ThemeModReactionKindSchema.default('none'),
  onTaskComplete: ThemeModReactionKindSchema.default('none'),
  onError: ThemeModReactionKindSchema.default('none'),
});

export const ZavorthThemeModSpecSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  description: z.string().max(400).default(''),
  scope: z.enum(['session', 'permanent']).default('session'),
  mode: z.enum(['dark', 'light', 'system']).default('system'),
  palette: z.object({
    light: ThemeModPaletteSchema.optional(),
    dark: ThemeModPaletteSchema.optional(),
  }),
  backdrop: ThemeModBackdropSchema.default({
    kind: 'none',
    speed: 1,
    density: 1,
    surfaceAlpha: 0.92,
    blurPx: 10,
    windowMaterial: 'none',
  }),
  reactions: ThemeModReactionsSchema.default({
    onMerge: 'none',
    onTestsPass: 'none',
    onTaskComplete: 'none',
    onError: 'none',
  }),
});

export type ThemeModBackdropKind = z.infer<typeof ThemeModBackdropKindSchema>;
export type ThemeModReactionKind = z.infer<typeof ThemeModReactionKindSchema>;
export type ThemeModWindowMaterial = z.infer<typeof ThemeModWindowMaterialSchema>;
export type ThemeModPalette = z.infer<typeof ThemeModPaletteSchema>;
export type ZavorthThemeModSpec = z.infer<typeof ZavorthThemeModSpecSchema>;
export type ThemeReactionEvent = keyof z.infer<typeof ThemeModReactionsSchema>;

export const CURATED_THEME_MOD_EXAMPLES: readonly ZavorthThemeModSpec[] = [
  {
    id: 'espresso-cream',
    name: 'Espresso & Cream',
    description: 'Warm cream in light mode and rich dark espresso in dark mode with gentle particles.',
    scope: 'permanent',
    mode: 'system',
    palette: {
      light: {
        canvas: '#fbf6ef',
        foreground: '#2b1e16',
        accent: '#a16207',
        userBubbleBg: '#f3e7d7',
        sidebarBg: '#f5ecdf',
      },
      dark: {
        canvas: '#1c1410',
        foreground: '#f5ebe0',
        accent: '#d97706',
        userBubbleBg: '#2a1e18',
        sidebarBg: '#17100c',
      },
    },
    backdrop: {
      kind: 'particles',
      primaryColor: '#d97706',
      secondaryColor: '#f59e0b',
      speed: 0.75,
      density: 0.9,
      surfaceAlpha: 0.9,
      blurPx: 12,
      windowMaterial: 'mica',
    },
    reactions: {
      onMerge: 'confetti',
      onTestsPass: 'shimmer',
      onTaskComplete: 'pulse',
      onError: 'none',
    },
  },
  {
    id: 'aurora-glass',
    name: 'Aurora Frosted Glass',
    description: 'Translucent northern lights backdrop with soft blur and shimmer on passing tests.',
    scope: 'permanent',
    mode: 'dark',
    palette: {
      light: {
        canvas: '#f2faf8',
        foreground: '#0f2420',
        accent: '#0d9488',
      },
      dark: {
        canvas: '#071014',
        foreground: '#e6f7f4',
        accent: '#2dd4bf',
        userBubbleBg: '#0d2229',
        sidebarBg: '#050c10',
      },
    },
    backdrop: {
      kind: 'aurora',
      primaryColor: '#14b8a6',
      secondaryColor: '#6366f1',
      speed: 0.9,
      density: 1,
      surfaceAlpha: 0.86,
      blurPx: 16,
      windowMaterial: 'acrylic',
    },
    reactions: {
      onMerge: 'aurora-flash',
      onTestsPass: 'shimmer',
      onTaskComplete: 'confetti',
      onError: 'none',
    },
  },
  {
    id: 'cyberpunk-pulse',
    name: 'Cyberpunk Pulse',
    description: 'Neon magenta & cyan gradient mesh with energetic particle drift.',
    scope: 'permanent',
    mode: 'dark',
    palette: {
      dark: {
        canvas: '#090910',
        foreground: '#f8fafc',
        accent: '#d946ef',
        userBubbleBg: '#1c122b',
        sidebarBg: '#07070c',
      },
    },
    backdrop: {
      kind: 'particles',
      primaryColor: '#d946ef',
      secondaryColor: '#06b6d4',
      speed: 1.4,
      density: 1.3,
      surfaceAlpha: 0.88,
      blurPx: 10,
      windowMaterial: 'none',
    },
    reactions: {
      onMerge: 'confetti',
      onTestsPass: 'aurora-flash',
      onTaskComplete: 'pulse',
      onError: 'none',
    },
  },
  {
    id: 'zen-minimal',
    name: 'Zen Minimal',
    description: 'Distraction-free dot grid with crisp contrast and subtle completion pulse.',
    scope: 'permanent',
    mode: 'system',
    palette: {
      light: {
        canvas: '#fafafa',
        foreground: '#18181b',
        accent: '#2563eb',
      },
      dark: {
        canvas: '#121214',
        foreground: '#f4f4f5',
        accent: '#8b7cf6',
      },
    },
    backdrop: {
      kind: 'dot-grid',
      speed: 0.6,
      density: 1,
      surfaceAlpha: 0.96,
      blurPx: 6,
      windowMaterial: 'none',
    },
    reactions: {
      onMerge: 'pulse',
      onTestsPass: 'shimmer',
      onTaskComplete: 'none',
      onError: 'none',
    },
  },
];

/** Parses and validates an untrusted JSON payload into a safe declarative Theme Mod. */
export function parseThemeModSpec(raw: unknown): ZavorthThemeModSpec | null {
  const result = ZavorthThemeModSpecSchema.safeParse(raw);
  return result.success ? result.data : null;
}
