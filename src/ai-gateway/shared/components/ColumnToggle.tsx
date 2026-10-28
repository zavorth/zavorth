"use client";

/**
 * ColumnToggle — Shared UI primitive (T-29)
 *
 * Dropdown menu for toggling table column visibility.
 * Used by RequestLogger, ProxyLogger, etc.
 *
 * Usage:
 *   <ColumnToggle
 *     columns={[{ key: 'model', label: 'Model' }, ...]}
 *     visible={{ model: true, provider: false, ? }}
 *     onToggle={(key) => setVisible({...visible, [key]: !visible[key]})}
 *   />
 */

import { useState, useRef, useEffect } from "react";
import { IconSettings } from "@tabler/icons-react";

export default function ColumnToggle({ columns = [], visible = {}, onToggle }: { columns: { key: string; label: string }[]; visible: Record<string, boolean>; onToggle: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        title="Toggle columns"
        className="px-3 py-2 rounded-md border border-white/10 bg-white/5 text-text-secondary text-xs flex items-center gap-2 cursor-pointer"
      >
        <IconSettings className="w-4 h-4" />
        Columns
      </button>

      {open && (
        <div className="absolute top-full right-0 mt-1 bg-bg/95 border border-white/10 rounded-md p-2 z-50 min-w-[160px] backdrop-blur-xl dark:border-white/5">
          {columns.map((col) => (
            <label
              key={col.key}
              className="flex items-center gap-2 px-3 py-1.5 cursor-pointer text-xs text-text-primary rounded-md hover:bg-white/5"
            >
              <input
                type="checkbox"
                checked={visible[col.key] ?? true}
                onChange={() => onToggle(col.key)}
                className="accent-accent"
              />
              {col.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
