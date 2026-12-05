import { useTranslator } from '@zavorth/ui';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconActivity,
  IconArchive,
  IconAward,
  IconBell,
  IconBolt,
  IconBook,
  IconBookmark,
  IconBrain,
  IconBriefcase,
  IconBug,
  IconBulb,
  IconCalendar,
  IconCamera,
  IconChartBar,
  IconChecklist,
  IconCloud,
  IconCode,
  IconColorPicker,
  IconCompass,
  IconCpu,
  IconDatabase,
  IconFileText,
  IconFlame,
  IconFolder,
  IconGitBranch,
  IconHash,
  IconHeadphones,
  IconHeart,
  IconHome,
  IconInbox,
  IconKey,
  IconLayersSubtract,
  IconLayoutGrid,
  IconListDetails,
  IconLock,
  IconMail,
  IconMapPin,
  IconMessage,
  IconMicrophone,
  IconMusic,
  IconPackage,
  IconPalette,
  IconPhoto,
  IconRobot,
  IconRocket,
  IconSearch,
  IconShield,
  IconSparkles,
  IconSpeakerphone,
  IconStar,
  IconTag,
  IconTarget,
  IconTerminal2,
  IconTool,
  IconUsers,
  IconVideo,
  IconWand,
  IconWorld,
} from '@tabler/icons-react';

export type IconGroupId = 'all' | 'general' | 'dev' | 'media' | 'work' | 'creative';

export interface IconCatalogEntry {
  readonly key: string;
  readonly group: Exclude<IconGroupId, 'all'>;
  readonly keywords: string;
}

export const ICON_CATALOG: readonly IconCatalogEntry[] = [
  // General
  { key: 'hash', group: 'general', keywords: 'hash canal channel padrao default' },
  { key: 'folder', group: 'general', keywords: 'folder pasta categoria group' },
  { key: 'home', group: 'general', keywords: 'home inicio casa geral main' },
  { key: 'inbox', group: 'general', keywords: 'inbox entrada mensagens mail' },
  { key: 'bookmark', group: 'general', keywords: 'bookmark favorito salvo pin' },
  { key: 'star', group: 'general', keywords: 'star estrela destaque top' },
  { key: 'bell', group: 'general', keywords: 'bell sino notificacao alerta' },
  { key: 'speakerphone', group: 'general', keywords: 'speakerphone anuncios avisos news' },
  { key: 'world', group: 'general', keywords: 'world globo web publico global' },
  { key: 'lock', group: 'general', keywords: 'lock cadeado privado seguranca' },
  { key: 'users', group: 'general', keywords: 'users equipe time pessoas comunidade' },
  { key: 'map', group: 'general', keywords: 'map pin local viagem mapa' },
  // Dev & AI
  { key: 'code', group: 'dev', keywords: 'code codigo dev engenharia software' },
  { key: 'terminal', group: 'dev', keywords: 'terminal cli console shell' },
  { key: 'cpu', group: 'dev', keywords: 'cpu hardware system core infra' },
  { key: 'database', group: 'dev', keywords: 'database banco dados sql storage' },
  { key: 'git', group: 'dev', keywords: 'git branch versao deploy pr' },
  { key: 'bug', group: 'dev', keywords: 'bug error debug issue qa' },
  { key: 'cloud', group: 'dev', keywords: 'cloud nuvem servidor ops' },
  { key: 'robot', group: 'dev', keywords: 'robot bot agente ia ai automacao' },
  { key: 'brain', group: 'dev', keywords: 'brain cerebro ia memoria pesquisa' },
  { key: 'shield', group: 'dev', keywords: 'shield escudo seguranca auth permissao' },
  { key: 'key', group: 'dev', keywords: 'key chave token acesso api' },
  { key: 'tool', group: 'dev', keywords: 'tool ferramenta manutencao config' },
  // Media
  { key: 'photo', group: 'media', keywords: 'photo foto imagem galeria midia' },
  { key: 'video', group: 'media', keywords: 'video filme gravacao stream' },
  { key: 'camera', group: 'media', keywords: 'camera captura fotografia' },
  { key: 'music', group: 'media', keywords: 'music musica audio som' },
  { key: 'headphones', group: 'media', keywords: 'headphones fone podcast audio' },
  { key: 'mic', group: 'media', keywords: 'mic microfone voz reuniao' },
  // Work & Product
  { key: 'rocket', group: 'work', keywords: 'rocket foguete lancamento release produto' },
  { key: 'briefcase', group: 'work', keywords: 'briefcase trabalho negocio empresa' },
  { key: 'chart', group: 'work', keywords: 'chart grafico metricas analytics dados' },
  { key: 'target', group: 'work', keywords: 'target meta objetivo okr foco' },
  { key: 'checklist', group: 'work', keywords: 'checklist tarefas todo sprint' },
  { key: 'calendar', group: 'work', keywords: 'calendar agenda cronograma evento' },
  { key: 'book', group: 'work', keywords: 'book livro docs documentacao wiki' },
  { key: 'file', group: 'work', keywords: 'file arquivo documento nota' },
  { key: 'mail', group: 'work', keywords: 'mail email contato suporte' },
  { key: 'package', group: 'work', keywords: 'package pacote entrega build' },
  { key: 'activity', group: 'work', keywords: 'activity pulso status monitoramento' },
  { key: 'archive', group: 'work', keywords: 'archive arquivo historico' },
  // Creative
  { key: 'sparkles', group: 'creative', keywords: 'sparkles brilho ia magia destaque' },
  { key: 'palette', group: 'creative', keywords: 'palette paleta design arte ui ux' },
  { key: 'wand', group: 'creative', keywords: 'wand varinha criativo efeito' },
  { key: 'bulb', group: 'creative', keywords: 'bulb lampada ideia brainstorm' },
  { key: 'flame', group: 'creative', keywords: 'flame fogo quente urgente trend' },
  { key: 'bolt', group: 'creative', keywords: 'bolt raio rapido energia' },
  { key: 'compass', group: 'creative', keywords: 'compass bussola explorar guia' },
  { key: 'layers', group: 'creative', keywords: 'layers stack layout system' },
  { key: 'award', group: 'creative', keywords: 'award premio conquista qualidade' },
  { key: 'tag', group: 'creative', keywords: 'tag etiqueta categoria label' },
  { key: 'heart', group: 'creative', keywords: 'heart coracao favorito bem estar' },
];

export const CUSTOM_COLOR_SWATCHES = [
  { id: 'default', value: null, label: 'Default' },
  { id: 'indigo', value: '#6366f1', label: 'Indigo' },
  { id: 'emerald', value: '#10b981', label: 'Emerald' },
  { id: 'amber', value: '#f59e0b', label: 'Amber' },
  { id: 'rose', value: '#f43f5e', label: 'Rose' },
  { id: 'violet', value: '#8b5cf6', label: 'Violet' },
  { id: 'cyan', value: '#06b6d4', label: 'Cyan' },
  { id: 'orange', value: '#f97316', label: 'Orange' },
] as const;

export function renderCatalogGlyph(
  icon: string | null | undefined,
  size = 14,
  color?: string | null,
  fallback: 'folder' | 'hash' = 'hash',
): React.ReactNode {
  const key = icon || fallback;
  const style = color ? { color } : undefined;
  const props = { size, stroke: 1.75, style, 'aria-hidden': true as const, className: 'shrink-0' };
  switch (key) {
    case 'folder': return <IconFolder {...props} />;
    case 'home': return <IconHome {...props} />;
    case 'inbox': return <IconInbox {...props} />;
    case 'bookmark': return <IconBookmark {...props} />;
    case 'star': return <IconStar {...props} />;
    case 'bell': return <IconBell {...props} />;
    case 'speakerphone': return <IconSpeakerphone {...props} />;
    case 'world': return <IconWorld {...props} />;
    case 'lock': return <IconLock {...props} />;
    case 'users': return <IconUsers {...props} />;
    case 'map': return <IconMapPin {...props} />;
    case 'code': return <IconCode {...props} />;
    case 'terminal': return <IconTerminal2 {...props} />;
    case 'cpu': return <IconCpu {...props} />;
    case 'database': return <IconDatabase {...props} />;
    case 'git': return <IconGitBranch {...props} />;
    case 'bug': return <IconBug {...props} />;
    case 'cloud': return <IconCloud {...props} />;
    case 'robot': return <IconRobot {...props} />;
    case 'brain': return <IconBrain {...props} />;
    case 'shield': return <IconShield {...props} />;
    case 'key': return <IconKey {...props} />;
    case 'tool': return <IconTool {...props} />;
    case 'photo': return <IconPhoto {...props} />;
    case 'video': return <IconVideo {...props} />;
    case 'camera': return <IconCamera {...props} />;
    case 'music': return <IconMusic {...props} />;
    case 'headphones': return <IconHeadphones {...props} />;
    case 'mic': return <IconMicrophone {...props} />;
    case 'rocket': return <IconRocket {...props} />;
    case 'briefcase': return <IconBriefcase {...props} />;
    case 'chart': return <IconChartBar {...props} />;
    case 'target': return <IconTarget {...props} />;
    case 'checklist': return <IconChecklist {...props} />;
    case 'calendar': return <IconCalendar {...props} />;
    case 'book': return <IconBook {...props} />;
    case 'file': return <IconFileText {...props} />;
    case 'mail': return <IconMail {...props} />;
    case 'package': return <IconPackage {...props} />;
    case 'activity': return <IconActivity {...props} />;
    case 'archive': return <IconArchive {...props} />;
    case 'sparkles': return <IconSparkles {...props} />;
    case 'palette': return <IconPalette {...props} />;
    case 'wand': return <IconWand {...props} />;
    case 'bulb': return <IconBulb {...props} />;
    case 'flame': return <IconFlame {...props} />;
    case 'bolt': return <IconBolt {...props} />;
    case 'compass': return <IconCompass {...props} />;
    case 'layers': return <IconLayersSubtract {...props} />;
    case 'award': return <IconAward {...props} />;
    case 'tag': return <IconTag {...props} />;
    case 'heart': return <IconHeart {...props} />;
    case 'gallery': return <IconLayoutGrid {...props} />;
    case 'topics': return <IconListDetails {...props} />;
    case 'stream': return <IconMessage {...props} />;
    case 'hash':
    default:
      return <IconHash {...props} />;
  }
}

export interface IconColorPickerTriggerProps {
  readonly icon: string | null;
  readonly color: string | null;
  readonly fallback?: 'folder' | 'hash';
  readonly onChangeIcon: (icon: string | null) => void;
  readonly onChangeColor: (color: string | null) => void;
  readonly testId?: string;
}

export const IconColorPickerTrigger: React.FC<IconColorPickerTriggerProps> = ({
  icon,
  color,
  fallback = 'hash',
  onChangeIcon,
  onChangeColor,
  testId = 'icon-color-picker-trigger',
}) => {
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const uiT = useTranslator();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<IconGroupId>('all');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent): void => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const filteredIcons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ICON_CATALOG.filter((entry) => {
      if (group !== 'all' && entry.group !== group) return false;
      if (!q) return true;
      return entry.key.includes(q) || entry.keywords.includes(q);
    });
  }, [search, group]);

  const isCustomColor = Boolean(color && !CUSTOM_COLOR_SWATCHES.some((s) => s.value === color));

  const groups: readonly { readonly id: IconGroupId; readonly label: string }[] = [
    { id: 'all', label: uiT('common.all') },
    { id: 'general', label: uiT('settings.tab.general') },
    { id: 'dev', label: 'Dev & IA' },
    { id: 'media', label: uiT('conversations.ui.media') },
    { id: 'work', label: uiT('conversations.ui.work') },
    { id: 'creative', label: uiT('conversations.ui.creative') },
  ];

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        data-testid={testId}
        aria-expanded={open}
        aria-label={uiT('conversations.ui.pick_icon_and_color')}
        title={uiT('conversations.ui.click_to_customize_icon_and_color')}
        onClick={() => setOpen((v) => !v)}
        className="group inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zv-line bg-zv-surface text-zv-secondary transition-all hover:border-zv-line-strong hover:bg-zv-hover"
        style={color ? { borderColor: `${color}45`, backgroundColor: `${color}12` } : undefined}
      >
        {renderCatalogGlyph(icon, 18, color, fallback)}
      </button>

      {open ? (
        <div
          data-testid="icon-color-picker-popover"
          className="absolute left-0 top-12 z-50 w-[312px] rounded-2xl border border-zv-line bg-zv-canvas p-3 shadow-[0_20px_50px_rgba(0,0,0,0.18)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150"
        >
          <div className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface px-2.5 py-1.5 text-xs focus-within:border-zv-line-strong">
            <IconSearch size={13} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={uiT('conversations.ui.search_icons_count', { count: String(ICON_CATALOG.length) })}
              className="min-w-0 flex-1 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            {icon ? (
              <button
                type="button"
                onClick={() => onChangeIcon(null)}
                className="shrink-0 text-[10.5px] font-medium text-zv-muted hover:text-zv-primary"
              >
                {uiT('onboarding.shell.clearSearchLabel')}
              </button>
            ) : null}
          </div>

          <div className="mb-2 flex items-center gap-1 overflow-x-auto pb-0.5">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroup(g.id)}
                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  group === g.id
                    ? 'bg-zv-primary text-zv-canvas'
                    : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="grid max-h-40 grid-cols-8 gap-1 overflow-y-auto pr-0.5">
            {filteredIcons.map((entry) => {
              const selected = icon === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-label={entry.key}
                  aria-pressed={selected}
                  onClick={() => onChangeIcon(selected ? null : entry.key)}
                  className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
                    selected
                      ? 'bg-zv-primary text-zv-canvas shadow-xs'
                      : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  {renderCatalogGlyph(entry.key, 15, selected ? undefined : color)}
                </button>
              );
            })}
            {filteredIcons.length === 0 ? (
              <div className="col-span-8 py-4 text-center text-[11px] text-zv-muted">
                {uiT('conversations.ui.no_matching_icons')}
              </div>
            ) : null}
          </div>

          <div className="mt-2.5 border-t border-zv-line/70 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {CUSTOM_COLOR_SWATCHES.map((swatch) => {
                const selected = color === swatch.value;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={selected}
                    onClick={() => onChangeColor(swatch.value)}
                    className={`flex h-5 w-5 items-center justify-center rounded-full border transition-transform hover:scale-110 ${
                      selected ? 'ring-2 ring-zv-primary ring-offset-1 ring-offset-zv-canvas' : 'border-zv-line'
                    }`}
                    style={{ backgroundColor: swatch.value ?? 'var(--zv-alias-surface-raised)' }}
                  >
                    {swatch.value === null ? <span className="h-1.5 w-1.5 rounded-full bg-zv-muted/60" /> : null}
                  </button>
                );
              })}
              <label
                title={uiT('conversations.ui.custom_color')}
                className={`relative ml-auto inline-flex h-5 cursor-pointer items-center gap-1 rounded-full border px-2 text-[10.5px] font-medium transition-colors ${
                  isCustomColor
                    ? 'border-zv-primary bg-zv-surface text-zv-primary'
                    : 'border-zv-line bg-zv-surface text-zv-secondary hover:border-zv-line-strong'
                }`}
              >
                <IconColorPicker size={11} stroke={1.8} style={isCustomColor && color ? { color } : undefined} />
                <span className="font-mono text-[10px]">
                  {isCustomColor && color ? color.toUpperCase() : uiT('conversations.ui.hex')}
                </span>
                <input
                  type="color"
                  aria-label={uiT('conversations.ui.custom_color')}
                  value={color ?? '#6366f1'}
                  onChange={(e) => onChangeColor(e.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
