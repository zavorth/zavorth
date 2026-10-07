export const FIRST = 'first';

export const SECOND = 'second';

export function firstFn(): string {
  return FIRST;
}

export function secondFn(): string {
  return SECOND;
}

export interface FirstShape {
  id: string;
}

export interface SecondShape {
  id: string;
}