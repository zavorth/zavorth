import * as React from 'react'
import {
  AnimatedLoader2,
  AnimatedCheckCircle2,
  AnimatedAlertCircle,
  AnimatedAlertTriangle,
  AnimatedZap,
  AnimatedPlay,
  AnimatedPause,
  AnimatedTerminal,
  AnimatedRefreshCw,
  AnimatedNetwork,
  AnimatedGlobe,
  AnimatedUpload,
  AnimatedDownload,
  AnimatedShieldCheck,
  AnimatedCheck,
  AnimatedX,
  AnimatedMessageCircle,
  AnimatedFileText,
  AnimatedFolderOpen,
  AnimatedSettings,
  AnimatedMaximize,
  AnimatedZoomIn,
  AnimatedZoomOut,
  AnimatedPin,
  AnimatedLink,
  AnimatedCopy,
  AnimatedEdit3,
  AnimatedWrench,
  AnimatedSave,
  AnimatedClock,
  AnimatedCalendar,
  AnimatedUser,
  AnimatedUsers,
  AnimatedMail,
  AnimatedPhone,
  AnimatedBell,
  AnimatedThumbsUp,
  AnimatedRocket,
  AnimatedSparkles,
  AnimatedHeart,
  AnimatedStar
} from '@lucide-animated/react'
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
 * AnimatedIcon — ícones animados para o Zavorth Desktop.
 *
 * Usa @lucide-animated/react (Framer Motion) para estados que merecem
 * movimento: loading, sucesso de tarefa, aprovação, transição de modo,
 * notificações de receipt, etc.
 *
 * Quando `animated={false}` (ou quando o ícone não tem versão animada),
 * cai de volta no ícone estático do Tabler via @/lib/icons.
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
  // Quando pedida animação, tenta a versão do Lucide Animated primeiro.
  if (animated) {
    const Animated = animatedIconsMap[name as keyof typeof animatedIconsMap]
    if (Animated) {
      return (
        <Animated
          className={cn('size-4', className)}
          size={size}
          color={color}
          {...props}
        />
      )
    }
    // Sem versão animada disponível: cai para estático com opacidade reduzida.
    const StaticIcon = iconsMap[name]
    if (StaticIcon) {
      return (
        <StaticIcon
          className={cn('size-4 opacity-50', className)}
          size={size}
          color={color}
          {...props}
        />
      )
    }
    return null
  }

  // Sem animação: renderiza o Tabler estático direto.
  const StaticIcon = iconsMap[name]
  if (!StaticIcon) return null
  return (
    <StaticIcon
      className={cn('size-4', className)}
      size={size}
      color={color}
      {...props}
    />
  )
}

/**
 * Ícones estáticos do Tabler (via @/lib/icons).
 */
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
  ZoomOut
} as const

/**
 * Ícones animados do Lucide Animated (Framer Motion).
 *
 * Aqui listamos apenas os ícones que fazem sentido animar no Zavorth:
 * loading, sucesso, aprovação, alerta, terminal, navegação, etc.
 */
const animatedIconsMap = {
  Loader2: AnimatedLoader2,
  CheckCircle2: AnimatedCheckCircle2,
  AlertCircle: AnimatedAlertCircle,
  AlertTriangle: AnimatedAlertTriangle,
  Zap: AnimatedZap,
  Play: AnimatedPlay,
  Pause: AnimatedPause,
  Terminal: AnimatedTerminal,
  RefreshCw: AnimatedRefreshCw,
  Network: AnimatedNetwork,
  Globe: AnimatedGlobe,
  Upload: AnimatedUpload,
  Download: AnimatedDownload,
  ShieldCheck: AnimatedShieldCheck,
  Check: AnimatedCheck,
  X: AnimatedX,
  MessageCircle: AnimatedMessageCircle,
  FileText: AnimatedFileText,
  FolderOpen: AnimatedFolderOpen,
  Settings: AnimatedSettings,
  Maximize: AnimatedMaximize,
  ZoomIn: AnimatedZoomIn,
  ZoomOut: AnimatedZoomOut,
  Pin: AnimatedPin,
  Link: AnimatedLink,
  Copy: AnimatedCopy,
  Edit3: AnimatedEdit3,
  Wrench: AnimatedWrench,
  Save: AnimatedSave,
  Clock: AnimatedClock,
  Calendar: AnimatedCalendar,
  User: AnimatedUser,
  Users: AnimatedUsers,
  Mail: AnimatedMail,
  Phone: AnimatedPhone,
  Bell: AnimatedBell,
  ThumbsUp: AnimatedThumbsUp,
  Rocket: AnimatedRocket,
  Sparkles: AnimatedSparkles,
  Heart: AnimatedHeart,
  Star: AnimatedStar
} as const
