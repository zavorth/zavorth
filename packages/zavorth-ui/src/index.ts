/**
 * `@zavorth/ui` — the shared design system.
 *
 * One package, one set of tokens, one icon registry, one localization
 * mechanism, one set of primitives. Every host renders the same surfaces
 * because they are literally the same code.
 */

export {
  ZAVORTH_PALETTE,
  ZAVORTH_PALETTE_FAMILIES,
  clearResolvedTokenColors,
  resolveTokenColor,
  toHexColor,
  tokenVar,
} from './tokens';
export type {
  ZavorthPaletteFamily,
  TokenColorProperty,
} from './tokens';

export {
  applyThemeSkin,
  clearThemeSkin,
  DEFAULT_SKIN_ID,
  deriveThemePalette,
  documentThemeTarget,
  isDefaultSkin,
  paletteStorageKey,
  persistMode,
  persistPalette,
  persistSkinId,
  readStoredMode,
  readStoredSkinId,
  readSystemMode,
  resolveThemeMode,
  resolveThemePalette,
  resolveThemeSkin,
  synthesizeLightSeed,
  ThemePicker,
  ThemeProvider,
  THEME_PALETTE_ROLES,
  THEME_SKINS,
  THEME_SKINS_BY_ID,
  useTheme,
  ZAVORTH_MODE_ATTRIBUTE,
  ZAVORTH_SKIN_ATTRIBUTE,
  ZAVORTH_THEME_BOOT_SCRIPT,
  ZAVORTH_THEME_MODE_KEY,
  ZAVORTH_THEME_PALETTE_KEY,
  ZAVORTH_THEME_SKIN_KEY,
} from './themes';
export type {
  ResolvedThemeMode,
  ThemeContextValue,
  ThemeMode,
  ThemePalette,
  ThemePaletteRole,
  ThemePaintState,
  ThemePickerProps,
  ThemeProviderProps,
  ThemeSeed,
  ThemeSkin,
  ThemeSkinDefinition,
  ThemeTarget,
} from './themes';

export {
  ZAVORTH_MOTION_ATTRIBUTE,
  ZAVORTH_MOTION_STATES,
  motionStateAttributes,
  prefersReducedMotion,
} from './motion';
export type { ZavorthMotionState } from './motion';

export {
  CHROME_ICONS,
  EDITOR_ICONS,
  Icon,
  describeFileExtension,
  describeFileType,
  isChromeIconName,
  isEditorIconName,
  resolveToolIcon,
} from './icons';
export type {
  ChromeIconName,
  EditorIconName,
  FileTypeDescriptor,
  FileTypeTone,
  IconName,
  IconProps,
} from './icons';

export {
  DICTIONARIES,
  DEFAULT_LOCALE,
  ENGLISH_DICTIONARY,
  EN_MESSAGES,
  I18nProvider,
  LOCALE_DESCRIPTORS,
  ZAVORTH_LOCALES,
  createDefaultTranslator,
  createTranslator,
  defineLocale,
  formatMessage,
  isZavorthLocale,
  localeDirection,
  localeDisplayName,
  localeName,
  mergeDictionary,
  resolveLocale,
  resolveLocaleDetailed,
  resolveMessage,
  useLocale,
  useTranslator,
} from './i18n';
export type {
  CompleteLocaleDictionary,
  I18nProviderProps,
  LocaleDescriptor,
  LocaleDictionary,
  MessageKey,
  MessageValues,
  ResolvedLocale,
  TextDirection,
  Translator,
  ZavorthLocale,
} from './i18n';

export {
  ApprovalCard,
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Menu,
  MenuItem,
  MenuSeparator,
  Tooltip,
  ToastProvider,
  useToast,
} from './primitives';
export type {
  ApprovalCardProps,
  ApprovalDecision,
  ApprovalRisk,
  BadgeProps,
  BadgeTone,
  ButtonProps,
  ButtonSize,
  ButtonVariant,
  CardBodyProps,
  CardFooterProps,
  CardHeaderProps,
  CardProps,
  CardTitleProps,
  CardVariant,
  InputProps,
  MenuAlign,
  MenuItemProps,
  MenuProps,
  MenuSeparatorProps,
  MenuTriggerProps,
  TooltipPlacement,
  TooltipProps,
  ToastKind,
  ToastOptions,
  ToastAction,
  PromiseToastOptions,
  ToastApi,
} from './primitives';

export { HostProvider, createHost, useHost, useHostCapabilities } from './host';
export type {
  HostProviderProps,
  ZavorthHost,
  ZavorthHostCapabilities,
  ZavorthHostEnvironment,
  ZavorthHostKind,
  ZavorthHostNotification,
  ZavorthHostNotificationTone,
} from './host';

export {
  BrandIcon,
  MarketplaceView,
  CustomizeView,
} from './features/marketplace';
export type {
  BrandIconProps,
  MarketplaceViewProps,
  CustomizeViewProps,
  MarketplaceItem,
  MarketplaceTab,
  SkillFilterGroup,
  PluginSection,
  CustomItemPayload,
  MarketplaceOperations,
  ToolPermissionState,
} from './features/marketplace';

export {
  ActionApprovalCard,
  ChatApprovalCard,
  EffortPanel,
  TurnTokenomicsBadge,
  MediaLightbox,
  SecretText,
  containsSecretToken,
  RichMessageBody,
  tryParsePrismFence,
  MessageBubble,
  ChatThread,
  CANONICAL_EFFORT_CONFIGS,
  normalizeEffortAlias,
} from './features/chat';
export type {
  ActionApprovalCardProps,
  ApprovalRequest,
  ApprovalRiskLevel,
  ApprovalStatus,
  ChatAttachment,
  ChatAttachmentKind,
  ChatMessage,
  ChatThreadProps,
  EffortConfig,
  EffortLevel,
  EffortPanelProps,
  MediaLightboxItem,
  MediaLightboxProps,
  MessageBubbleProps,
  MessageRole,
  RichCodeBlockSlotProps,
  RichMessageBodyProps,
  RichWidgetSpecPayload,
  SecretTextProps,
  ToolCallItem,
  TurnTokenomics,
  TurnTokenomicsBadgeProps,
} from './features/chat';

export {
  SessionsSidebar,
  BotsSidebar,
  ProjectsSidebar,
  UnifiedSidebar,
  DISPLAY_OPTIONS_POPOVER_ID,
  DATE_GROUP_LABELS,
  groupSessionsByDate,
} from './features/sidebar';
export type {
  SidebarTab,
  SessionStatusIndicator,
  SessionTriageFilter,
  TriagePillItem,
  SessionEnvironment,
  SessionSource,
  SessionEnvironmentFilter,
  SidebarTriageStatus,
  SidebarDisplayFlags,
  SidebarActiveFilterChip,
  SessionSummary,
  DateGroupKey,
  SidebarSortOrder,
  ProjectSortOrder,
  SidebarGroupingMode,
  BotComposition,
  BotIsolationMode,
  BotPresence,
  BotAvatarKind,
  BotLook,
  BotSummary,
  BotGroupSummary,
  ProjectWorktree,
  ProjectSummary,
  SessionsSidebarProps,
  BotsSidebarProps,
  ProjectsSidebarProps,
  UnifiedSidebarProps,
} from './features/sidebar';

export {
  AvatarForge,
  ProceduralAvatar,
  renderAvatarSvg,
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  buildAvatarSvg,
  buildBodyPath,
  fingerprintOf,
  hslToHex,
  isAvatarShapeId,
  isCoordinatorName,
  proposeAvatarName,
  projectEyes,
  resolveAvatarShape,
  seededRandom,
  shapeRadius,
  synthesizeAvatarDna,
  NEUTRAL_GAZE,
  ChannelClusterAvatar,
} from './features/bots';
export type {
  AvatarDna,
  AvatarForgeProps,
  AvatarIdentityOverrides,
  AvatarPaletteId,
  AvatarPoint,
  AvatarShapeId,
  AvatarGaze,
  AvatarEyeProjection,
  ProceduralAvatarProps,
  ChannelMemberAvatar,
  ChannelClusterAvatarProps,
} from './features/bots';

export {
  DEFAULT_SETTINGS_TAB,
  isSettingsTabId,
  parseSettingsTab,
  SETTINGS_TABS,
  SettingsSection,
  SettingsView,
} from './features/settings';
export type {
  SettingsHost,
  SettingsSectionProps,
  SettingsSystemInfo,
  SettingsSystemInfoStatus,
  SettingsTabDefinition,
  SettingsTabId,
  SettingsViewProps,
  SettingsExtraTab,
} from './features/settings';



