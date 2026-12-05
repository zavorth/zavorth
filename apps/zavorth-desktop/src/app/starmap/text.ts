const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export function formatDate(ts?: null | number): string {
  if (!ts) {
    return '—';
  }
  try {
    return dateFormatter.format(new Date(ts * 1000));
  } catch {
    return '—';
  }
}

export function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) {
    return text;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s.trimEnd()}…`;
}
