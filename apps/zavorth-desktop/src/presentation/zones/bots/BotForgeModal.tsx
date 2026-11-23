import React, { useEffect, useState } from 'react';
import { IconX, IconCheck } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import { AvatarForge, useToast, useTranslator } from '@zavorth/ui';
import type { AvatarShapeId } from '@zavorth/ui';
export interface BotForgeModalProps {
  readonly initialBot?: BotSummary | undefined;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (bot: BotSummary) => void;
}

/**
 * Agent forge modal — a thin shell around the shared identity forge.
 *
 * The forge owns the identity; this modal owns the dialog, the save action
 * and the translation of the identity into a persisted agent. Editing an
 * existing agent only rewrites the fields the forge owns, so the role, the
 * tools and the mandate of the agent survive the round trip.
 */
export const BotForgeModal: React.FC<BotForgeModalProps> = ({
  initialBot,
  isOpen,
  onClose,
  onSave,
}) => {
  const t = useTranslator();
  const toast = useToast();

  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | undefined>(undefined);
  const [shape, setShape] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (initialBot) {
      setId(initialBot.id);
      setName(initialBot.name);
      setColor(initialBot.color);
      setShape(initialBot.shape);
    } else {
      setId('');
      setName('');
      setColor(undefined);
      setShape(undefined);
    }
  }, [initialBot, isOpen]);

  // Escape closes the dialog: one gesture, one action.
  useEffect(() => {
    if (!isOpen) return undefined;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleNameChange = (value: string): void => {
    setName(value);
    if (!initialBot) {
      setId(
        value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      );
    }
  };

  const handleSave = (): void => {
    const resolvedId = id.trim() || `bot-${Date.now().toString(36)}`;
    const resolvedName = name.trim() || t('bots.studio.defaultRole');
    const defaultRole = t('bots.studio.defaultRole');

    const savedBot: BotSummary = {
      ...(initialBot ?? {
        role: defaultRole,
        mandate: defaultRole,
        composition: 'specialist',
        isolationMode: 'direct',
        avatar: 'sparkles',
        presence: 'idle',
      }),
      id: resolvedId,
      name: resolvedName,
      color,
      shape,
    };

    onSave(savedBot);
    toast.success(t('toast.success.botSaved'), { description: resolvedName });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bot-forge-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zv-scrim backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="bg-zv-overlay border border-zv-line rounded-2xl shadow-zv-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zv-line flex items-center justify-between shrink-0">
          <h2 id="bot-forge-modal-title" className="text-sm font-semibold text-zv-primary">
            {initialBot ? t('bots.card.editPersona') : t('bots.studio.forgeBot')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={t('action.close')}
            aria-label={t('action.close')}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-5 overflow-y-auto flex-1">
          <AvatarForge
            name={name}
            color={color}
            shape={shape}
            onNameChange={handleNameChange}
            onColorChange={setColor}
            onShapeChange={(next: AvatarShapeId | undefined) => setShape(next)}
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zv-line flex items-center justify-end gap-2 shrink-0 bg-zv-canvas">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover text-sm transition-colors cursor-pointer"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-9 px-4 rounded-lg bg-zv-primary text-zv-canvas text-sm font-medium hover:opacity-90 transition-opacity flex items-center gap-1.5 cursor-pointer"
          >
            <IconCheck size={14} />
            <span>{initialBot ? t('action.save') : t('bots.studio.forgeBot')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
