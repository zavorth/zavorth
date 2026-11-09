import { cva, type VariantProps } from 'class-variance-authority'

export const controlVariants = cva(
  'desktop-input-chrome w-full min-w-0 rounded-lg border border-white/10 bg-background/60 text-xs leading-4 text-foreground outline-none backdrop-blur-md transition-all placeholder:text-muted-foreground focus:border-white/25 focus:bg-background/80 focus:ring-1 focus:ring-white/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
  {
    defaultVariants: {
      size: 'default'
    },
    variants: {
      size: {
        default: 'px-2.5 py-1.5',
        lg: 'px-3 py-2 text-sm leading-5',
        sm: 'px-2 py-1',
        xs: 'px-2 py-0.5 text-[0.6875rem] leading-4'
      }
    }
  }
)

export type ControlVariantProps = VariantProps<typeof controlVariants>
