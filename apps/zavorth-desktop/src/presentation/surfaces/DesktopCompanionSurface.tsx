import React from 'react';
import { useStore } from '@nanostores/react';
import {
  CompanionSurface,
  useTranslator,
  type CompanionAttachmentItem,
  type MessageKey,
} from '@zavorth/ui';
import {
  companionAttachmentsStore,
  companionCaptureErrorStore,
  companionMessageStore,
  companionMoodStore,
  companionPhaseStore,
  companionResponseStore,
  companionStreamingStore,
  companionSurfaceStateStore,
  companionTranscriptStore,
  companionVoiceMutedStore,
  dispatchSurfaceAction,
  hideFloatingSurface,
} from '../../core/surfaces/FloatingSurfaceBus';
import {
  runCompanionScreenCapture,
  runCompanionSubmit,
} from '../../core/surfaces/SurfaceActionExecutor';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export interface DesktopCompanionSurfaceProps {
  readonly standalone?: boolean;
}

function resolveAttachmentItems(
  items: readonly CompanionAttachmentItem[],
  screenCaptureLabel: string,
): readonly CompanionAttachmentItem[] {
  return items.map((item) =>
    item.name === 'Screen capture' ? { ...item, name: screenCaptureLabel } : item,
  );
}

export const DesktopCompanionSurface: React.FC<DesktopCompanionSurfaceProps> = ({
  standalone = false,
}) => {
  const state = useStore(companionSurfaceStateStore);
  const phase = useStore(companionPhaseStore);
  const mood = useStore(companionMoodStore);
  const message = useStore(companionMessageStore);
  const responseText = useStore(companionResponseStore);
  const transcriptText = useStore(companionTranscriptStore);
  const isStreaming = useStore(companionStreamingStore);
  const isVoiceMuted = useStore(companionVoiceMutedStore);
  const attachments = useStore(companionAttachmentsStore);
  const captureError = useStore(companionCaptureErrorStore);
  const reducedMotion = useStore(reducedMotionStore);
  const t = useTranslator();

  if (state === 'hidden') {
    return null;
  }

  const resolvedMessage =
    !message || message === 'Ready to assist with your projects.'
      ? t('companion.defaultMessage')
      : message;

  const localizedAttachments = resolveAttachmentItems(attachments, t('companion.screenCaptureName'));
  const resolvedError = captureError ? t(captureError as MessageKey) : null;

  const handleAttachFiles = (files: FileList) => {
    const incoming: CompanionAttachmentItem[] = Array.from(files).map((file, idx) => ({
      id: `file-${Date.now()}-${idx}`,
      name: file.name,
      byteSize: file.size,
      thumbnailDataUrl:
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : undefined,
    }));
    companionAttachmentsStore.set([...companionAttachmentsStore.get(), ...incoming]);
  };

  const handleCaptureScreen = () => {
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-capture-screen');
    } else {
      void runCompanionScreenCapture();
    }
  };

  const handleSubmit = ({
    text,
    attachments: attached,
  }: {
    readonly text: string;
    readonly attachments: readonly CompanionAttachmentItem[];
  }) => {
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-submit', { text, attachments: attached });
    } else {
      void runCompanionSubmit(text, attached);
    }
  };

  const handleToggleVoice = () => {
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-toggle-voice');
    } else {
      companionPhaseStore.set(phase === 'listening' ? 'composer' : 'listening');
    }
  };

  const handleToggleMute = (muted: boolean) => {
    companionVoiceMutedStore.set(muted);
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-toggle-mute', { muted });
    }
  };

  const handleCancelThinking = () => {
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-cancel');
    } else {
      companionStreamingStore.set(false);
      companionPhaseStore.set('composer');
    }
  };

  const handleReplyPhase = () => {
    companionPhaseStore.set('composer');
    if (standalone) {
      void dispatchSurfaceAction('companion', 'companion-reply');
    }
  };

  const wrapperClass = standalone
    ? 'min-h-screen w-full flex items-center justify-center p-2 pointer-events-auto'
    : 'fixed bottom-12 right-8 z-50 pointer-events-auto';

  return (
    <div className={wrapperClass}>
      <CompanionSurface
        state={state}
        phase={phase}
        mood={mood}
        message={resolvedMessage}
        responseText={responseText}
        transcriptText={transcriptText}
        isStreaming={isStreaming}
        isVoiceMuted={isVoiceMuted}
        attachments={localizedAttachments}
        errorText={resolvedError}
        reducedMotion={reducedMotion}
        onCaptureScreen={handleCaptureScreen}
        onAttachFiles={handleAttachFiles}
        onRemoveAttachment={(id) =>
          companionAttachmentsStore.set(attachments.filter((item) => item.id !== id))
        }
        onSubmit={handleSubmit}
        onToggleVoice={handleToggleVoice}
        onToggleMute={handleToggleMute}
        onCancelThinking={handleCancelThinking}
        onReplyPhase={handleReplyPhase}
        onDismiss={() => hideFloatingSurface('companion', 'user-dismiss')}
      />
    </div>
  );
};
