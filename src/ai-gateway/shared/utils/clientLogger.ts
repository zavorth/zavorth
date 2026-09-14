export const clientLogger = {
  warn(message: string, error?: unknown): void {
    console.warn(message, error);
  },
  error(message: string, error?: unknown): void {
    console.error(message, error);
  },
};
