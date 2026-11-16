import React from 'react';
import {
  IconDeviceMobile,
  IconDeviceTablet,
  IconDeviceDesktop,
  IconLayoutGrid,
  IconLayoutColumns,
  IconLayoutDistributeVertical,
} from '@tabler/icons-react';
import type {
  StudioArtboardLayout,
  StudioViewportDevice,
} from '../../../../core/studio/StudioContracts';

export interface StudioVariantsTabProps {
  readonly iframeSrcDoc: string;
  readonly activeLayout: StudioArtboardLayout;
  readonly activeViewport: StudioViewportDevice;
  readonly scale: number;
  readonly onSelectLayout: (layout: StudioArtboardLayout) => void;
  readonly onSelectViewport: (device: StudioViewportDevice) => void;
}

export const StudioVariantsTab: React.FC<StudioVariantsTabProps> = ({
  iframeSrcDoc,
  activeLayout,
  activeViewport,
  scale,
  onSelectLayout,
  onSelectViewport,
}) => {
  return (
    <div data-testid="studio-variants-tab" className="flex-1 flex flex-col overflow-hidden bg-zv-code select-none">
      {/* Workbench Toolbar */}
      <header className="h-9 px-4 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
        {/* Left: Device Selection */}
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-zv-primary mr-1">Device Formats:</span>
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line">
            <button
              type="button"
              onClick={() => onSelectViewport('iphone-17-pro')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                activeViewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconDeviceMobile size={12} />
              <span>iPhone 17 Pro</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectViewport('galaxy-s26-ultra')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                activeViewport === 'galaxy-s26-ultra' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconDeviceMobile size={12} />
              <span>Galaxy S26 Ultra</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectViewport('ipad-air')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                activeViewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconDeviceTablet size={12} />
              <span>iPad Air</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectViewport('desktop')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                activeViewport === 'desktop' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconDeviceDesktop size={12} />
              <span>Desktop</span>
            </button>
          </div>
        </div>

        {/* Right: Layout Modes (1-Up, 3-Up, Grid) */}
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-zv-primary mr-1">Artboards:</span>
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line">
            <button
              type="button"
              onClick={() => onSelectLayout('1-up')}
              className={`p-1 rounded transition-colors cursor-pointer ${
                activeLayout === '1-up' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="1-Up Single Focus Artboard"
            >
              <IconLayoutDistributeVertical size={13} />
            </button>
            <button
              type="button"
              onClick={() => onSelectLayout('3-up')}
              className={`p-1 rounded transition-colors cursor-pointer ${
                activeLayout === '3-up' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="3-Up Comparative Triplets"
            >
              <IconLayoutColumns size={13} />
            </button>
            <button
              type="button"
              onClick={() => onSelectLayout('grid')}
              className={`p-1 rounded transition-colors cursor-pointer ${
                activeLayout === 'grid' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="Grid Responsive Matrix"
            >
              <IconLayoutGrid size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Artboards Stage */}
      <div className="flex-1 overflow-auto p-8 flex items-center justify-center gap-8">
        {/* Render 1-Up Single Focus */}
        {activeLayout === '1-up' && (
          <div
            className={`transition-all duration-200 overflow-hidden relative flex flex-col ${
              activeViewport === 'iphone-17-pro'
                ? 'w-[340px] h-[640px] rounded-[42px] bg-black border-[4px] border-zinc-800 p-3 shadow-2xl'
                : activeViewport === 'galaxy-s26-ultra'
                ? 'w-[350px] h-[650px] rounded-[36px] bg-black border-[4px] border-zinc-700 p-2 shadow-2xl'
                : activeViewport === 'ipad-air'
                ? 'w-[520px] h-[640px] rounded-[26px] bg-black border-[4px] border-zinc-800 p-2.5 shadow-2xl'
                : 'w-[800px] h-[520px] rounded-xl bg-black border border-white/10 shadow-2xl'
            }`}
            style={{ transform: `scale(${scale / 100})`, transformOrigin: 'center center' }}
          >
            {/* iPhone Dynamic Island */}
            {activeViewport === 'iphone-17-pro' && (
              <div className="relative mb-2 flex h-5 items-center justify-center shrink-0">
                <div className="h-4 w-24 rounded-full bg-zinc-900 border border-zinc-700/60 flex items-center justify-end px-2">
                  <div className="size-2 rounded-full bg-zv-violet-soft border border-zv-line-violet/40" />
                </div>
              </div>
            )}

            {/* Galaxy Punch-hole */}
            {activeViewport === 'galaxy-s26-ultra' && (
              <div className="relative mb-2 flex h-4 items-center justify-center shrink-0">
                <div className="size-2.5 rounded-full bg-zinc-900 border border-zinc-700/60" />
              </div>
            )}

            {/* Desktop Browser Chrome */}
            {activeViewport === 'desktop' && (
              <div className="h-7 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[10.5px] text-zinc-400 font-mono shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-zv-danger/80" />
                  <span className="size-2 rounded-full bg-zv-warning/80" />
                  <span className="size-2 rounded-full bg-zv-success/80" />
                </div>
                <div className="px-3 py-0.5 rounded bg-zinc-800/80 text-[9.5px] text-zinc-300 border border-zinc-700/50">
                  https://app.local/preview
                </div>
                <span className="text-[10px] text-zv-success">â—  Active</span>
              </div>
            )}

            <iframe
              title="Studio Variant Viewport"
              srcDoc={iframeSrcDoc}
              sandbox="allow-scripts allow-same-origin"
              className="flex-1 w-full bg-zv-canvas border-none rounded-lg"
            />
          </div>
        )}

        {/* Render 3-Up Comparative Triplets */}
        {activeLayout === '3-up' && (
          <div className="flex items-center gap-6 overflow-x-auto p-4">
            {/* 1. iPhone 17 Pro */}
            <div className="flex flex-col items-center gap-2">
              <span className="font-mono text-[10.5px] text-zv-muted">Mobile (iPhone 17 Pro)</span>
              <div className="w-[280px] h-[520px] rounded-[36px] bg-black border-[3px] border-zinc-800 p-2.5 shadow-2xl flex flex-col">
                <iframe
                  title="Variant Mobile"
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className="flex-1 w-full bg-zv-canvas border-none rounded-[24px]"
                />
              </div>
            </div>

            {/* 2. iPad Air */}
            <div className="flex flex-col items-center gap-2">
              <span className="font-mono text-[10.5px] text-zv-muted">Tablet (iPad Air)</span>
              <div className="w-[420px] h-[520px] rounded-[24px] bg-black border-[3px] border-zinc-800 p-2 shadow-2xl flex flex-col">
                <iframe
                  title="Variant Tablet"
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className="flex-1 w-full bg-zv-canvas border-none rounded-[16px]"
                />
              </div>
            </div>

            {/* 3. Desktop Compact */}
            <div className="flex flex-col items-center gap-2">
              <span className="font-mono text-[10.5px] text-zv-muted">Desktop Viewport</span>
              <div className="w-[520px] h-[520px] rounded-xl bg-black border border-white/10 shadow-2xl flex flex-col">
                <iframe
                  title="Variant Desktop"
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className="flex-1 w-full bg-zv-canvas border-none rounded-b-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* Render Grid Responsive Matrix */}
        {activeLayout === 'grid' && (
          <div className="grid grid-cols-2 gap-6 p-4">
            <div className="w-[380px] h-[340px] rounded-xl bg-black border border-white/10 p-2 shadow-2xl flex flex-col">
              <span className="font-mono text-[10px] text-zv-muted mb-1 px-1">Variant A (Light)</span>
              <iframe
                title="Grid A"
                srcDoc={iframeSrcDoc}
                sandbox="allow-scripts allow-same-origin"
                className="flex-1 w-full bg-zv-canvas border-none rounded"
              />
            </div>
            <div className="w-[380px] h-[340px] rounded-xl bg-black border border-white/10 p-2 shadow-2xl flex flex-col">
              <span className="font-mono text-[10px] text-zv-muted mb-1 px-1">Variant B (Dark)</span>
              <iframe
                title="Grid B"
                srcDoc={iframeSrcDoc}
                sandbox="allow-scripts allow-same-origin"
                className="flex-1 w-full bg-zv-canvas border-none rounded"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
