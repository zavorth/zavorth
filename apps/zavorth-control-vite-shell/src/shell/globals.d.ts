export {};

declare global {
  interface Window {
    marked?: {
      parse(text: string): string;
      setOptions?(options: Record<string, unknown>): void;
    };
  }

  // deno-lint-ignore no-var
  var marked:
    | {
        parse(text: string): string;
        setOptions?(options: Record<string, unknown>): void;
      }
    | undefined;
}
