// Mini Aegis bot avatars for pills and compact swarm views.
// Renders lightweight, high-fidelity micro spheres with stadium optics.

import { AegisOrbBot } from '../../../../../../packages/mascot-engine/src/index.js';
import type { AgentTask } from '../core/state';

interface MiniBot {
  canvas: HTMLCanvasElement;
  engine: AegisOrbBot;
  cssSize: number;
  taskId: string;
}

const live = new Map<HTMLCanvasElement, MiniBot>();

export function createMiniBot(task: AgentTask, bodySize: number): HTMLElement {
  const slot = document.createElement('span');
  slot.className = 'mini';
  slot.style.width = `${bodySize}px`;
  slot.style.height = `${bodySize}px`;

  const canvas = document.createElement('canvas');
  const engineSize = bodySize / 0.6;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(engineSize * dpr);
  canvas.height = Math.round(engineSize * dpr);
  canvas.style.width = `${engineSize}px`;
  canvas.style.height = `${engineSize}px`;
  slot.append(canvas);

  const engine = new AegisOrbBot(canvas);
  engine.isMini = true;
  engine.bodyColor = task.color;
  engine.setSkin('emerald');
  engine.setState(task.state);
  if (task.emote) engine.emote(task.emote);

  live.set(canvas, { canvas, engine, cssSize: engineSize, taskId: task.id });
  return slot;
}

export function releaseMiniBot(canvas: HTMLCanvasElement): void {
  live.delete(canvas);
}

export function pruneMiniBots(): void {
  for (const [canvas] of live) {
    if (!canvas.isConnected) live.delete(canvas);
  }
}

export function syncMiniBotStates(tasks: AgentTask[]): void {
  for (const mb of live.values()) {
    const task = tasks.find((t) => t.id === mb.taskId);
    if (!task) continue;
    mb.engine.setState(task.state);
    mb.engine.bodyColor = task.color;
  }
}

export function tickMiniBots(dt: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (const mb of live.values()) {
    const ctx = mb.canvas.getContext('2d');
    if (!ctx) continue;
    mb.engine.update(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, mb.cssSize, mb.cssSize);
    mb.engine.draw(ctx, mb.cssSize, mb.cssSize);
  }
}
