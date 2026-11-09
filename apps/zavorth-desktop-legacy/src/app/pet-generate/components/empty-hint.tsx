import { Button } from '@/components/ui/button'

export interface EmptyHintProps {
  onExample: (prompt: string) => void
}

const INSPIRATION_PROMPTS = [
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
      {INSPIRATION_PROMPTS.map(sampleIdea => (
        <Button
          className="h-auto w-fit rounded-full border border-white/10 bg-background/50 font-normal shadow-sm backdrop-blur-sm hover:bg-background/80"
          key={sampleIdea}
          onClick={() => onExample(`a ${sampleIdea}`)}
          size="xs"
          variant="outline"
        >
          {sampleIdea}
        </Button>
      ))}
    </div>
  )
}
