import { cn } from '@/lib/utils'

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`

export function BrandMark({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center p-0',
        className
      )}
      {...props}
    >
      <img alt="Zavorth" className="size-full object-contain drop-shadow-sm" src={assetPath('zavorth-mascot.svg')} />
    </span>
  )
}
