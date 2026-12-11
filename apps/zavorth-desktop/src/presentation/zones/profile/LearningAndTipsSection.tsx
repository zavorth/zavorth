import React, { useState } from 'react';
import { IconCheck, IconSparkles } from '@tabler/icons-react';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

interface LearningTipItem {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly category: 'workflow' | 'ecosystem' | 'safety';
}

const LEARNING_TIPS: readonly LearningTipItem[] = [
  {
    id: 'universal-coupling',
    title: 'Couple any external CLI or HTTPS agent',
    summary: 'Open Personalize -> External Agents to negotiate ACP, MCP, HTTPS, or CLI transports with explicit consent.',
    category: 'ecosystem',
  },
  {
    id: 'live-talk-handsfree',
    title: 'Switch seamlessly between text and Live Talk',
    summary: 'Use the voice button in the composer when empty to start a real-time spoken session powered by your active providers.',
    category: 'workflow',
  },
  {
    id: 'command-center-lease',
    title: 'Supervise live bot browser sessions',
    summary: 'Use Bots -> Command Center to monitor active runs and take over or hand back control with server-side lease guards.',
    category: 'safety',
  },
  {
    id: 'forge-native-plugins',
    title: 'Extend Zavorth with governed plugins & skills',
    summary: 'Import SKILL.md, MCP JSON, or create native zavorth.plugin.json bundles inside Personalize -> MCP & Importer.',
    category: 'ecosystem',
  },
];

const STORAGE_KEY = 'zavorth.profile.completedTips.v1';

function loadCompletedTips(): ReadonlySet<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export const LearningAndTipsSection: React.FC = () => {
  const [completed, setCompleted] = useState<ReadonlySet<string>>(() => loadCompletedTips());

  const toggleTip = (id: string): void => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(next)));
        } catch (error) { rendererLogger.debug('storage quota ignored', error); }
      }
      return next;
    });
  };

  return (
    <section
      className="space-y-3 border-t border-zv-line/65 pt-6"
      data-testid="profile-learning-tips-section"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconSparkles size={15} stroke={1.8} className="text-zv-secondary" />
          <h2 className="m-0 text-[13px] font-semibold text-zv-primary">
            Learning & Contextual Tips
          </h2>
        </div>
        <span className="text-[11.5px] text-zv-muted">
          {completed.size} / {LEARNING_TIPS.length} completed
        </span>
      </div>

      <div className="divide-y divide-zv-line/40">
        {LEARNING_TIPS.map((tip) => {
          const isDone = completed.has(tip.id);
          return (
            <button
              key={tip.id}
              type="button"
              data-testid={`learning-tip-${tip.id}`}
              onClick={() => toggleTip(tip.id)}
              className="flex w-full items-start gap-3 py-3 text-left hover:bg-zv-hover/35 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
            >
              <span
                className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  isDone
                    ? 'border-zv-accent bg-zv-accent text-zv-accent-contrast'
                    : 'border-zv-line-strong text-transparent'
                }`}
              >
                <IconCheck size={11} stroke={2.4} />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-[12.5px] font-medium ${
                    isDone ? 'text-zv-muted line-through' : 'text-zv-primary'
                  }`}
                >
                  {tip.title}
                </span>
                <span className="block text-[11.5px] text-zv-muted mt-0.5 leading-snug">
                  {tip.summary}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
