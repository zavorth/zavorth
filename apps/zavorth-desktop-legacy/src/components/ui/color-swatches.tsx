import { Codicon } from './codicon'

export interface ColorSwatchesProps {
  clearIcon?: string
  clearLabel: string
  onChange: (color: null | string) => void
  swatches: readonly string[]
  swatchLabel?: (color: string) => string
  value: null | string
}

export function ColorSwatches({
  clearIcon = 'circle-slash',
  clearLabel,
  onChange,
  swatches,
  swatchLabel,
  value
}: ColorSwatchesProps) {
  return (
    <div>
      <div className="grid grid-cols-6 gap-2">
        {swatches.map(swatch => (
          <button
            aria-label={swatchLabel?.(swatch) ?? swatch}
            className="size-5 rounded-full transition-transform hover:scale-110 shadow-sm"
            key={swatch}
            onClick={() => onChange(swatch)}
            style={{
              backgroundColor: swatch,
              boxShadow: swatch === value ? '0 0 0 2px var(--ui-bg-elevated), 0 0 0 3.5px currentColor' : undefined,
              color: swatch
            }}
            type="button"
          />
        ))}
      </div>
      <button
        className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg py-1 text-xs text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
        onClick={() => onChange(null)}
        type="button"
      >
        <Codicon name={clearIcon} size="0.75rem" />
        {clearLabel}
      </button>
    </div>
  )
}
