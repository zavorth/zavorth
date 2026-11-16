import React, { useState } from 'react';
import {
  IconPin,
  IconCheck,
  IconTrash,
  IconX,
  IconPlus,
} from '@tabler/icons-react';
import type { CanvasDesignPin } from '../../../../core/studio/StudioContracts';

export interface StudioDesignPinsOverlayProps {
  readonly pins: readonly CanvasDesignPin[];
  readonly selectedPinId: string | null;
  readonly isPinModeActive: boolean;
  readonly onSelectPin: (id: string | null) => void;
  readonly onAddPin: (xPercent: number, yPercent: number, comment: string) => void;
  readonly onResolvePin: (id: string) => void;
  readonly onDeletePin: (id: string) => void;
}

export const StudioDesignPinsOverlay: React.FC<StudioDesignPinsOverlayProps> = ({
  pins,
  selectedPinId,
  isPinModeActive,
  onSelectPin,
  onAddPin,
  onResolvePin,
  onDeletePin,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'resolved'>('all');
  const [pendingCoords, setPendingCoords] = useState<{ xPercent: number; yPercent: number } | null>(null);
  const [newComment, setNewComment] = useState<string>('');

  const filteredPins = pins.filter((p) => {
    if (filterStatus === 'all') return true;
    return p.status === filterStatus;
  });

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPinModeActive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPercent = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPercent = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingCoords({ xPercent, yPercent });
  };

  const handleCommitPin = () => {
    if (pendingCoords && newComment.trim()) {
      onAddPin(pendingCoords.xPercent, pendingCoords.yPercent, newComment.trim());
      setPendingCoords(null);
      setNewComment('');
    }
  };

  return (
    <>
      {/* Click-to-Pin Canvas Overlay */}
      <div
        data-testid="studio-pins-overlay"
        onClick={handleCanvasClick}
        className={`absolute inset-0 z-30 ${
          isPinModeActive ? 'cursor-crosshair pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {pins.map((pin) => {
          const isSelected = pin.id === selectedPinId;
          const isResolved = pin.status === 'resolved';

          return (
            <div
              key={pin.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPin(pin.id);
              }}
              style={{ left: `${pin.xPercent}%`, top: `${pin.yPercent}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto transition-transform cursor-pointer ${
                isSelected ? 'scale-125 z-40' : 'hover:scale-110 z-30'
              }`}
            >
              <div
                className={`size-6 rounded-full flex items-center justify-center font-mono font-bold text-[10px] shadow-zv-md border-2 ${
                  isResolved
                    ? 'bg-zv-success-solid text-white border-white/60'
                    : 'bg-zv-accent-solid text-white border-white/80'
                }`}
              >
                {pin.number}
              </div>
            </div>
          );
        })}

        {/* Micro-input popover at pending pin coords */}
        {pendingCoords && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: `${pendingCoords.xPercent}%`, top: `${pendingCoords.yPercent}%` }}
            className="absolute z-50 -translate-x-1/2 mt-3 w-64 p-3 rounded-xl bg-zv-raised border border-zv-line shadow-zv-lg backdrop-blur-xl pointer-events-auto"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[11px] text-zv-primary flex items-center gap-1.5">
                <IconPin size={12} className="text-zv-accent" />
                <span>New Design Pin</span>
              </span>
              <button
                type="button"
                onClick={() => setPendingCoords(null)}
                className="p-0.5 rounded hover:bg-zv-hover text-zv-muted"
              >
                <IconX size={12} />
              </button>
            </div>

            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Leave feedback on this element..."
              className="w-full h-16 p-2 rounded-lg bg-zv-sunken border border-zv-line text-[11px] text-zv-primary outline-none resize-none mb-2"
              autoFocus
            />

            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setPendingCoords(null)}
                className="px-2.5 py-1 rounded text-[10.5px] text-zv-muted hover:bg-zv-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitPin}
                disabled={!newComment.trim()}
                className="px-2.5 py-1 rounded text-[10.5px] font-medium bg-zv-accent-solid text-white hover:bg-zv-accent-hover disabled:opacity-40 cursor-pointer shadow-xs"
              >
                Place Pin
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pins Sidebar Drawer */}
      <div className="w-80 border-l border-zv-line bg-zv-canvas flex flex-col shrink-0 select-text text-[11.5px]">
        {/* Drawer Header */}
        <div className="h-10 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between shrink-0 select-none">
          <div className="flex items-center gap-2">
            <IconPin size={13} className="text-zv-accent" />
            <span className="font-semibold text-zv-primary">Spatial Pins ({pins.length})</span>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line text-[10px]">
            {(['all', 'open', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-1.5 py-0.5 rounded capitalize transition-colors cursor-pointer ${
                  filterStatus === st ? 'bg-zv-raised text-zv-primary font-medium' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Pins List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 scrollbar-thin">
          {filteredPins.length === 0 ? (
            <div className="p-6 text-center text-zv-muted font-sans text-[11px]">
              No pins matching selected filter.
            </div>
          ) : (
            filteredPins.map((pin) => {
              const isSelected = pin.id === selectedPinId;
              const isResolved = pin.status === 'resolved';

              return (
                <div
                  key={pin.id}
                  onClick={() => onSelectPin(pin.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised border-zv-line-accent shadow-zv-sm'
                      : 'bg-zv-raised/70 border-zv-line hover:border-zv-line-accent/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`size-4 rounded-full flex items-center justify-center font-mono text-[9px] font-bold text-white ${
                          isResolved ? 'bg-zv-success-solid' : 'bg-zv-accent-solid'
                        }`}
                      >
                        {pin.number}
                      </span>
                      <span className="font-semibold text-zv-primary text-[11.5px]">
                        {pin.author || 'Operator'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onResolvePin(pin.id);
                        }}
                        className={`p-1 rounded transition-colors ${
                          isResolved
                            ? 'text-zv-success hover:bg-zv-success-soft'
                            : 'text-zv-muted hover:text-zv-success hover:bg-zv-hover'
                        }`}
                        title={isResolved ? 'Reopen pin' : 'Mark resolved'}
                      >
                        <IconCheck size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePin(pin.id);
                        }}
                        className="p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors"
                        title="Delete pin"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  </div>

                  <p className="text-zv-secondary leading-relaxed mb-1.5">{pin.comment}</p>

                  <div className="flex items-center justify-between text-[10px] text-zv-muted font-mono">
                    <span>
                      ({pin.xPercent}%, {pin.yPercent}%)
                    </span>
                    {pin.selector && <span className="truncate max-w-[120px]">{pin.selector}</span>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
};
