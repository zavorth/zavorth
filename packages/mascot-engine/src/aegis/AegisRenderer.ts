import { Spring, SPRING_PRESETS } from '../core/SpringKinematics.js';
import { BusyGate } from '../core/BusyGate.js';
import {
  type AegisStateId,
  type AegisEmoteId,
  type StateConfig,
  CANONICAL_STATES,
} from '../core/StateMachine.js';
import { ProceduralAudio } from '../core/ProceduralAudio.js';
import { superellipsePath, clamp, lerp } from './AegisGeometry.js';
import { AegisOptics } from './AegisOptics.js';
import { AegisSwarmManager } from './AegisSwarm.js';

export interface AegisPalette {
  readonly name: string;
  readonly base: readonly [string, string, string]; // Top highlight, mid body, deep rim
  readonly visor: readonly [string, string];        // Dark inner capsule, glass rim
  readonly eye: string;
  readonly glow: string;
}

export const AEGIS_PALETTES: Record<string, AegisPalette> = {
  emeraldSentinel: {
    name: 'Emerald Sentinel',
    base: ['#10B981', '#059669', '#064E3B'],
    visor: ['#022C22', '#064E3B'],
    eye: '#34D399',
    glow: 'rgba(52, 211, 153, 0.45)',
  },
  cyberCyan: {
    name: 'Cyber Cyan',
    base: ['#0284C7', '#0369A1', '#082F49'],
    visor: ['#031A28', '#082F49'],
    eye: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.45)',
  },
  darkObsidian: {
    name: 'Dark Obsidian',
    base: ['#334155', '#1E293B', '#0F172A'],
    visor: ['#050810', '#0F172A'],
    eye: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.35)',
  },
  amberSolar: {
    name: 'Amber Solar',
    base: ['#F59E0B', '#D97706', '#78350F'],
    visor: ['#2A1205', '#451A03'],
    eye: '#FDE68A',
    glow: 'rgba(251, 191, 36, 0.45)',
  },
};

export class AegisRenderer {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public audio: ProceduralAudio;
  public swarm: AegisSwarmManager;
  public busyGate: BusyGate;

  public palette: AegisPalette = AEGIS_PALETTES.emeraldSentinel;
  public state: AegisStateId = 'idle';
  public stateCfg: StateConfig = CANONICAL_STATES.idle;

  // Kinematic Springs
  public yawSpring: Spring;
  public pitchSpring: Spring;
  public rollSpring: Spring;
  public squashSpring: Spring;
  public stretchSpring: Spring;
  public eyeOpenSpring: Spring;

  // Transient timings
  private nextBlinkTime: number = 0;
  private isBlinking: boolean = false;
  private saccadeTimer: number = 0;
  private saccadeX: number = 0;
  private saccadeY: number = 0;
  private activeEmote: AegisEmoteId | null = null;
  private emoteUntil: number = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not obtain 2D canvas rendering context.');
    this.ctx = ctx;

    this.audio = new ProceduralAudio();
    this.swarm = new AegisSwarmManager();
    this.busyGate = new BusyGate();

    // Springs
    this.yawSpring = new Spring(0, SPRING_PRESETS.snappy);
    this.pitchSpring = new Spring(0, SPRING_PRESETS.snappy);
    this.rollSpring = new Spring(0, SPRING_PRESETS.snappy);
    this.squashSpring = new Spring(1, SPRING_PRESETS.bouncy);
    this.stretchSpring = new Spring(1, SPRING_PRESETS.bouncy);
    this.eyeOpenSpring = new Spring(1, SPRING_PRESETS.snappy);

    this.busyGate.registerSprings({
      yaw: this.yawSpring,
      pitch: this.pitchSpring,
      roll: this.rollSpring,
      squash: this.squashSpring,
      stretch: this.stretchSpring,
      eyeOpen: this.eyeOpenSpring,
    });
  }

  public setState(nextState: AegisStateId): void {
    if (!CANONICAL_STATES[nextState]) return;
    this.state = nextState;
    this.stateCfg = CANONICAL_STATES[nextState];

    if (this.stateCfg.look) {
      this.yawSpring.setTarget(this.stateCfg.look[0]);
      this.pitchSpring.setTarget(this.stateCfg.look[1]);
    } else {
      this.yawSpring.setTarget(0);
      this.pitchSpring.setTarget(0);
    }

    if (this.stateCfg.tilt) {
      this.rollSpring.setTarget(this.stateCfg.tilt);
    } else {
      this.rollSpring.setTarget(0);
    }

    if (this.stateCfg.bounces) {
      this.squashSpring.setTarget(0.85);
      setTimeout(() => this.squashSpring.setTarget(1), 160);
    }
  }

  public emote(em: AegisEmoteId, durationMs: number = 1800): void {
    this.activeEmote = em;
    this.emoteUntil = performance.now() + durationMs;
    this.busyGate.setTransientBusy(true);

    switch (em) {
      case 'happy':
      case 'proud':
        this.squashSpring.setTarget(0.88);
        this.stretchSpring.setTarget(1.12);
        setTimeout(() => {
          this.squashSpring.setTarget(1);
          this.stretchSpring.setTarget(1);
        }, 320);
        break;
      case 'annoyed':
        this.rollSpring.setTarget(0.18);
        setTimeout(() => this.rollSpring.setTarget(0), 400);
        break;
      case 'surprised':
        this.stretchSpring.setTarget(1.18);
        setTimeout(() => this.stretchSpring.setTarget(1), 280);
        break;
    }

    setTimeout(() => {
      if (this.activeEmote === em) {
        this.activeEmote = null;
        this.busyGate.setTransientBusy(false);
      }
    }, durationMs);
  }

  public update(dt: number): void {
    const now = performance.now();

    // 1. Natural Blinking
    if (now > this.nextBlinkTime && !this.isBlinking && this.state !== 'sleeping') {
      this.isBlinking = true;
      this.eyeOpenSpring.setTarget(0);
      setTimeout(() => {
        this.eyeOpenSpring.setTarget(1);
        this.isBlinking = false;
        this.nextBlinkTime = now + 2400 + Math.random() * 3800;
      }, 120);
    }

    // 2. Micro-saccades (Biological optical focus jitter)
    this.saccadeTimer += dt;
    if (this.saccadeTimer > 1.8 && this.state !== 'sleeping') {
      this.saccadeTimer = 0;
      this.saccadeX = (Math.random() - 0.5) * 4;
      this.saccadeY = (Math.random() - 0.5) * 3;
    }

    // 3. Update kinematic springs
    this.yawSpring.update(dt);
    this.pitchSpring.update(dt);
    this.rollSpring.update(dt);
    this.squashSpring.update(dt);
    this.stretchSpring.update(dt);
    this.eyeOpenSpring.update(dt);

    // 4. Update Subagent Swarm
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    this.swarm.update(dt, cx, cy, 180);
  }

  public render(): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H / 2;
    const radius = Math.min(W, H) * 0.32;

    // 1. DRAW BACKGROUND SUBAGENTS (Strict Z-Order: Behind Mascot)
    this.swarm.drawBackground(ctx, cy);

    ctx.save();
    ctx.translate(cx, cy);

    // Apply Squashing & Stretching
    ctx.scale(this.squashSpring.value, this.stretchSpring.value);
    ctx.rotate(this.rollSpring.value);

    // 2. AEGIS BODY — 7-Layer Procedural Shading Superellipse
    superellipsePath(ctx, 0, 0, radius, radius, 2.7);

    // Layer 1: Form Gradient
    const bodyGrad = ctx.createLinearGradient(-radius * 0.6, -radius, radius * 0.6, radius);
    bodyGrad.addColorStop(0, this.palette.base[0]);
    bodyGrad.addColorStop(0.5, this.palette.base[1]);
    bodyGrad.addColorStop(1, this.palette.base[2]);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Layer 2: Atmospheric Outer Rim Glow
    ctx.save();
    ctx.shadowColor = this.palette.glow;
    ctx.shadowBlur = 24 + this.swarm.assimilationGlow * 30;
    ctx.strokeStyle = this.palette.base[0];
    ctx.lineWidth = 3;
    superellipsePath(ctx, 0, 0, radius - 1.5, radius - 1.5, 2.7);
    ctx.stroke();
    ctx.restore();

    // Layer 3: Specular Core Highlight
    const specGrad = ctx.createRadialGradient(
      -radius * 0.35,
      -radius * 0.45,
      4,
      -radius * 0.35,
      -radius * 0.45,
      radius * 0.7,
    );
    specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = specGrad;
    superellipsePath(ctx, 0, 0, radius, radius, 2.7);
    ctx.fill();

    // 3. HIGH-TECH VISOR PLATE (Housing the optics)
    const visorW = radius * 1.35;
    const visorH = radius * 0.75;
    const visorX = -visorW / 2 + this.yawSpring.value * 12 + this.saccadeX;
    const visorY = -visorH / 2 + this.pitchSpring.value * 10 + this.saccadeY;

    ctx.save();
    ctx.beginPath();
    superellipsePath(ctx, visorX + visorW / 2, visorY + visorH / 2, visorW / 2, visorH / 2, 2.4);

    const visorGrad = ctx.createLinearGradient(visorX, visorY, visorX, visorY + visorH);
    visorGrad.addColorStop(0, this.palette.visor[0]);
    visorGrad.addColorStop(1, this.palette.visor[1]);
    ctx.fillStyle = visorGrad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 4. Dual stadium optics
    const eyeSpacing = radius * 0.38;
    const eyeW = radius * 0.22;
    const eyeH = radius * 0.44;
    const eyeY = visorY + visorH * 0.5;

    // Determine current eye shape
    let eyeShape = this.stateCfg.eye;
    if (this.activeEmote === 'proud' || this.activeEmote === 'happy') eyeShape = 'happy';
    else if (this.activeEmote === 'wink') eyeShape = 'wink';
    else if (this.activeEmote === 'annoyed') eyeShape = 'tired';

    // Left Eye
    ctx.save();
    ctx.translate(visorX + visorW / 2 - eyeSpacing, eyeY);
    AegisOptics.drawEye(
      ctx,
      eyeShape,
      eyeW,
      eyeH,
      this.eyeOpenSpring.value,
      -1,
      this.palette.eye,
      this.palette.glow,
    );
    ctx.restore();

    // Right Eye
    ctx.save();
    ctx.translate(visorX + visorW / 2 + eyeSpacing, eyeY);
    AegisOptics.drawEye(
      ctx,
      eyeShape,
      eyeW,
      eyeH,
      this.eyeOpenSpring.value,
      1,
      this.palette.eye,
      this.palette.glow,
    );
    ctx.restore();

    ctx.restore();

    // 5. DRAW FOREGROUND SUBAGENTS (Strict Z-Order: In front / sides of Mascot)
    this.swarm.drawForeground(ctx, cy);
  }

  public destroy(): void {
    this.audio.setEnabled(false);
  }
}
