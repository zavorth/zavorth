import {
  computeIngestionFrame,
  INGESTION_METRICS,
  type IngestionFrame,
} from './IngestionSequenceEngine';

export interface IngestionParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

export class ParticleCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: IngestionParticle[] = [];
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('ParticleCanvasRenderer: Failed to acquire 2D rendering context');
    }
    this.ctx = context;
    this.handleResize();
  }

  handleResize(): void {
    this.dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || INGESTION_METRICS.STAGE_WIDTH;
    const height = rect.height || INGESTION_METRICS.STAGE_HEIGHT;
    this.canvas.width = width * this.dpr;
    this.canvas.height = height * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
  }

  spawnAuraBurst(originX: number, originY: number, count = 16): void {
    const emeraldPalette = ['#10B981', '#34D399', '#6EE7B7', '#A7F3D0'];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.8;
      this.particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.5,
        size: 2 + Math.random() * 3,
        life: 0,
        maxLife: 35 + Math.random() * 25,
        color: emeraldPalette[Math.floor(Math.random() * emeraldPalette.length)],
      });
    }
  }

  renderFrame(frame: IngestionFrame, fileName?: string): void {
    this.clear();
    const ctx = this.ctx;

    // 1. Draw file icon drop if visible
    if (frame.fileIconOpacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = frame.fileIconOpacity;
      ctx.translate(frame.fileIconX, frame.fileIconY);
      ctx.scale(frame.fileIconScale, frame.fileIconScale);

      // File card badge
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-24, -28, 48, 56, 8);
      ctx.fill();
      ctx.stroke();

      // Folded corner
      ctx.beginPath();
      ctx.moveTo(12, -28);
      ctx.lineTo(24, -16);
      ctx.lineTo(12, -16);
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.6)';
      ctx.fill();

      // Label
      if (fileName) {
        ctx.fillStyle = '#E5E7EB';
        ctx.font = '500 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(fileName.slice(0, 8), 0, 8);
      }

      ctx.restore();
    }

    // 2. Draw Sentinel Aura Glow
    if (frame.auraGlowOpacity > 0.02) {
      ctx.save();
      const glowGrad = ctx.createRadialGradient(
        frame.sentinelX,
        frame.sentinelY,
        2,
        frame.sentinelX,
        frame.sentinelY,
        frame.sentinelRadius * 2.2,
      );
      glowGrad.addColorStop(0, `rgba(16, 185, 129, ${frame.auraGlowOpacity * 0.7})`);
      glowGrad.addColorStop(0.6, `rgba(16, 185, 129, ${frame.auraGlowOpacity * 0.2})`);
      glowGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');

      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(frame.sentinelX, frame.sentinelY, frame.sentinelRadius * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Draw Ingestion Progress Bar
    if (frame.progressBarOpacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = frame.progressBarOpacity;
      const barY = INGESTION_METRICS.PROGRESS_BAR_Y;
      const startX = INGESTION_METRICS.PROGRESS_BAR_START_X;
      const endX = INGESTION_METRICS.PROGRESS_BAR_END_X;
      const barWidth = endX - startX;

      // Track background
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath();
      ctx.roundRect(startX, barY - 2, barWidth, 4, 2);
      ctx.fill();

      // Fill track
      if (frame.progressBarProgress > 0) {
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.roundRect(startX, barY - 2, barWidth * frame.progressBarProgress, 4, 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Update and draw particles
    this.updateAndDrawParticles(ctx);
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life++;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05; // gentle gravity

      const progress = p.life / p.maxLife;
      if (progress >= 1) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - progress * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
