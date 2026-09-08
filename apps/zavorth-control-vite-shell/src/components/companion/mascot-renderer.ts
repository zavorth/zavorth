import type { MascotPalette } from './mascot-palette';
import type { MascotPose } from './mascot-pose';

export interface MascotArtProvider {
  readonly id: string;
  draw(context: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette, size: number): void;
}

export interface MascotRenderRequest {
  readonly canvas: HTMLCanvasElement;
  readonly pose: MascotPose;
  readonly palette: MascotPalette;
  readonly size: number;
  readonly art: MascotArtProvider;
}

export function renderMascot(request: MascotRenderRequest): boolean {
  const context = request.canvas.getContext('2d');
  if (!context) {
    return false;
  }
  const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
  const pixelSize = Math.round(request.size * pixelRatio);
  if (request.canvas.width !== pixelSize || request.canvas.height !== pixelSize) {
    request.canvas.width = pixelSize;
    request.canvas.height = pixelSize;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, request.size, request.size);
  request.art.draw(context, request.pose, request.palette, request.size);
  return true;
}
