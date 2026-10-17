'use client';

/**
 * canvasStudioIcons — shared lucide-react wrappers for the ZavorthControl
 * canvas studio chrome. Extracted verbatim from the panel (FASE 3); the
 * panel and every studio widget import their icons from here. The lucide
 * import is the panel's original superset so the wrappers stay
 * byte-identical; unused names tree-shake away.
 */
import {
  Sparkles,
  Code2,
  Type,
  BookOpen,
  Eye,
  GitCompare,
  Network,
  Box,
  ScrollText,
  Columns3,
  Palette,
  Search,
  Monitor,
  Tablet,
  Smartphone,
  Sliders,
  ShieldCheck,
  PanelRight,
  Zap,
  Check,
  MessageSquare,
  AlertTriangle,
  FileText,
  X,
  Copy,
  Terminal,
  Lock,
  Square,
  LayoutGrid,
  ZoomIn,
  ZoomOut,
  Maximize,
  Columns2,
  Maximize2,
  Minimize2,
  MousePointer,
  MousePointer2,
  Frame,
  Hand,
  Sun,
  Moon,
  Share2,
  ChevronDown,
  ArrowUp,
  Layers,
  Wifi,
  Battery,
  Download,
  Undo2,
  Loader2,
  CheckCircle2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  RotateCcw,
  Edit3,
} from 'lucide-react';

const StudioBrandIcon = ({ size = 15, className }: { size?: number; className?: string }) => (
  <Sparkles size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CodeIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Code2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const EyeIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Eye size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const DiffIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <GitCompare size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const NodeMapIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Network size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ArtifactsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Box size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LogsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ScrollText size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const VariantsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Columns3 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TokensIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Palette size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const InspectorIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Search size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const DesktopIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Monitor size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TabletIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Tablet size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MobileIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Smartphone size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SlidersIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Sliders size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CritiqueIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ShieldCheck size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZapIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Zap size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CheckIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Check size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const LightningIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Zap size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CommentBubbleIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <MessageSquare size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const AlertIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <AlertTriangle size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const FileIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <FileText size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CloseIcon = ({ size = 11, className }: { size?: number; className?: string }) => (
  <X size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const CopyIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Copy size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TerminalIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Terminal size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LockIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Lock size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const Layout1UpIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Square size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const Layout3UpIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Columns3 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LayoutGridIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <LayoutGrid size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZoomInIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ZoomIn size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZoomOutIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ZoomOut size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const FitScreenIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Maximize size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SplitIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Columns2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ExpandIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Maximize2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MinimizeIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Minimize2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const PointerCursorIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <MousePointer size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const HandPanIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Hand size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SunIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Sun size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MoonIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Moon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ShareLinkIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Share2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SubmitArrowIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ArrowUp size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const ChevronDownIcon = ({ size = 11, className }: { size?: number; className?: string }) => (
  <ChevronDown size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);
export {
  StudioBrandIcon,
  CodeIcon,
  EyeIcon,
  DiffIcon,
  NodeMapIcon,
  ArtifactsIcon,
  LogsIcon,
  VariantsIcon,
  TokensIcon,
  InspectorIcon,
  DesktopIcon,
  TabletIcon,
  MobileIcon,
  SlidersIcon,
  CritiqueIcon,
  ZapIcon,
  CheckIcon,
  LightningIcon,
  CommentBubbleIcon,
  AlertIcon,
  FileIcon,
  CloseIcon,
  CopyIcon,
  TerminalIcon,
  LockIcon,
  Layout1UpIcon,
  Layout3UpIcon,
  LayoutGridIcon,
  ZoomInIcon,
  ZoomOutIcon,
  FitScreenIcon,
  SplitIcon,
  ExpandIcon,
  MinimizeIcon,
  PointerCursorIcon,
  HandPanIcon,
  SunIcon,
  MoonIcon,
  ShareLinkIcon,
  SubmitArrowIcon,
  ChevronDownIcon,
};
