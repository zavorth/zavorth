import { useTranslator } from '@zavorth/ui';
import React from 'react';
import {
  IconDeviceDesktop,
  IconDeviceTablet,
  IconDeviceMobile,
  IconLayoutColumns,
  IconLayoutGrid,
  IconZoomIn,
  IconZoomOut,
  IconRotate,
} from '@tabler/icons-react';
import type {
  StudioViewportDevice,
  StudioArtboardLayout,
} from '../../../../core/studio/StudioContracts';

export interface StudioVariantsTabProps {
  readonly viewport: StudioViewportDevice;
  readonly layout: StudioArtboardLayout;
  readonly onSelectViewport: (device: StudioViewportDevice) => void;
  readonly onSelectLayout: (layout: StudioArtboardLayout) => void;
  readonly content: string;
  readonly scale: number;
  readonly onScaleChange: (scale: number) => void;
}

interface DeviceConfig {
  readonly id: StudioViewportDevice;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly frameStyle: 'desktop' | 'tablet' | 'iphone' | 'android';
}

const DEVICE_CONFIGS: readonly DeviceConfig[] = [
  {
    id: 'desktop',
    name: 'Desktop Display (16:10)',
    width: 1440,
    height: 900,
    frameStyle: 'desktop',
  },
  {
    id: 'ipad-air',
    name: 'iPad Air 11"',
    width: 820,
    height: 1180,
    frameStyle: 'tablet',
  },
  {
    id: 'iphone-17-pro',
    name: 'iPhone 17 Pro',
    width: 393,
    height: 852,
    frameStyle: 'iphone',
  },
  {
    id: 'galaxy-s26-ultra',
    name: 'Galaxy S26 Ultra',
    width: 412,
    height: 915,
    frameStyle: 'android',
  },
];

export const StudioVariantsTab: React.FC<StudioVariantsTabProps> = ({
  viewport,
  layout,
  onSelectViewport,
  onSelectLayout,
  content,
  scale,
  onScaleChange,
}) => {
  const t = useTranslator();
  const activeDevice = DEVICE_CONFIGS.find((d) => d.id === viewport) || DEVICE_CONFIGS[0];

  const devicesToRender =
    layout === '1-up'
      ? [activeDevice]
      : layout === '3-up'
      ? DEVICE_CONFIGS.slice(0, 3)
      : DEVICE_CONFIGS;

  const renderArtboard = (device: DeviceConfig) => {
    const zoomFactor = scale / 100;
    const previewScale = Math.min(zoomFactor, layout === 'grid' ? 0.45 : layout === '3-up' ? 0.6 : 0.85);

    return (
      <div
        key={device.id}
        data-testid={`variant-artboard-${device.id}`}
        className="flex flex-col items-center shrink-0 transition-all duration-300"
      >
        <div className="flex items-center justify-between w-full mb-2.5 px-3 py-1.5 rounded-lg bg-zv-raised border border-zv-line text-[11px]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zv-primary">{device.name}</span>
            <span className="font-mono text-zv-muted text-[10px]">
              {`${device.width} x ${device.height}px`}
            </span>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-muted border border-zv-line uppercase">
            {device.frameStyle}
          </span>
        </div>

        <div
          className="relative bg-zv-sunken rounded-2xl border border-zv-line shadow-zv-lg overflow-hidden flex items-center justify-center p-4 transition-all"
          style={{
            width: `${Math.round(device.width * previewScale) + 32}px`,
            height: `${Math.round(device.height * previewScale) + 40}px`,
          }}
        >
          {device.frameStyle === 'iphone' && (
            <div className="absolute top-6 z-20 w-24 h-6 rounded-full bg-black border border-white/20 flex items-center justify-center shadow-md">
              <div className="size-2 rounded-full bg-zv-sunken border border-zv-line mr-2" />
              <div className="size-2 rounded-full bg-zv-code" />
            </div>
          )}

          {device.frameStyle === 'android' && (
            <div className="absolute top-5 z-20 size-3 rounded-full bg-black border border-zv-line shadow-xs" />
          )}

          {device.frameStyle === 'desktop' && (
            <div className="absolute top-2 left-4 z-20 flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-zv-danger-solid" />
              <span className="size-2 rounded-full bg-zv-warning-solid" />
              <span className="size-2 rounded-full bg-zv-success-solid" />
            </div>
          )}

          <div
            className="origin-top transition-transform duration-200 bg-black rounded-lg overflow-hidden border border-zv-line"
            style={{
              width: `${device.width}px`,
              height: `${device.height}px`,
              transform: `scale(${previewScale})`,
            }}
          >
            <iframe
              title={`preview-${device.id}`}
              srcDoc={content}
              sandbox="allow-scripts"
              className="w-full h-full border-0 bg-white"
            />
          </div>

          {(device.frameStyle === 'iphone' || device.frameStyle === 'android' || device.frameStyle === 'tablet') && (
            <div className="absolute bottom-2 z-20 w-28 h-1 rounded-full bg-white/40" />
          )}
        </div>
      </div>
    );
  };

  return (
    <div data-testid="studio-variants-tab" className="flex-1 flex flex-col bg-zv-canvas overflow-hidden">
      <div className="h-12 border-b border-zv-line bg-zv-raised px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">Viewport Target:</span>
          <div className="flex items-center bg-zv-sunken p-0.5 rounded-lg border border-zv-line">
            {DEVICE_CONFIGS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onSelectViewport(d.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                  viewport === d.id
                    ? 'bg-zv-accent text-white shadow-xs font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {d.id === 'desktop' && <IconDeviceDesktop size={13} />}
                {d.id === 'ipad-air' && <IconDeviceTablet size={13} />}
                {(d.id === 'iphone-17-pro' || d.id === 'galaxy-s26-ultra') && <IconDeviceMobile size={13} />}
                <span>{d.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">Layout:</span>
            <div className="flex items-center bg-zv-sunken p-0.5 rounded-lg border border-zv-line">
              <button
                type="button"
                onClick={() => onSelectLayout('1-up')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer ${
                  layout === '1-up'
                    ? 'bg-zv-accent text-white font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Single Viewport (1-Up)"
              >
                <span>1-Up</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectLayout('3-up')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer ${
                  layout === '3-up'
                    ? 'bg-zv-accent text-white font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Triple Viewport Side-by-Side (3-Up)"
              >
                <IconLayoutColumns size={13} />
                <span>3-Up</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectLayout('grid')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer ${
                  layout === 'grid'
                    ? 'bg-zv-accent text-white font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Responsive Grid Matrix (Grid)"
              >
                <IconLayoutGrid size={13} />
                <span>{t('studio.variants.gridLabel')}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-zv-sunken p-0.5 rounded-lg border border-zv-line">
            <button
              type="button"
              onClick={() => onScaleChange(Math.max(50, scale - 15))}
              className="p-1 text-zv-muted hover:text-zv-primary rounded cursor-pointer"
              title={t('commandPalette.action.zoomOut')}
            >
              <IconZoomOut size={13} />
            </button>
            <span className="text-[10.5px] font-mono px-1.5 text-zv-primary min-w-[36px] text-center">
              {scale}%
            </span>
            <button
              type="button"
              onClick={() => onScaleChange(Math.min(150, scale + 15))}
              className="p-1 text-zv-muted hover:text-zv-primary rounded cursor-pointer"
              title={t('commandPalette.action.zoomIn')}
            >
              <IconZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => onScaleChange(100)}
              className="p-1 text-zv-muted hover:text-zv-primary rounded cursor-pointer"
              title="Reset Zoom to 100%"
            >
              <IconRotate size={13} />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-8 flex items-center justify-center">
        <div
          className={`flex gap-8 justify-center items-start ${
            layout === 'grid' ? 'grid grid-cols-2 max-w-6xl' : 'flex-wrap'
          }`}
        >
          {devicesToRender.map(renderArtboard)}
        </div>
      </div>
    </div>
  );
};
