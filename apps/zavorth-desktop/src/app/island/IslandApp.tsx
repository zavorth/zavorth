import './island.css';

import { useEffect, useRef, useState } from 'react';
import { AegisRenderer, type AegisStateId } from '../../../../../packages/mascot-engine/src/index.js';

export interface HitlCardData {
  id: string;
  title: string;
  diffSnippet?: string;
  command?: string;
  dangerLevel: 'low' | 'medium' | 'high';
}

export function IslandApp() {
  const [mode, setMode] = useState<'strip' | 'panel' | 'pinned'>('strip');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [swarmCount, setSwarmCount] = useState(0);
  const [hitlData, setHitlData] = useState<HitlCardData | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<AegisRenderer | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 1. Initialize Aegis Canvas & Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Retina 2x sizing
    const dpr = window.devicePixelRatio || 1;
    canvas.width = 320 * dpr;
    canvas.height = 320 * dpr;

    const renderer = new AegisRenderer(canvas);
    rendererRef.current = renderer;

    let animId: number;
    let lastTime = performance.now();

    const loop = (currentTime: number) => {
      const dt = Math.min((currentTime - lastTime) / 1000, 0.05);
      lastTime = currentTime;

      renderer.update(dt);
      renderer.render();

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
    };
  }, []);

  // 2. Sync IPC from Electron Main Process
  useEffect(() => {
    const electron = (window as unknown as { electron?: { ipcRenderer: { on: (ch: string, fn: (...args: unknown[]) => void) => void } } }).electron;

    // Listen for mode changes
    electron?.ipcRenderer.on('zavorth:island:mode', (_e, nextMode) => {
      setMode(nextMode as 'strip' | 'panel' | 'pinned');
    });

    // Listen for swarm count updates
    electron?.ipcRenderer.on('zavorth:island:swarm-count', (_e, count) => {
      const c = Number(count) || 0;
      setSwarmCount(c);
      rendererRef.current?.swarm.setSubagentCount(c);
    });

    // Listen for HITL approval requests
    electron?.ipcRenderer.on('zavorth:island:hitl-request', (_e, req) => {
      setHitlData(req as HitlCardData);
      setMode('pinned');
      rendererRef.current?.setState('approval');
    });
  }, []);

  // 3. Drag & Drop File Ingestion
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      rendererRef.current?.emote('happy');
      rendererRef.current?.audio.play('pop');

      // Forward dropped file paths to agent runtime via IPC
      const filePaths = files.map((f) => (f as unknown as { path?: string }).path || f.name);
      const electron = (window as unknown as { electron?: { ipcRenderer: { send: (ch: string, data: unknown) => void } } }).electron;
      electron?.ipcRenderer.send('zavorth:island:file-drop', filePaths);
    }
  };

  const handleApprove = () => {
    if (!hitlData) return;
    rendererRef.current?.emote('proud');
    rendererRef.current?.audio.play('wink');
    const electron = (window as unknown as { electron?: { ipcRenderer: { send: (ch: string, data: unknown) => void } } }).electron;
    electron?.ipcRenderer.send('zavorth:island:hitl-decision', { id: hitlData.id, decision: 'approved' });
    setHitlData(null);
    setMode('strip');
    rendererRef.current?.setState('idle');
  };

  const handleDeny = () => {
    if (!hitlData) return;
    rendererRef.current?.emote('annoyed');
    rendererRef.current?.audio.play('annoyed');
    const electron = (window as unknown as { electron?: { ipcRenderer: { send: (ch: string, data: unknown) => void } } }).electron;
    electron?.ipcRenderer.send('zavorth:island:hitl-decision', { id: hitlData.id, decision: 'denied' });
    setHitlData(null);
    setMode('strip');
    rendererRef.current?.setState('idle');
  };

  return (
    <div className="island-container" ref={containerRef}>
      <main
        className="island-surface"
        data-mode={mode}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="island-content">
          {/* Left: Aegis Mascot Stage */}
          <div className="island-stage">
            <canvas ref={canvasRef} className="island-canvas" />
          </div>

          {/* Right: Operational Cockpit */}
          <div className="island-cockpit">
            {/* Header */}
            <div className="island-header">
              <div className="island-brand">
                <span className="island-brand-tag">Aegis Core</span>
                <span className="island-title">Zavorth Island</span>
              </div>
              <div className="island-status-pill">
                <span className="island-status-dot" />
                <span>{hitlData ? 'Aprovação Pendente' : 'Supervisão Ativa'}</span>
              </div>
            </div>

            {/* Middle: Either HITL Card or Drag & Drop Zone */}
            {hitlData ? (
              <div className="island-hitl-card">
                <div className="island-hitl-title">
                  <span>🛡️</span>
                  <span>{hitlData.title}</span>
                </div>
                {hitlData.diffSnippet && (
                  <pre className="island-hitl-diff">{hitlData.diffSnippet}</pre>
                )}
                {hitlData.command && (
                  <pre className="island-hitl-diff">$ {hitlData.command}</pre>
                )}
                <div className="island-hitl-actions">
                  <button className="island-btn island-btn-deny" onClick={handleDeny}>
                    Recusar
                  </button>
                  <button className="island-btn island-btn-approve" onClick={handleApprove}>
                    Aprovar Ação
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`island-dropzone ${isDraggingOver ? 'dragging-over' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <span className="island-drop-icon">📥</span>
                <span>Arraste arquivos aqui para entregar ao agente</span>
              </div>
            )}

            {/* Footer Bar */}
            <div className="island-swarm-bar">
              <span>Enxame: {swarmCount} subagentes</span>
              <span>Atalho: Ctrl+Shift+Space</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
