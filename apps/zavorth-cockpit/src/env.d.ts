/// <reference types="react" />

declare module 'react-dom/client' {
  import { ReactNode } from 'react';
  export interface Root {
    render(children: ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element | DocumentFragment): Root;
}

declare module '@tabler/icons-react' {
  import { FC, SVGProps } from 'react';
  export interface IconProps extends SVGProps<SVGSVGElement> {
    size?: number | string;
    stroke?: number | string;
    color?: string;
    className?: string;
  }
  export type Icon = FC<IconProps>;

  export const IconActivity: Icon;
  export const IconAdjustmentsHorizontal: Icon;
  export const IconAlertTriangle: Icon;
  export const IconArrowLeft: Icon;
  export const IconArrowRight: Icon;
  export const IconArrowUpRight: Icon;
  export const IconArtboard: Icon;
  export const IconBolt: Icon;
  export const IconBookmark: Icon;
  export const IconBooks: Icon;
  export const IconBrain: Icon;
  export const IconCheck: Icon;
  export const IconChecklist: Icon;
  export const IconChevronDown: Icon;
  export const IconChevronRight: Icon;
  export const IconClock: Icon;
  export const IconCoins: Icon;
  export const IconColumns: Icon;
  export const IconCpu: Icon;
  export const IconDashboard: Icon;
  export const IconDatabase: Icon;
  export const IconDotsVertical: Icon;
  export const IconExternalLink: Icon;
  export const IconEye: Icon;
  export const IconFileCode: Icon;
  export const IconFileText: Icon;
  export const IconFilter: Icon;
  export const IconFingerprint: Icon;
  export const IconFlame: Icon;
  export const IconFolder: Icon;
  export const IconLanguage: Icon;
  export const IconLayersLinked: Icon;
  export const IconLayoutBoard: Icon;
  export const IconLayoutGrid: Icon;
  export const IconLayoutKanban: Icon;
  export const IconLayoutSidebarLeftCollapse: Icon;
  export const IconLayoutSidebarLeftExpand: Icon;
  export const IconLock: Icon;
  export const IconMaximize: Icon;
  export const IconMessage: Icon;
  export const IconMessage2: Icon;
  export const IconMessageDots: Icon;
  export const IconMicrophone: Icon;
  export const IconMoon: Icon;
  export const IconNetwork: Icon;
  export const IconPalette: Icon;
  export const IconPaperclip: Icon;
  export const IconPlayerPause: Icon;
  export const IconPlayerPlay: Icon;
  export const IconPlayerStop: Icon;
  export const IconPlus: Icon;
  export const IconPuzzle: Icon;
  export const IconRefresh: Icon;
  export const IconSearch: Icon;
  export const IconSend: Icon;
  export const IconServer: Icon;
  export const IconServer2: Icon;
  export const IconSettings: Icon;
  export const IconShield: Icon;
  export const IconShieldCheck: Icon;
  export const IconSparkles: Icon;
  export const IconSun: Icon;
  export const IconTag: Icon;
  export const IconTerminal: Icon;
  export const IconTerminal2: Icon;
  export const IconTool: Icon;
  export const IconTrash: Icon;
  export const IconUser: Icon;
  export const IconUsersGroup: Icon;
  export const IconX: Icon;
  export const IconZoomIn: Icon;
  export const IconZoomOut: Icon;
}
