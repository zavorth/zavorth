import './island.css';

import { useEffect, useRef, useState } from 'react';
import { AegisRenderer } from '../../../../../packages/mascot-engine/src/index.js';
import type {
  IslandControl,
  IslandMode,
  IslandStatePayload,
} from '@/store/island-types';

export function IslandApp() {
  const [mode, setMode] = useState<IslandMode>('strip');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [swarmCount, setSwarmCount] = useState(0);
  const [liveState, setLiveState] = useState<IslandStatePayload | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<AegisRenderer | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 1. Initialize Aegis Canvas & 240Hz Kinematic Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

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
      renderer.destroy();
    };
  }, []);

  // 2. Synchronize Live State and Mode via Desktop IPC
  useEffect(() => {
    const island = window.zavorthDesktop?.island;
    if (!island) return;

    const offState = island.onState((payload: IslandStatePayload) => {
      setLiveState(payload);
      const renderer = rendererRef.current;
      if (!renderer) return;

      setSwarmCount(payload.activeSubagentsCount);
      renderer.swarm.setSubagentCount(payload.activeSubagentsCount);

      if (payload.approvalRequest) {
        renderer.setState('approval');
        renderer.emote('surprised');
        renderer.audio.play('spark');
      } else if (payload.isBusy) {
        if (payload.activeSubagentsCount > 0) {
          renderer.setState('working');
        } else if (payload.isAwaiting) {
          renderer.setState('thinking');
        } else {
          renderer.setState('working');
        }
      } else {
        renderer.setState('idle');
      }
    });

    const offMode = island.onMode((nextMode: IslandMode) => {
      setMode(nextMode);
    });

    // Notify main renderer that the Island surface is ready to receive state
    island.sendControl({ type: 'ready' });

    return () => {
      offState();
      offMode();
    };
  }, []);

  // 3. Report Surface Geometry for Native Cursor Hit-Testing
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !window.zavorthDesktop?.island) return;

    const rect = el.getBoundingClientRect();
    window.zavorthDesktop.island.updateRect({
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    });
  }, [mode]);

  // 4. Native Drag & Drop Ingestion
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

      const filePaths = files
        .map((f) => (f as unknown as { path?: string }).path || f.name)
        .filter(Boolean);

      window.zavorthDesktop?.island?.sendControl({
        type: 'file-drop',
        filePaths,
      });
    }
  };

  // 5. Human-In-The-Loop Approval Handlers
  const handleApprove = () => {
    if (!liveState?.approvalRequest) return;
    rendererRef.current?.emote('proud');
    rendererRef.current?.audio.play('wink');

    window.zavorthDesktop?.island?.sendControl({
      type: 'approval-decision',
      sessionId: liveState.approvalRequest.sessionId,
      requestId: liveState.approvalRequest.requestId,
      serverRequestId: liveState.approvalRequest.serverRequestId,
      choice: 'once',
    });
  };

  const handleDeny = () => {
    if (!liveState?.approvalRequest) return;
    rendererRef.current?.emote('annoyed');
    rendererRef.current?.audio.play('annoyed');

    window.zavorthDesktop?.island?.sendControl({
      type: 'approval-decision',
      sessionId: liveState.approvalRequest.sessionId,
      requestId: liveState.approvalRequest.requestId,
      serverRequestId: liveState.approvalRequest.serverRequestId,
      choice: 'deny',
    });
  };

  const handleOpenApp = () => {
    window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
  };

  const approval = liveState?.approvalRequest;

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
          <div className="island-stage" onClick={handleOpenApp}>
            <canvas ref={canvasRef} className="island-canvas" />
          </div>

          {/* Right: Operational Cockpit */}
          <div className="island-cockpit">
            {/* Header */}
            <div className="island-header">
              <div className="island-brand" onClick={handleOpenApp}>
                <span className="island-brand-tag">Aegis Core</span>
                <span className="island-title">Zavorth Island</span>
              </div>
              <div className="island-status-pill">
                <span className="island-status-dot" />
                <span>{approval ? 'Pending Approval' : 'Active Supervision'}</span>
              </div>
            </div>

            {/* Middle: Either Live Approval Card or Drag & Drop Attachment Zone */}
            {approval ? (
              <div className="island-hitl-card">
                <div className="island-hitl-title">
                  <span>🛡️</span>
                  <span>{approval.description}</span>
                </div>
                {approval.command && (
                  <pre className="island-hitl-diff">$ {approval.command}</pre>
                )}
                <div className="island-hitl-actions">
                  <button className="island-btn island-btn-deny" onClick={handleDeny}>
                    Deny
                  </button>
                  <button className="island-btn island-btn-approve" onClick={handleApprove}>
                    Approve Action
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
                <span>Drop files here to deliver to active session</span>
              </div>
            )}

            {/* Footer Bar */}
            <div className="island-swarm-bar">
              <span>Swarm: {swarmCount} active subagent{swarmCount === 1 ? '' : 's'}</span>
              <span>Shortcut: Ctrl+Shift+Space</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
