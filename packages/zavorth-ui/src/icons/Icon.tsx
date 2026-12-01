import type { ReactElement } from 'react';
import {
  IconActivity,
  IconAdjustments,
  IconAlertCircle,
  IconAlertTriangle,
  IconBraces,
  IconBrandCpp,
  IconBrandCss3,
  IconBrandGolang,
  IconBrandHtml5,
  IconBrandJavascript,
  IconBrandPowershell,
  IconBrandPython,
  IconBrandReact,
  IconBrandRust,
  IconBrandSvelte,
  IconBrandTypescript,
  IconBrandVue,
  IconCategory,
  IconChartBar,
  IconChartLine,
  IconChecklist,
  IconCpu,
  IconCube,
  IconDatabase,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconFileCode,
  IconFileDescription,
  IconFilePlus,
  IconFileSpreadsheet,
  IconFileTypeDocx,
  IconFileTypePdf,
  IconFlask,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconForms,
  IconFunction,
  IconGitBranch,
  IconGitCommit,
  IconGitCompare,
  IconGitMerge,
  IconGitPullRequest,
  IconKey,
  IconLink,
  IconList,
  IconListDetails,
  IconListTree,
  IconMessageCircle,
  IconPackage,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPresentation,
  IconPuzzle,
  IconQuote,
  IconRobot,
  IconSearch,
  IconServer,
  IconTag,
  IconTerminal,
  IconTerminal2,
  IconTool,
  IconTrash,
  IconUser,
  IconUsers,
  IconVariable,
} from '@tabler/icons-react';
import type { TablerIcon } from '@tabler/icons-react';
import { CHROME_ICONS, isChromeIconName } from './registry';
import type { EditorIconName, IconName } from './registry';

export const EDITOR_SVG_ICONS: Readonly<Record<EditorIconName, TablerIcon>> = {
  'editor.account': IconUser,
  'editor.agent-session': IconUser,
  'editor.agent-team': IconUsers,
  'editor.breakpoint': IconPlayerPause,
  'editor.checklist': IconChecklist,
  'editor.code-output': IconTerminal,
  'editor.comment': IconMessageCircle,
  'editor.console': IconTerminal2,
  'editor.debug-pause': IconPlayerPause,
  'editor.debug-start': IconPlayerPlay,
  'editor.debug-stop': IconPlayerStop,
  'editor.diff': IconGitCompare,
  'editor.error': IconAlertCircle,
  'editor.file-code': IconFileCode,
  'editor.file-doc': IconFileTypeDocx,
  'editor.file-new': IconFilePlus,
  'editor.file-pdf': IconFileTypePdf,
  'editor.file-save': IconDeviceFloppy,
  'editor.file-sheet': IconFileSpreadsheet,
  'editor.file-slides': IconPresentation,
  'editor.file-trash': IconTrash,
  'editor.folder': IconFolder,
  'editor.folder-new': IconFolderPlus,
  'editor.folder-open': IconFolderOpen,
  'editor.git-branch': IconGitBranch,
  'editor.git-commit': IconGitCommit,
  'editor.git-merge': IconGitMerge,
  'editor.git-pull-request': IconGitPullRequest,
  'editor.graph': IconChartBar,
  'editor.graph-line': IconChartLine,
  'editor.json': IconBraces,
  'editor.lang-cpp': IconBrandCpp,
  'editor.lang-css': IconBrandCss3,
  'editor.lang-go': IconBrandGolang,
  'editor.lang-html': IconBrandHtml5,
  'editor.lang-js': IconBrandJavascript,
  'editor.lang-python': IconBrandPython,
  'editor.lang-react': IconBrandReact,
  'editor.lang-rust': IconBrandRust,
  'editor.lang-svelte': IconBrandSvelte,
  'editor.lang-ts': IconBrandTypescript,
  'editor.lang-vue': IconBrandVue,
  'editor.list-flat': IconList,
  'editor.list-tree': IconListTree,
  'editor.markdown': IconFileDescription,
  'editor.model-catalog': IconDatabase,
  'editor.model-provider': IconCpu,
  'editor.output-channel': IconListDetails,
  'editor.package': IconPackage,
  'editor.pulse-live': IconActivity,
  'editor.references': IconLink,
  'editor.remote': IconDeviceDesktop,
  'editor.robot-agent': IconRobot,
  'editor.running': IconPlayerPlay,
  'editor.search': IconSearch,
  'editor.server': IconServer,
  'editor.source-control': IconGitBranch,
  'editor.symbol-class': IconCube,
  'editor.symbol-constant': IconKey,
  'editor.symbol-enum': IconCategory,
  'editor.symbol-field': IconForms,
  'editor.symbol-interface': IconPuzzle,
  'editor.symbol-keyword': IconTag,
  'editor.symbol-method': IconFunction,
  'editor.symbol-property': IconAdjustments,
  'editor.symbol-string': IconQuote,
  'editor.symbol-variable': IconVariable,
  'editor.terminal': IconTerminal2,
  'editor.terminal-bash': IconTerminal,
  'editor.terminal-powershell': IconBrandPowershell,
  'editor.testing': IconFlask,
  'editor.tools': IconTool,
  'editor.warning': IconAlertTriangle,
};

export interface IconProps {
  /** Qualified icon name. The family prefix is part of the name. */
  readonly name: IconName;
  /** Box size in pixels. Defaults to 16. */
  readonly size?: number;
  /** Stroke width for the chrome family. Defaults to 1.75. */
  readonly stroke?: number;
  /** Class applied to the rendered element. */
  readonly className?: string;
  /**
   * Accessible name. When it is absent the icon is decorative and is hidden
   * from assistive technology.
   */
  readonly label?: string;
}

/**
 * Renders an icon from the closed Zavorth registry as a crisp inline SVG.
 */
export function Icon({ name, size = 16, stroke = 1.75, className, label }: IconProps): ReactElement | null {
  const accessibility = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  if (!name || typeof name !== 'string') {
    return null;
  }

  if (isChromeIconName(name)) {
    const Glyph = CHROME_ICONS[name];
    if (!Glyph) return null;
    return (
      <Glyph
        size={size}
        stroke={stroke}
        className={className}
        {...accessibility}
      />
    );
  }

  const EditorGlyph = EDITOR_SVG_ICONS[name];
  return (
    <EditorGlyph
      size={size}
      stroke={stroke}
      className={className}
      {...accessibility}
    />
  );
}
