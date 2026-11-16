import React, { useState, useMemo } from 'react';
import {
  IconPhoto,
  IconZoomIn,
  IconZoomOut,
  IconRotateClockwise,
  IconCode,
  IconEye,
  IconPlayerPlay,
} from '@tabler/icons-react';

export interface StudioMediaViewerProps {
  readonly fileName: string;
  readonly content?: string | undefined;
  readonly binaryData?: Uint8Array | undefined;
}

export const StudioMediaViewer: React.FC<StudioMediaViewerProps> = ({
  fileName,
  content = '',
  binaryData,
}) => {
  const [zoom, setZoom] = useState<number>(100);
  const [showSvgSource, setShowSvgSource] = useState<boolean>(false);

  const ext = useMemo(() => (fileName.split('.').pop() || '').toLowerCase(), [fileName]);

  const isSvg = ext === 'svg';
  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || isSvg;
  const isVideo = ['mp4', 'webm'].includes(ext);
  const isAudio = ['mp3', 'wav', 'ogg'].includes(ext);

  // Derive source URL for media preview
  const mediaSrc = useMemo(() => {
    if (binaryData && binaryData.length > 0) {
      const mime = isSvg
        ? 'image/svg+xml'
        : ext === 'png'
        ? 'image/png'
        : ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'mp4'
        ? 'video/mp4'
        : ext === 'mp3'
        ? 'audio/mpeg'
        : 'application/octet-stream';
      const blob = new Blob([binaryData.buffer as ArrayBuffer], { type: mime });
      return URL.createObjectURL(blob);
    }
    return '';
  }, [binaryData, ext, isSvg]);

  return (
    <div data-testid="studio-media-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code select-none">
      {/* Media Toolbar */}
      <header className="h-8 px-3 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
        <div className="flex items-center gap-2">
          <IconPhoto size={13} className="text-zv-accent" />
          <span className="font-medium text-zv-primary truncate max-w-[200px]">{fileName}</span>
          <span className="rounded px-1.5 py-0.2 bg-zv-sunken border border-zv-line uppercase font-mono text-[9px] text-zv-accent">
            {ext}
          </span>
        </div>

        {/* Zoom & View Toggles */}
        <div className="flex items-center gap-2">
          {isSvg && (
            <button
              type="button"
              onClick={() => setShowSvgSource(!showSvgSource)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-zv-sunken border border-zv-line hover:text-zv-primary transition-colors cursor-pointer text-[10.5px]"
            >
              {showSvgSource ? <IconEye size={12} /> : <IconCode size={12} />}
              <span>{showSvgSource ? 'Visual Render' : 'SVG Source'}</span>
            </button>
          )}

          {isImage && !showSvgSource && (
            <div className="flex items-center gap-1 bg-zv-sunken px-1.5 py-0.5 rounded border border-zv-line font-mono text-[10.5px]">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(25, z - 25))}
                disabled={zoom <= 25}
                className="p-0.5 rounded hover:bg-zv-hover disabled:opacity-30 cursor-pointer"
                title="Zoom Out"
              >
                <IconZoomOut size={12} />
              </button>
              <span className="w-10 text-center text-zv-primary font-medium">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(300, z + 25))}
                disabled={zoom >= 300}
                className="p-0.5 rounded hover:bg-zv-hover disabled:opacity-30 cursor-pointer"
                title="Zoom In"
              >
                <IconZoomIn size={12} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="p-0.5 rounded hover:bg-zv-hover cursor-pointer"
                title="Reset Zoom"
              >
                <IconRotateClockwise size={12} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Media Preview Canvas */}
      <div className="flex-1 overflow-auto p-8 flex items-center justify-center relative">
        {/* SVG Source Inspection View */}
        {isSvg && showSvgSource ? (
          <div className="w-full h-full flex flex-col p-4 bg-zv-code font-mono text-[11.5px] leading-5 text-zv-secondary overflow-auto select-text">
            <pre>
              <code>{content}</code>
            </pre>
          </div>
        ) : isSvg ? (
          /* SVG Visual Canvas with Transparency Grid */
          <div
            className="p-8 rounded-2xl border border-zv-line bg-[linear-gradient(45deg,#12141c_25%,transparent_25%),linear-gradient(-45deg,#12141c_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#12141c_75%),linear-gradient(-45deg,transparent_75%,#12141c_75%)] bg-[size:16px_16px] bg-[#090a0f] shadow-2xl transition-transform duration-150"
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'center center',
              maxWidth: '80%',
              maxHeight: '80%',
            }}
            dangerouslySetInnerHTML={{ __html: content }}
          />
        ) : isImage ? (
          /* Raster Image with Transparency Grid */
          <div
            className="p-4 rounded-xl border border-zv-line bg-[linear-gradient(45deg,#12141c_25%,transparent_25%),linear-gradient(-45deg,#12141c_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#12141c_75%),linear-gradient(-45deg,transparent_75%,#12141c_75%)] bg-[size:16px_16px] bg-[#090a0f] shadow-2xl transition-transform duration-150"
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'center center',
            }}
          >
            {mediaSrc ? (
              <img src={mediaSrc} alt={fileName} className="max-w-full max-h-[70vh] rounded object-contain" />
            ) : (
              <div className="p-12 text-center text-zv-muted font-mono text-[11px]">
                <IconPhoto size={36} className="mx-auto mb-2 opacity-40" />
                <span>[Embedded Image: {fileName}]</span>
              </div>
            )}
          </div>
        ) : isVideo ? (
          /* Responsive Video Player */
          <div className="max-w-2xl w-full rounded-2xl overflow-hidden border border-zv-line bg-black shadow-2xl">
            {mediaSrc ? (
              <video src={mediaSrc} controls className="w-full h-auto aspect-video" />
            ) : (
              <div className="p-16 text-center text-zv-muted font-mono text-[11.5px]">
                <IconPlayerPlay size={40} className="mx-auto mb-2 text-zv-accent" />
                <span>[Video Media Surface: {fileName}]</span>
              </div>
            )}
          </div>
        ) : isAudio ? (
          /* Audio Player Deck */
          <div className="p-8 rounded-2xl border border-zv-line bg-zv-raised shadow-2xl w-96 text-center">
            <div className="size-16 rounded-full bg-zv-accent-soft border border-zv-line-accent/30 flex items-center justify-center mx-auto mb-4 text-zv-accent">
              <IconPlayerPlay size={24} />
            </div>
            <h3 className="font-semibold text-[14px] text-zv-primary mb-1">{fileName}</h3>
            <p className="text-[11px] text-zv-muted font-mono mb-4">Audio Buffer Stream</p>
            {mediaSrc ? (
              <audio src={mediaSrc} controls className="w-full" />
            ) : (
              <div className="h-2 rounded-full bg-zv-sunken overflow-hidden">
                <div className="h-full w-2/3 bg-zv-accent" />
              </div>
            )}
          </div>
        ) : (
          <div className="text-center text-zv-muted font-mono text-[12px]">
            Unrecognized media stream format.
          </div>
        )}
      </div>
    </div>
  );
};
