import { type ClassValue, clsx } from 'clsx';

export function cn(...classInputs: ClassValue[]): string {
  return clsx(classInputs);
}
