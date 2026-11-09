export interface EmbedFailProps {
  label: string
}

export function EmbedFail({ label }: EmbedFailProps) {
  return (
    <span className="grid min-h-32 w-full place-items-center rounded-xl border border-white/5 bg-background/40 p-4 backdrop-blur-md">
      <span className="text-xs font-medium text-(--ui-red)">Failed to load {label} embed</span>
    </span>
  )
}
