import { AegisOrbBot, type OrbSkin } from '../../../../../../../packages/mascot-engine/src/index';
import { DockStore } from '../../domain/DockStateStore';
import type { AgentExecutionTask } from '../../domain/AgentExecutionTask';

interface ActiveMiniSentinel {
  canvas: HTMLCanvasElement;
  engine: AegisOrbBot;
  cssSize: number;
  taskId: string;
}

const activeSentinels = new Map<HTMLCanvasElement, ActiveMiniSentinel>();

export function createMiniSentinelAvatar(
  task: AgentExecutionTask,
  displayDiameter = 20,
): HTMLElement {
  const container = document.createElement('span');
  container.className = 'z-subagent-mini';
  container.style.width = `${displayDiameter}px`;
  container.style.height = `${displayDiameter}px`;

  const canvas = document.createElement('canvas');
  const engineDiameter = displayDiameter / 0.6;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(engineDiameter * dpr);
  canvas.height = Math.round(engineDiameter * dpr);
  canvas.style.width = `${engineDiameter}px`;
  canvas.style.height = `${engineDiameter}px`;
  container.append(canvas);

  const engine = new AegisOrbBot(canvas);
  engine.isMini = true;
  engine.bodyColor = task.color;
  engine.setSkinDefinition(DockStore.settings.skinDeck);
  engine.setState(task.state);

  activeSentinels.set(canvas, {
    canvas,
    engine,
    cssSize: engineDiameter,
    taskId: task.id,
  });

  return container;
}

export function pruneDisconnectedSentinels(): void {
  for (const [canvas] of activeSentinels) {
    if (!canvas.isConnected) {
      activeSentinels.delete(canvas);
    }
  }
}

export function syncMiniSentinelStates(tasks: readonly AgentExecutionTask[]): void {
  for (const entry of activeSentinels.values()) {
    const task = tasks.find((t) => t.id === entry.taskId);
    if (!task) continue;
    entry.engine.setState(task.state);
    entry.engine.bodyColor = task.color;
  }
}

export function applyMiniSentinelSkin(skin: OrbSkin): void {
  for (const entry of activeSentinels.values()) {
    entry.engine.setSkinDefinition(skin);
  }
}

export function renderMiniSentinels(deltaSeconds: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (const entry of activeSentinels.values()) {
    const ctx = entry.canvas.getContext('2d');
    if (!ctx) continue;
    entry.engine.update(deltaSeconds);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, entry.cssSize, entry.cssSize);
    entry.engine.draw(ctx, entry.cssSize, entry.cssSize);
  }
}
