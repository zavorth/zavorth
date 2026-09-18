import { cn } from '@/lib/utils'

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`

export function BrandMark({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-zinc-900 border border-zinc-800 p-2 shadow-sm',
        className
      )}
      {...props}
    >
      <img alt="Zavorth" className="size-full object-contain" src={assetPath('zavorth-mascot.svg')} />
    </span>
  )
}
