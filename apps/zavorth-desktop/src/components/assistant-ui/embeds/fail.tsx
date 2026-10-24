export interface EmbedFailProps {
  label: string
}

export function EmbedFail({ label }: EmbedFailProps) {
  return (
    <span className="grid min-h-32 w-full place-items-center p-4" data-slot="aui_embed-fail">
      <span className="text-xs font-medium text-(--ui-red)">Unable to load {label} embed</span>
    </span>
  )
}
