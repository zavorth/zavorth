import { firstFn, type FirstShape } from './subject.js';

export function render(shape: FirstShape): string {
  return `${shape.id}:${firstFn()}`;
}