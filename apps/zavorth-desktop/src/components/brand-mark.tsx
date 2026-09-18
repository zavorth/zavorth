import { cn } from '@/lib/utils'

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`

export function BrandMark({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#060809] border border-[#00e88f]/30 p-2 shadow-lg shadow-[#00e88f]/10',
        className
      )}
      {...props}
    >
      <img alt="Zavorth" className="size-full object-contain" src={assetPath('zavorth-logo.svg')} />
    </span>
  )
}
