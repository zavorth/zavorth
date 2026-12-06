import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';

const PaletteSchema = z.object({
  canvas: z.string().min(4),
  foreground: z.string().min(4),
  accent: z.string().min(4),
  userBubbleBg: z.string().min(4).optional(),
  assistantAreaBg: z.string().min(4).optional(),
  sidebarBg: z.string().min(4).optional(),
});

const ThemeModPayloadSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  description: z.string().max(400).default(''),
  scope: z.enum(['session', 'permanent']).default('session'),
  mode: z.enum(['dark', 'light', 'system']).default('system'),
  palette: z.object({
    light: PaletteSchema.optional(),
    dark: PaletteSchema.optional(),
  }),
  backdrop: z
    .object({
      kind: z.enum(['none', 'dot-grid', 'gradient', 'particles', 'aurora']).default('none'),
      primaryColor: z.string().min(4).optional(),
      secondaryColor: z.string().min(4).optional(),
      speed: z.number().min(0.1).max(4).default(1),
      density: z.number().min(0.1).max(3).default(1),
      surfaceAlpha: z.number().min(0.6).max(1).default(0.92),
      blurPx: z.number().min(0).max(32).default(10),
      windowMaterial: z.enum(['none', 'mica', 'acrylic', 'tabbed']).default('none'),
    })
    .default({
      kind: 'none',
      speed: 1,
      density: 1,
      surfaceAlpha: 0.92,
      blurPx: 10,
      windowMaterial: 'none',
    }),
  reactions: z
    .object({
      onMerge: z.enum(['none', 'confetti', 'pulse', 'shimmer', 'aurora-flash']).default('none'),
      onTestsPass: z.enum(['none', 'confetti', 'pulse', 'shimmer', 'aurora-flash']).default('none'),
      onTaskComplete: z.enum(['none', 'confetti', 'pulse', 'shimmer', 'aurora-flash']).default('none'),
      onError: z.enum(['none', 'confetti', 'pulse', 'shimmer', 'aurora-flash']).default('none'),
    })
    .default({
      onMerge: 'none',
      onTestsPass: 'none',
      onTaskComplete: 'none',
      onError: 'none',
    }),
});

export type ThemeModPayload = z.infer<typeof ThemeModPayloadSchema>;

export interface ThemeModSubsystemOptions {
  readonly projectRoot?: string;
  readonly modsDir?: string;
}

const SAFE_MOD_ID = /^[a-z0-9][a-z0-9._-]{0,79}$/i;

export class ThemeModSubsystem implements SelfConfigSubsystem {
  public readonly id = 'appearance.themeMod';
  public readonly sensitivity = 'normal' as const;

  private readonly modsDir: string;
  private activeMod: ThemeModPayload | null = null;

  constructor(options: ThemeModSubsystemOptions = {}) {
    this.modsDir = options.modsDir ?? path.join(os.homedir(), '.zavorth', 'dev-mods');
    this.loadActiveFromDisk();
  }

  public describe(): SelfConfigDescription {
    return {
      summary: `Manages declarative live UI Theme Mods (active: ${
        this.activeMod ? this.activeMod.id : 'none'
      }, dir: ${this.modsDir}).`,
      state: {
        activeMod: this.activeMod,
        savedMods: this.listSavedModIds(),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['apply_mod', 'clear_mod'],
            description: 'Apply a declarative Theme Mod JSON spec or clear the active mod.',
          },
          mod: {
            type: 'object',
            description: 'Declarative ZavorthThemeModSpec object (id, name, mode, palette, backdrop, reactions).',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;
    if (action === 'clear_mod') {
      return { ok: true };
    }
    if (action !== 'apply_mod') {
      return { ok: false, errors: [`Unsupported action "${String(action)}". Allowed: apply_mod, clear_mod`] };
    }
    const parsed = ThemeModPayloadSchema.safeParse(change.mod);
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
      };
    }
    if (!SAFE_MOD_ID.test(parsed.data.id)) {
      return { ok: false, errors: ['Theme mod id must contain only alphanumeric, dot, underscore, or dash characters.'] };
    }
    return { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid change for subsystem "${this.id}": ${validation.errors.join(', ')}`);
    }
    if (change.action === 'clear_mod') {
      this.activeMod = null;
      this.persistActivePointer(null);
      return { success: true, action: 'clear_mod', activeMod: null };
    }

    const mod = ThemeModPayloadSchema.parse(change.mod);
    this.ensureModsDir();
    const modPath = path.join(this.modsDir, `${mod.id}.json`);
    fs.writeFileSync(modPath, `${JSON.stringify(mod, null, 2)}\n`, 'utf8');
    this.activeMod = mod;
    this.persistActivePointer(mod.id);
    return { success: true, action: 'apply_mod', modPath, activeMod: mod };
  }

  public snapshot(): Record<string, unknown> {
    return { activeMod: this.activeMod };
  }

  public restore(snapshot: Record<string, unknown>): void {
    const raw = snapshot.activeMod;
    if (!raw) {
      this.activeMod = null;
      this.persistActivePointer(null);
      return;
    }
    const parsed = ThemeModPayloadSchema.safeParse(raw);
    if (parsed.success) {
      this.activeMod = parsed.data;
      this.persistActivePointer(parsed.data.id);
    }
  }

  private ensureModsDir(): void {
    fs.mkdirSync(this.modsDir, { recursive: true });
  }

  private activePointerPath(): string {
    return path.join(this.modsDir, 'active.json');
  }

  private persistActivePointer(modId: string | null): void {
    this.ensureModsDir();
    fs.writeFileSync(
      this.activePointerPath(),
      `${JSON.stringify({ activeModId: modId, updatedAt: new Date().toISOString() }, null, 2)}\n`,
      'utf8',
    );
  }

  private listSavedModIds(): string[] {
    if (!fs.existsSync(this.modsDir)) return [];
    return fs
      .readdirSync(this.modsDir)
      .filter((name) => name.endsWith('.json') && name !== 'active.json')
      .map((name) => name.replace(/\.json$/, ''));
  }

  private loadActiveFromDisk(): void {
    const pointerPath = this.activePointerPath();
    if (!fs.existsSync(pointerPath)) return;
    try {
      const pointer = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as { activeModId?: string | null };
      if (!pointer.activeModId || !SAFE_MOD_ID.test(pointer.activeModId)) return;
      const modFile = path.join(this.modsDir, `${pointer.activeModId}.json`);
      if (!fs.existsSync(modFile)) return;
      const parsed = ThemeModPayloadSchema.safeParse(JSON.parse(fs.readFileSync(modFile, 'utf8')));
      if (parsed.success) {
        this.activeMod = parsed.data;
      }
    } catch {
      this.activeMod = null;
    }
  }
}
