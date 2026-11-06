import type { Circle } from './Circle.js';

export interface CircleRepository {
  list(): Promise<readonly Circle[]>;
  get(circleId: string): Promise<Circle | null>;
  create(circle: Circle): Promise<void>;
  revise(circleId: string, circle: Circle): Promise<Circle>;
  dismiss(circleId: string): Promise<void>;
}
