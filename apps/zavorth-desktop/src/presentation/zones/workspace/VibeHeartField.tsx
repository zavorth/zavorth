import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconHeartFilled } from '@tabler/icons-react';
import { vibeBurstSignalStore } from '@/core/motion/CompletionSoundBus';
import './vibe-hearts.css';

interface HeartBurstBatch {
  readonly batchId: number;
  readonly indices: readonly number[];
}

export const VibeHeartField: React.FC = () => {
  const signal = useStore(vibeBurstSignalStore);
  const [batches, setBatches] = useState<readonly HeartBurstBatch[]>([]);

  useEffect(() => {
    if (signal.id === 0 || signal.count <= 0) return;
    const indices = Array.from({ length: Math.min(8, signal.count) }, (_, i) => (i % 8) + 1);
    const nextBatch: HeartBurstBatch = { batchId: signal.id, indices };
    setBatches((prev) => [...prev.slice(-2), nextBatch]);

    const timer = window.setTimeout(() => {
      setBatches((prev) => prev.filter((item) => item.batchId !== signal.id));
    }, 1350);

    return () => window.clearTimeout(timer);
  }, [signal.id, signal.count]);

  if (batches.length === 0) return null;

  return (
    <div data-testid="vibe-heart-field" className="zv-vibe-field" aria-hidden="true">
      {batches.flatMap((batch) =>
        batch.indices.map((slot) => (
          <span
            key={`${batch.batchId}-${slot}`}
            className={`zv-vibe-heart zv-vibe-heart--${slot}`}
          >
            <IconHeartFilled size={slot % 2 === 0 ? 15 : 12} />
          </span>
        )),
      )}
    </div>
  );
};
