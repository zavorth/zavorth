import React, { useState } from 'react';
import {
  IconWorld,
  IconCrosshair,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDeviceDesktop,
  IconRefresh,
  IconExternalLink,
  IconX,
} from '@tabler/icons-react';
import { Button } from '@/presentation/ui-kit/Button';

export interface DevPreviewPaneProps {
  readonly onClose: () => void;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({ onClose }) => {
  const [viewport, setViewport] = useState<'mobile' | 'tablet' | 'desktop'>('desktop');
  const [isPicking, setIsPicking] = useState(false);
  const [currentUrl, setCurrentUrl] = useState('http://localhost:5174');

  const getViewportWidth = () => {
    switch (viewport) {
      case 'mobile':
        return 'w-[390px]';
      case 'tablet':
        return 'w-[768px]';
      case 'desktop':
        return 'w-full';
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[#1c1c1f] border-l border-[#27272a] select-none">
      {/* Pane Toolbar */}
      <div className="h-9 px-3 border-b border-[#27272a] flex items-center justify-between text-xs bg-[#202023]">
        <div className="flex items-center gap-2">
          <IconWorld size={14} className="text-[#10b981]" />
          <span className="font-medium text-[#f4f4f5]">DevPreview</span>

          {/* Pick Button */}
          <Button
            variant={isPicking ? 'amber' : 'secondary'}
            size="sm"
            onClick={() => setIsPicking(!isPicking)}
            className="ml-2 gap-1 text-[11px]"
            title="Pick an element in your UI to inspect file:line for agent"
          >
            <IconCrosshair size={13} />
            <span>{isPicking ? 'Picking...' : 'Pick'}</span>
          </Button>
        </div>

        {/* Viewport Selectors */}
        <div className="flex items-center gap-1 border border-[#27272a] rounded p-0.5 bg-[#18181b]">
          <button
            onClick={() => setViewport('mobile')}
            className={`p-1 rounded ${viewport === 'mobile' ? 'bg-[#27272a] text-[#f4f4f5]' : 'text-[#71717a] hover:text-[#a1a1aa]'}`}
            title="Mobile Viewport (390px)"
          >
            <IconDeviceMobile size={13} />
          </button>
          <button
            onClick={() => setViewport('tablet')}
            className={`p-1 rounded ${viewport === 'tablet' ? 'bg-[#27272a] text-[#f4f4f5]' : 'text-[#71717a] hover:text-[#a1a1aa]'}`}
            title="Tablet Viewport (768px)"
          >
            <IconDeviceTablet size={13} />
          </button>
          <button
            onClick={() => setViewport('desktop')}
            className={`p-1 rounded ${viewport === 'desktop' ? 'bg-[#27272a] text-[#f4f4f5]' : 'text-[#71717a] hover:text-[#a1a1aa]'}`}
            title="Full Responsive Desktop"
          >
            <IconDeviceDesktop size={13} />
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => {}}
            className="p-1 text-[#71717a] hover:text-[#f4f4f5] rounded hover:bg-[#27272a]"
            title="Reload Dev Server"
          >
            <IconRefresh size={13} />
          </button>
          <a
            href={currentUrl}
            target="_blank"
            rel="noreferrer"
            className="p-1 text-[#71717a] hover:text-[#f4f4f5] rounded hover:bg-[#27272a]"
            title="Open in Browser"
          >
            <IconExternalLink size={13} />
          </a>
          <button
            onClick={onClose}
            className="p-1 text-[#71717a] hover:text-[#f43f5e] rounded hover:bg-[#27272a]"
            title="Close DevPreview"
          >
            <IconX size={13} />
          </button>
        </div>
      </div>

      {/* Frame Container */}
      <div className="flex-1 bg-[#141416] flex items-center justify-center p-2 overflow-auto">
        <div
          className={`h-full ${getViewportWidth()} bg-white rounded border border-[#27272a] shadow-lg transition-all duration-200 overflow-hidden relative`}
        >
          {isPicking && (
            <div className="absolute inset-0 bg-[#d97706]/10 border-2 border-dashed border-[#d97706] pointer-events-none z-10 flex items-start justify-center p-3">
              <span className="px-2 py-1 rounded bg-[#d97706] text-white font-medium text-xs shadow">
                Hover & click any element to send file:line to Zavorth Agent
              </span>
            </div>
          )}
          <iframe
            src={currentUrl}
            title="DevPreview"
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin allow-forms"
          />
        </div>
      </div>
    </div>
  );
};
