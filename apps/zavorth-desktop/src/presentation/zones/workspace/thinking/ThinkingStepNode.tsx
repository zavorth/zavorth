import React, { useState } from 'react';
import {
  IconFileText,
  IconFilePlus,
  IconFileDiff,
  IconGitFork,
  IconSearch,
  IconWorld,
  IconTerminal2,
  IconCopy,
  IconCheck,
  IconChevronRight,
  IconArrowBackUp,
  IconEye,
} from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';
import { stableSubagentHash } from '@zavorth/core';
import { openInStudio, rollbackFileChange } from '../../../../core/studio/StudioGateway';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

const SUBAGENT_GLYPH_TONES = [
  'bg-zv-accent-solid',
  'bg-zv-success-solid',
  'bg-zv-warning-solid',
  'bg-zv-danger-solid',
] as const;

const SUBAGENT_PIXEL_SPRITES: readonly (readonly string[])[] = [
  // 0: Classic Space Invader (antennas + wide arms + legs)
  ['.#..#.', '######', '#.##.#', '######', '.#..#.', '#....#'],
  // 1: Cute Ghost (dome + eyes + wavy bottom)
  ['.####.', '######', '#.##.#', '######', '######', '#.##.#'],
  // 2: Rocket Ship (nosecone + cockpit + wide fins)
  ['..##..', '..##..', '.####.', '.#..#.', '######', '#.##.#'],
  // 3: Cat / Fox (tall ears + cheeks + chin)
  ['#....#', '##..##', '#.##.#', '######', '.####.', '..##..'],
  // 4: Plump Slime (rounded dome + wide base)
  ['......', '..##..', '.####.', '#.##.#', '######', '######'],
  // 5: Crown Bot (3-point crown + visor + base)
  ['#.##.#', '######', '#.##.#', '######', '.####.', '.####.'],
  // 6: Bat / Winged Drone (spread wings + narrow tail)
  ['.#..#.', '#.##.#', '######', '######', '.####.', '..##..'],
  // 7: Octo / Squid (round head + 3 tentacles)
  ['.####.', '######', '#.##.#', '.####.', '#.##.#', '#....#'],
  // 8: Mushroom / Toad (wide cap + narrow stem)
  ['.####.', '#.##.#', '######', '..##..', '..##..', '.####.'],
  // 9: Crab Pinchers (raised claws + shell + legs)
  ['#....#', '#.##.#', '.####.', '######', '.#..#.', '#....#'],
  // 10: Diamond Star Bot (diamond silhouette + eye)
  ['..##..', '.####.', '##..##', '######', '.####.', '..##..'],
  // 11: Shield Knight (flat helm + visor + tapered point)
  ['######', '#.##.#', '######', '######', '.####.', '..##..'],
];

/**
 * Curated 6x6 retro pixel-art bot/creature sprite for ephemeral subagents.
 * Uses integer 3px x 3px crisp square pixels (zero gap, zero radius) and transparent background,
 * with independent deterministic hashing for sprite silhouette and color so siblings look distinct.
 */
const SubagentPixelIdenticon: React.FC<{
  readonly seed: string;
  readonly running: boolean;
}> = ({ seed, running }) => {
  const toneHash = Math.abs(stableSubagentHash(`${seed}#tone`));
  const spriteHash = Math.abs(stableSubagentHash(`${seed}#sprite`));
  const tone = SUBAGENT_GLYPH_TONES[toneHash % SUBAGENT_GLYPH_TONES.length] ?? 'bg-zv-accent-solid';
  const sprite =
    SUBAGENT_PIXEL_SPRITES[spriteHash % SUBAGENT_PIXEL_SPRITES.length] ?? SUBAGENT_PIXEL_SPRITES[0]!;
  const cells: boolean[] = [];
  for (const row of sprite) {
    for (let c = 0; c < row.length; c += 1) {
      cells.push(row[c] === '#');
    }
  }
  return (
    <span
      data-testid="subagent-pixel-identicon"
      className="inline-grid grid-cols-6 gap-0 w-[18px] h-[18px] shrink-0 bg-transparent"
      style={{
        animation: running
          ? 'zvSubagentPixelHop 1.3s ease-in-out infinite'
          : 'zvSubagentPixelIdle 3.8s ease-in-out infinite',
      }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes zvSubagentPixelHop {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-2px); }
        }
        @keyframes zvSubagentPixelIdle {
          0%, 100% { opacity: 0.94; }
          50% { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          [data-testid="subagent-pixel-identicon"] { animation: none !important; }
        }
      `}</style>
      {cells.map((lit, idx) => (
        <span
          key={idx}
          className={`w-[3px] h-[3px] rounded-none ${
            lit
              ? `${tone} ${running ? 'animate-pulse' : ''}`
              : 'bg-transparent'
          }`}
        />
      ))}
    </span>
  );
};

export interface DiffLine {
  readonly num: number;
  readonly type: 'add' | 'del' | 'same';
  readonly code: string;
}

export interface MatchLine {
  readonly file: string;
  readonly line: number;
  readonly snippet: string;
}

export interface ThinkingStep {
  readonly id: string;
  readonly type: 'search' | 'web_search' | 'read' | 'create' | 'edit' | 'execute' | 'handoff';
  readonly label: string;
  readonly shortName?: string;
  readonly delegateTarget?: string;
  readonly delegateKind?: 'bot' | 'subagent';
  readonly path?: string;
  readonly query?: string;
  readonly sourceDomain?: string;
  readonly summary?: string;
  readonly matches?: readonly MatchLine[];
  readonly codeSnippet?: string;
  readonly diffLines?: readonly DiffLine[];
  readonly addedLines?: number;
  readonly removedLines?: number;
  readonly command?: string;
  readonly output?: string;
  readonly status: 'running' | 'completed';
}

export interface ThinkingStepNodeProps {
  readonly step: ThinkingStep;
  readonly onInspectToolCall?: (step: ThinkingStep) => void;
}

export const ThinkingStepNode: React.FC<ThinkingStepNodeProps> = ({
  step,
  onInspectToolCall,
}) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isRollbackDone, setIsRollbackDone] = useState(false);

  const inspectLabel = t('chat.tool.inspect');

  const handleCopy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const handleRollback = async (e: React.MouseEvent, filePath: string) => {
    e.stopPropagation();
    try {
      const ok = await rollbackFileChange(filePath);
      if (ok) {
        setIsRollbackDone(true);
        setTimeout(() => setIsRollbackDone(false), 2000);
      }
    } catch (err) {
      rendererLogger.error('[ThinkingStepNode] Rollback failed:', err);
    }
  };

  const handleOpenStudio = (e: React.MouseEvent, filePath: string, action: 'read' | 'create' | 'edit') => {
    e.stopPropagation();
    openInStudio({
      filePath,
      action,
      lineNumber: 1,
    });
  };

  const renderIcon = () => {
    if (step.type === 'handoff' && step.delegateTarget) {
      if (step.delegateKind === 'bot') {
        return (
          <span
            data-testid="bot-delegation-avatar"
            className={`inline-flex items-center justify-center rounded-full shrink-0 ${
              step.status === 'running' ? 'ring-1 ring-zv-accent/70 animate-pulse' : ''
            }`}
          >
            <ProceduralAvatar name={step.delegateTarget} size={18} />
          </span>
        );
      }
      return (
        <SubagentPixelIdenticon
          seed={step.delegateTarget}
          running={step.status === 'running'}
        />
      );
    }
    if (step.status === 'running') {
      return <div className="step-spinner" />;
    }
    switch (step.type) {
      case 'search':
        return <IconSearch size={12} className="text-zv-muted shrink-0" />;
      case 'web_search':
        return <IconWorld size={12} className="text-zv-muted shrink-0" />;
      case 'read':
        return <IconFileText size={12} className="text-zv-muted shrink-0" />;
      case 'create':
        return <IconFilePlus size={12} className="text-zv-muted shrink-0" />;
      case 'edit':
        return <IconFileDiff size={12} className="text-zv-muted shrink-0" />;
      case 'execute':
        return <IconTerminal2 size={12} className="text-zv-muted shrink-0" />;
      case 'handoff':
        return <IconGitFork size={12} className="text-zv-accent-solid shrink-0" />;
      default:
        return <IconFileText size={12} className="text-zv-muted shrink-0" />;
    }
  };

  return (
    <div className="flex flex-col gap-0.5 text-[12px] select-none group/step">
      {/* Calm 1-line Trigger Row: quiet, borderless, zero heavy boxes/borders */}
      <div className="flex items-center justify-between py-0.5 gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 text-[12px] text-zv-muted hover:text-zv-secondary transition-colors cursor-pointer text-left min-w-0 flex-1 group border-none bg-transparent p-0"
          aria-expanded={isOpen}
        >
          <IconChevronRight
            size={11}
            stroke={1.6}
            className={`shrink-0 text-zv-muted group-hover:text-zv-secondary transition-transform duration-150 ${
              isOpen ? 'rotate-90 text-zv-secondary' : ''
            }`}
          />

          <span className="shrink-0">{renderIcon()}</span>

          {/* Step Label */}
          <div className="flex items-center gap-1.5 truncate">
            {step.type === 'handoff' ? (
              <>
                <span className="text-zv-muted">{t('chat.handoff.label')}</span>
                {step.delegateTarget && (
                  <span className="font-medium text-zv-primary shrink-0">
                    {step.delegateTarget}
                  </span>
                )}
                {step.summary && (
                  <span className="text-zv-secondary truncate">{step.summary}</span>
                )}
              </>
            ) : (
              <>
                <span>{step.label}</span>
                {step.shortName && (
                  <span className="font-mono text-zv-secondary text-[11.5px]">
                    {step.shortName}
                  </span>
                )}
                {step.query && (
                  <span className="font-mono text-zv-secondary text-[11.5px]">
                    &quot;{step.query}&quot;
                  </span>
                )}
                {step.type === 'edit' && step.addedLines !== undefined && (
                  <span className="font-mono text-[10.5px] tabular-nums">
                    <span className="text-zv-success">+{step.addedLines}</span>{' '}
                    <span className="text-zv-danger">-{step.removedLines}</span>
                  </span>
                )}
              </>
            )}
          </div>
        </button>

        {/* Hover Inspect Action */}
        {onInspectToolCall && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectToolCall(step);
            }}
            className="opacity-0 group-hover/step:opacity-100 flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-zv-muted hover:text-zv-secondary hover:bg-zv-hover border border-zv-line-subtle transition-opacity cursor-pointer shrink-0"
            title={inspectLabel}
            aria-label={inspectLabel}
            data-testid="tool-inspect-button"
          >
            <IconEye size={11} />
            <span>{inspectLabel}</span>
          </button>
        )}
      </div>

      {/* Accordion Drawer: Structured Details */}
      {isOpen && (
        <div className="ml-4 mt-0.5 mb-1.5 p-2 bg-zv-canvas/80 border border-zv-line rounded-lg text-[11px] font-mono text-zv-secondary select-text">
          {/* File Header Bar (If file-based step) */}
          {step.path && (
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-zv-line-subtle text-zv-muted text-[10.5px]">
              <span className="truncate pr-2">{step.path}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(step.path ?? '')}
                  className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
                  title={t('workspace.copyPath')}
                >
                  {copied ? <IconCheck size={11} className="text-zv-success" /> : <IconCopy size={11} />}
                </button>

                {step.type === 'edit' && (
                  <button
                    type="button"
                    onClick={(e) => void handleRollback(e, step.path ?? '')}
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-zv-line text-zv-secondary hover:text-zv-danger hover:border-zv-line-danger transition-colors cursor-pointer"
                    title={t('workspace.rollbackChange')}
                  >
                    <IconArrowBackUp size={10} />
                    <span>{isRollbackDone ? 'Reverted' : 'Rollback'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) =>
                    handleOpenStudio(
                      e,
                      step.path ?? '',
                      step.type === 'create' ? 'create' : step.type === 'edit' ? 'edit' : 'read'
                    )
                  }
                  className="px-1.5 py-0.5 rounded border border-zv-line text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong transition-colors cursor-pointer"
                  title={t('workspace.openInStudio')}
                >
                  {t('common.studio')}
                </button>
              </div>
            </div>
          )}

          {/* Diff Lines View */}
          {step.diffLines && (
            <div className="flex flex-col text-[11px] leading-[1.6] overflow-x-auto">
              {step.diffLines.map((line, idx) => (
                <div
                  key={idx}
                  className={`flex px-1.5 py-0.2 rounded-sm ${
                    line.type === 'add'
                      ? 'bg-zv-success-soft text-zv-success'
                      : line.type === 'del'
                      ? 'bg-zv-danger-soft text-zv-danger'
                      : 'text-zv-secondary'
                  }`}
                >
                  <span className="w-5 text-right pr-2 text-zv-disabled select-none text-[10px]">
                    {line.num}
                  </span>
                  <span className="w-3 text-center select-none font-bold text-[10.5px]">
                    {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                  </span>
                  <span className="whitespace-pre">{line.code}</span>
                </div>
              ))}
            </div>
          )}

          {/* Search Matches View */}
          {step.matches && (
            <div className="flex flex-col gap-1 text-[11px]">
              {step.matches.map((m, idx) => (
                <div key={idx} className="flex items-center justify-between text-zv-secondary">
                  <span className="truncate">
                    <span className="text-zv-primary">{m.file}</span>
                    <span className="text-zv-muted">:{m.line}</span> {m.snippet}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(`${m.file}:${m.line}`)}
                    className="p-0.5 text-zv-disabled hover:text-zv-primary transition-colors shrink-0 cursor-pointer"
                    title={t('workspace.copyLocation')}
                  >
                    <IconCopy size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Code Snippet View */}
          {step.codeSnippet && !step.diffLines && (
            <pre className="p-1 text-[11px] leading-relaxed text-zv-secondary overflow-x-auto">
              {step.codeSnippet}
            </pre>
          )}

          {/* Web Search Summary */}
          {step.summary && (
            <div className="flex flex-col gap-1 text-[11.5px] text-zv-primary">
              {step.sourceDomain && (
                <span className="text-[10px] text-zv-muted">{step.sourceDomain}</span>
              )}
              <p className="leading-relaxed">{step.summary}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
