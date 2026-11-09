import * as React from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Maximize,
  MessageCircle,
  Monitor,
  Network,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Pin,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldLock,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
  Zap,
  ZoomIn,
  ZoomOut
} from '@/lib/icons'
import { cn } from '@/lib/utils'

/**
 * AnimatedIcon — icon wrapper for Zavorth Desktop.
 *
 * Uses CSS transitions/animations for icons with animated state (e.g. spinning loader,
 * pulsing status indicators, interactive action transitions) using the project's native
 * icon system (@/lib/icons) without external ghost dependencies.
 */
export function AnimatedIcon({
  name,
  animated = false,
  className,
  size,
  color,
  ...props
}: {
  name: keyof typeof iconsMap
  animated?: boolean
  className?: string
  size?: string | number
  color?: string
} & Omit<React.SVGProps<SVGSVGElement>, 'name' | 'size' | 'color'>) {
  const IconComponent = iconsMap[name]
  if (!IconComponent) return null

  const isSpinning = animated && (name === 'Loader2' || name === 'RefreshCw')
  const isPulsing = animated && (name === 'AlertCircle' || name === 'AlertTriangle' || name === 'Zap')

  return (
    <IconComponent
      className={cn(
        'size-4 transition-transform duration-200',
        isSpinning && 'animate-spin',
        isPulsing && 'animate-pulse',
        className
      )}
      size={size}
      color={color}
      {...props}
    />
  )
}

const iconsMap = {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Maximize,
  MessageCircle,
  Monitor,
  Network,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Pin,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldLock,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  // Aliases for compatibility
  Sparkles: Zap,
  Pause: Play,
  Download: Upload,
  ShieldCheck: Shield,
  Settings: Wrench,
  Link: ExternalLink,
  Edit3: FileText,
  Calendar: Clock,
  User: Users,
  Mail: MessageCircle,
  Phone: MessageCircle,
  Bell: Activity,
  ThumbsUp: Check,
  Rocket: Zap,
  Heart: Activity,
  Star: Zap
} as const
