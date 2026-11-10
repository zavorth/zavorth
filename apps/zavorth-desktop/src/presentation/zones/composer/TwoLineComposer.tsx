import React, { useState, useRef, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconPlayerStop,
  IconCrosshair,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconCheck,
} from '@tabler/icons-react';
import {
  addMessageToActiveSession,
  getActiveSession,
  selectedModelStore,
  effortLevelStore,
  permissionModeStore,
  pickedElementStore,
  activeWorkspaceStore,
  projectsStore,
  attachPickedElement,
  updateSelectedModel,
  updateEffortLevel,
  updatePermissionMode,
  updateActiveWorkspace,
  promptOpenProjectFolder,
  initRuntimeSync,
  isStreamingStore,
  dispatchPromptToAgent,
  cancelActiveStream,
} from '@/core/session/SessionBus';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ModelSelectorPopover, AVAILABLE_MODELS, ModelOption } from './ModelSelectorPopover';
import { PermissionPopover } from './PermissionPopover';
import { ConnectorsPopover } from './ConnectorsPopover';

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
  readonly initialPrompt?: string;
  readonly onTriggerPick?: () => void;
}

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
  onTriggerPick,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const isStreaming = useStore(isStreamingStore);

  // Popover toggle states
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);

  const commandRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const permissionRef = useRef<HTMLDivElement>(null);
  const connectorsRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (commandRef.current && !commandRef.current.contains(target)) {
        setIsCommandMenuOpen(false);
      }
      if (modelRef.current && !modelRef.current.contains(target)) {
        setIsModelOpen(false);
      }
      if (permissionRef.current && !permissionRef.current.contains(target)) {
        setIsPermissionOpen(false);
      }
      if (connectorsRef.current && !connectorsRef.current.contains(target)) {
        setIsConnectorsOpen(false);
      }
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) {
        setIsWorkspaceMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const closeAllPopovers = () => {
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
  };

  const handleSend = () => {
    if (isStreaming || isRunning) {
      cancelActiveStream();
      onStop?.();
      return;
    }

    const trimmed = prompt.trim();
    if (!trimmed && !pickedElement) return;

    const element = pickedElement;
    setPrompt('');
    attachPickedElement(null);
    closeAllPopovers();

    void dispatchPromptToAgent(
      trimmed || 'Inspect and refactor attached element',
      element
        ? {
            selector: element.selector,
            text: element.text,
            outerHtml: element.summary,
          }
        : undefined
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '') {
      setIsCommandMenuOpen(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const names = Array.from(files)
      .map((f) => f.name)
      .join(', ');
    setPrompt((prev) => `${prev.trim()} @${names} `.trimStart());
    e.target.value = '';
  };

  const handleExportSession = () => {
    const session = getActiveSession();
    if (!session) return;
    const exportData = {
      app: 'Zavorth Desktop',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      session,
    };
    const jsonStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const anchor = document.createElement('a');
    anchor.setAttribute('href', jsonStr);
    anchor.setAttribute('download', `zavorth-session-${session.id}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleSelectCommand = (cmd: string) => {
    setIsCommandMenuOpen(false);

    if (cmd === 'file') {
      fileInputRef.current?.click();
    } else if (cmd === '/permission') {
      setIsPermissionOpen(true);
    } else if (cmd === '/model') {
      setIsModelOpen(true);
    } else if (cmd === '/export') {
      handleExportSession();
    } else if (cmd === '/preview-select') {
      onTriggerPick?.();
    } else if (cmd === '/connectors') {
      setIsConnectorsOpen(true);
    } else if (cmd.startsWith('/')) {
      setPrompt(`${cmd} `);
    }
  };

  // Radial context gauge (12% like in Claude Desktop Image 1 & 7)
  const contextUsedPercent = 12;
  const radius = 5.5;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - contextUsedPercent / 100);

  return (
    <div className="relative px-6 pb-4 pt-1 shrink-0 bg-[#161519] select-none">
      {/* Hidden File Picker Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="hidden"
      />

      <div className="max-w-[700px] mx-auto flex flex-col gap-2 relative">
        {/* Command Menu Popover (+ Button) */}
        {isCommandMenuOpen && (
          <div ref={commandRef}>
            <CommandMenuPopover
              onSelectCommand={handleSelectCommand}
              onClose={() => setIsCommandMenuOpen(false)}
            />
          </div>
        )}

        {/* Model & Effort Selector Popover (Grouped by Provider, Search, Codex Slider) */}
        {isModelOpen && (
          <div ref={modelRef}>
            <ModelSelectorPopover
              currentModelId={selectedModel.id}
              currentEffort={effort}
              onSelectModel={(m) => {
                void updateSelectedModel(m);
              }}
              onSelectEffort={(eff) => {
                void updateEffortLevel(eff);
              }}
              onClose={() => setIsModelOpen(false)}
            />
          </div>
        )}

        {/* Permission Presets Popover */}
        {isPermissionOpen && (
          <div ref={permissionRef}>
            <PermissionPopover
              currentMode={mode}
              onSelectMode={(m) => {
                void updatePermissionMode(m);
              }}
              onClose={() => setIsPermissionOpen(false)}
            />
          </div>
        )}

        {/* Connectors Management Popover */}
        {isConnectorsOpen && (
          <div ref={connectorsRef}>
            <ConnectorsPopover onClose={() => setIsConnectorsOpen(false)} />
          </div>
        )}

        {/* Attached Picked Element Context Pill (Discreet Dark Charcoal) */}
        {pickedElement && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#1a1922] border border-[#272635] text-[11px] text-[#ededef] w-fit shadow-md transition-all animate-in fade-in duration-150">
            <IconCrosshair size={12} className="text-[#8c899c] shrink-0" />
            <span className="font-mono text-[#ededef] text-[11px] font-medium">{pickedElement.selector}</span>
            <span className="text-[#716e82] text-[10.5px] truncate max-w-[240px]">({pickedElement.text})</span>
            <button
              type="button"
              onClick={() => attachPickedElement(null)}
              className="ml-1 p-0.5 text-[#716e82] hover:text-[#ededef] rounded cursor-pointer transition-colors"
              title="Remove attached element"
            >
              <IconX size={11} />
            </button>
          </div>
        )}

        {/* Docked Workspace Tab Emerging from Composer Top (Codex Desktop Standard) */}
        {activeWorkspace && (
          <div className="relative z-10 -mb-[1px] ml-3 self-start">
            <button
              type="button"
              onClick={() => setIsWorkspaceMenuOpen(!isWorkspaceMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-t-xl bg-[#18171f] border-t border-l border-r border-[#262534] text-[11.5px] text-[#8e8a9f] hover:text-[#ededef] transition-colors cursor-pointer select-none shadow-sm"
              title="Switch or configure active project workspace"
            >
              <IconFolder size={15} className="text-[#8c899c] shrink-0" />
              <span className="font-medium text-[#ededef]">{activeWorkspace.name}</span>
              <IconChevronDown size={11} className="text-[#656374] ml-0.5" />
            </button>

            {/* Project Switcher Dropdown (Refined Charcoal Card) */}
            {isWorkspaceMenuOpen && (
              <div
                ref={workspaceMenuRef}
                className="absolute bottom-full left-0 mb-1.5 w-[260px] bg-[#16151a] border border-[#262534] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-2.5 py-1 text-[10px] font-semibold text-[#656372] uppercase tracking-wider">
                  Active Workspace
                </div>
                {projects.map((p) => {
                  const isActive = p.id === activeWorkspace.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        void updateActiveWorkspace(p);
                        setIsWorkspaceMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#22212c] text-[#ededef] font-medium'
                          : 'text-[#9c99a8] hover:bg-[#1e1d26] hover:text-[#ededef]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <IconFolder size={16} className={isActive ? 'text-[#ededef]' : 'text-[#716e82]'} />
                        <div className="flex flex-col min-w-0">
                          <span className="truncate text-[12px] leading-tight">{p.name}</span>
                          {p.path && (
                            <span className="truncate text-[10px] text-[#5e5b6e] font-mono leading-tight pt-0.5">
                              {p.path}
                            </span>
                          )}
                        </div>
                      </div>
                      {isActive && <IconCheck size={13} className="text-[#ededef] shrink-0 ml-2" />}
                    </button>
                  );
                })}
                <div className="border-t border-[#23222e] my-1" />
                <button
                  type="button"
                  onClick={async () => {
                    setIsWorkspaceMenuOpen(false);
                    await promptOpenProjectFolder();
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#9c99a8] hover:bg-[#1e1d26] hover:text-[#ededef] transition-colors cursor-pointer"
                >
                  <IconFolderPlus size={16} className="text-[#716e82]" />
                  <span className="text-[12px]">Open another folder...</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Compact Single-Line Uniform Composer Bar (Claude Desktop Image 1 Standard) */}
        <div className="bg-[#18171f] border border-[#262534] focus-within:border-[#383648] rounded-2xl px-2.5 py-1.5 shadow-xl transition-all flex items-center gap-2">
          {/* Left: Plus Button */}
          <button
            type="button"
            onClick={() => {
              const nextState = !isCommandMenuOpen;
              closeAllPopovers();
              setIsCommandMenuOpen(nextState);
            }}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isCommandMenuOpen
                ? 'bg-[#262531] text-[#ededef]'
                : 'text-[#827f90] hover:text-[#ededef] hover:bg-[#23222d]'
            }`}
            title="Add file, commands, or tools"
          >
            <IconPlus size={14} />
          </button>

          {/* Center: Single-Line Uniform Input */}
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type / for commands, @ files, or describe a task..."
            className="flex-1 bg-transparent border-0 outline-none text-[13px] leading-normal text-[#ededef] placeholder-[#646272] font-normal"
          />

          {/* Right: Voice Dictation + Send Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#646272] hover:text-[#ededef] hover:bg-[#23222d] transition-colors cursor-pointer"
              title="Voice dictation"
            >
              <IconMicrophone size={14} />
            </button>

            {isStreaming || isRunning ? (
              <button
                type="button"
                onClick={handleSend}
                className="w-7 h-7 rounded-full bg-[#ef4444] text-white hover:bg-[#dc2626] flex items-center justify-center shadow-md transition-all cursor-pointer animate-pulse"
                title="Stop streaming turn"
              >
                <IconPlayerStop size={12} className="fill-white" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim() && !pickedElement}
                onClick={handleSend}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  prompt.trim() || pickedElement
                    ? 'bg-[#388bfd] text-white hover:bg-[#4393ff] shadow-md cursor-pointer'
                    : 'bg-[#222129] text-[#4d4a58] cursor-not-allowed'
                }`}
                title="Send message (Enter)"
              >
                <IconArrowUp size={14} className="stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>

        {/* Clean Sub-bar Below Composer (Directly on Background, No Clunky Card Border) */}
        <div className="flex items-center justify-between text-[11px] text-[#716e7e] select-none px-1">
          {/* Left: Execution Permission Mode */}
          <button
            type="button"
            onClick={() => {
              const nextState = !isPermissionOpen;
              closeAllPopovers();
              setIsPermissionOpen(nextState);
            }}
            className="flex items-center gap-1 text-[11.5px] font-medium text-[#827f90] hover:text-[#ededef] px-1 py-0.5 rounded transition-colors cursor-pointer"
            title="Change execution permission preset"
          >
            <span>{mode}</span>
            <IconChevronDown size={10} className="text-[#555260]" />
          </button>

          {/* Right: Unified Model + Effort Button, Context Ring, and Turn Info */}
          <div className="flex items-center gap-3 font-mono text-[11px]">
            {/* Subtle Turn Counter or Live Streaming Indicator */}
            {isStreaming ? (
              <div className="flex items-center gap-1.5 text-[#ededef]">
                <span className="w-2 h-2 rounded-full bg-[#388bfd] animate-ping" />
                <span className="font-mono text-[10.5px] text-[#a09dae]">Streaming tokens...</span>
              </div>
            ) : (
              <span className="text-[#656372] text-[10.5px]">2 turns</span>
            )}

            {/* Unified Model + Effort Button */}
            <button
              type="button"
              onClick={() => {
                const nextState = !isModelOpen;
                closeAllPopovers();
                setIsModelOpen(nextState);
              }}
              className="flex items-center gap-1.5 text-[11px] font-sans font-medium text-[#8c8998] hover:text-[#ededef] px-1 py-0.5 rounded transition-colors cursor-pointer"
              title="Select model and thinking effort"
            >
              <span>{selectedModel.name}</span>
              <span className="text-[#a1a1aa] font-mono text-[10.5px]">{effort}</span>
              <IconChevronDown size={10} className="text-[#555260]" />
            </button>

            {/* Radial Context Token Gauge with Percent */}
            <div
              className="flex items-center gap-1 text-[#726f80] text-[10.5px]"
              title="Session context token consumption"
            >
              <svg className="w-3 h-3 -rotate-90 shrink-0" viewBox="0 0 14 14">
                <circle
                  cx="7"
                  cy="7"
                  r={radius}
                  fill="none"
                  stroke="#24232c"
                  strokeWidth="1.8"
                />
                <circle
                  cx="7"
                  cy="7"
                  r={radius}
                  fill="none"
                  stroke="#7e7a8e"
                  strokeWidth="1.6"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  strokeLinecap="round"
                />
              </svg>
              <span>{contextUsedPercent}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
