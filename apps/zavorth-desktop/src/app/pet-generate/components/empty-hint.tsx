import { Button } from '@/components/ui/button'

export interface EmptyHintProps {
  readonly onExample: (prompt: string) => void
}

const INSPIRATIONAL_PROMPT_SEEDS: readonly string[] = [
  'bubble-tea otter',
  'sock elf',
  'pixel dragon',
  'office cat',
  'neon axolotl',
  'moss golem'
]

export function EmptyHint({ onExample }: EmptyHintProps) {
  return (
    <div className="flex max-w-[300px] flex-wrap place-content-center place-items-center gap-2">
      {INSPIRATIONAL_PROMPT_SEEDS.map(seedPhrase => (
        <Button
          className="h-auto w-fit rounded-full font-normal"
          key={seedPhrase}
          onClick={() => onExample(`a ${seedPhrase}`)}
          size="xs"
          variant="outline"
        >
          {seedPhrase}
        </Button>
      ))}
    </div>
  )
}
