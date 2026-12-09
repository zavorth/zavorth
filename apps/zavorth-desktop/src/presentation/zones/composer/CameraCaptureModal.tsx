import React, { useEffect, useRef, useState } from 'react';
import { IconCamera, IconPhotoUp, IconRefresh, IconX } from '@tabler/icons-react';

export interface CameraCaptureModalProps {
  readonly isOpen: boolean;
  readonly onCapture: (file: File) => void;
  readonly onFallbackUpload: () => void;
  readonly onClose: () => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onCapture,
  onFallbackUpload,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stage, setStage] = useState<'requesting' | 'live' | 'error'>('requesting');
  const [errorMessage, setErrorMessage] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    setStage('requesting');
    setErrorMessage('');

    const startCamera = async (): Promise<void> => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setStage('error');
        setErrorMessage('Camera API unavailable in this environment. Upload an image instead.');
        return;
      }
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = mediaStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          await videoRef.current.play().catch(() => undefined);
        }
        setStage('live');
      } catch (err) {
        if (cancelled) return;
        setStage('error');
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Camera access was declined or no webcam was detected.',
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [isOpen, retryNonce]);

  if (!isOpen) return null;

  const handleCapturePhoto = (): void => {
    const video = videoRef.current;
    if (!video || stage !== 'live') return;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `camera-capture-${Date.now()}.png`, { type: 'image/png' });
      onCapture(file);
      onClose();
    }, 'image/png');
  };

  return (
    <div
      data-testid="camera-capture-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Camera snapshot capture"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zv-scrim backdrop-blur-sm p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-canvas text-zv-primary shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-zv-line">
          <div className="flex items-center gap-2 text-xs font-semibold text-zv-primary">
            <IconCamera size={15} className="text-zv-accent" />
            <span>Camera snapshot</span>
          </div>
          <button
            type="button"
            data-testid="camera-capture-close"
            onClick={onClose}
            className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
          >
            <IconX size={14} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {stage === 'error' ? (
            <div className="rounded-xl border border-zv-line bg-zv-surface p-5 text-center space-y-3">
              <p className="m-0 text-xs text-zv-muted leading-relaxed">{errorMessage}</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconRefresh size={13} />
                  <span>Retry webcam</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFallbackUpload();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zv-primary px-3 py-1.5 text-xs font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
                >
                  <IconPhotoUp size={13} />
                  <span>Choose file</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative aspect-video rounded-xl overflow-hidden border border-zv-line bg-zv-sunken">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {stage === 'requesting' && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-zv-muted bg-zv-canvas/70">
                  Starting camera preview...
                </div>
              )}
            </div>
          )}

          {stage === 'live' && (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="camera-capture-snap"
                onClick={handleCapturePhoto}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90 cursor-pointer"
              >
                <IconCamera size={14} />
                <span>Attach snapshot</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
