'use client';

import React, { useEffect, useState } from 'react';
import { Check } from '@/shared/lib/icons';
import type { OnboardingSnapshotView } from '../../../../../domain/onboarding/contracts/OnboardingContracts.js';
import type { DiscoveredProviderReport } from '../../../../../domain/onboarding/domain/services/ProviderMeshDiscoveryService.js';

const PROFILES = [
  {
    id: 'personal',
    label: 'Personal',
    badge: 'Autonomy: Full',
    mode: 'Personal / Simple',
    desc: 'Daily assistant for routine tasks, messaging, reminders, and low-friction automations.',
  },
  {
    id: 'creator',
    label: 'Creator',
    badge: 'Autonomy: Balanced',
    mode: 'Personal / Simple',
    desc: 'Research, content drafting, notes, and publishing workflows with preview gates.',
  },
  {
    id: 'developer',
    label: 'Developer',
    badge: 'Autonomy: Advanced',
    mode: 'Personal / Advanced',
    desc: 'Code review, test runs, diffs, git inspection, subagents, and local CLI tools.',
  },
  {
    id: 'business',
    label: 'Business',
    badge: 'Autonomy: Scoped',
    mode: 'Governed / Advanced',
    desc: 'Stricter approvals, policy evidence, auditable receipts, and compliance guardrails.',
  },
  {
    id: 'power',
    label: 'Power',
    badge: 'Autonomy: Advanced',
    mode: 'Governed / Advanced',
    desc: 'Full runtime depth: live channels, provider meshes, device control, and daemon orchestration.',
  },
];

export default function OnboardingPage() {
  const [snapshot, setSnapshot] = useState<OnboardingSnapshotView | null>(null);
  const [discovery, setDiscovery] = useState<DiscoveredProviderReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<number>(1);
  const [selectedProfile, setSelectedProfile] = useState<string>('developer');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/onboarding')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setSnapshot(data.snapshot);
          setDiscovery(data.discovery);
          if (data.snapshot.profileId) {
            setSelectedProfile(data.snapshot.profileId);
          }
          if (data.snapshot.completed) {
            setStep(4);
          } else if (data.snapshot.currentStep > 1) {
            setStep(data.snapshot.currentStep);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSelectProfile = async (profileId: string) => {
    setSelectedProfile(profileId);
    setSaving(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select_profile', profileId }),
      });
      const data = await res.json();
      if (data.success) {
        setSnapshot(data.snapshot);
        setStep(2);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAutoLink = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'auto_link' }),
      });
      const data = await res.json();
      if (data.success) {
        setSnapshot(data.snapshot);
        setStep(3);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete', surface: 'web' }),
      });
      const data = await res.json();
      if (data.success) {
        setSnapshot(data.snapshot);
        setStep(4);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'skip' }),
      });
      const data = await res.json();
      if (data.success) {
        setSnapshot(data.snapshot);
        setStep(4);
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <div className="size-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          Loading Zavorth Setup...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6 select-none font-sans">
      <div className="w-full max-w-2xl bg-zinc-900/80 border border-zinc-800 rounded-2xl shadow-2xl backdrop-blur-xl p-8">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 pb-5 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              <h1 className="text-xl font-bold tracking-tight text-white">Zavorth Setup Cockpit</h1>
            </div>
            <p className="text-xs text-zinc-400 mt-1">Universal Day-Zero Configuration</p>
          </div>
          <div className="flex items-center gap-1.5 bg-zinc-800/60 px-3 py-1 rounded-full text-xs font-mono text-zinc-400">
            Step {step} of 4
          </div>
        </div>

        {/* Step 1: Select Profile */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                1. Choose Experience Profile
              </h2>
              <button
                type="button"
                onClick={handleSkip}
                className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Skip to defaults →
              </button>
            </div>
            <div className="grid gap-2.5">
              {PROFILES.map((p) => {
                const isSelected = p.id === selectedProfile;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProfile(p.id)}
                    disabled={saving}
                    className={`flex flex-col items-start gap-1 p-3.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-950/20 ring-1 ring-emerald-500/30'
                        : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-800/30'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-semibold text-sm text-zinc-100">{p.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {p.mode}
                        </span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/40">
                          {p.badge}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2: Connect AI Provider */}
        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              2. Connect AI Provider
            </h2>

            {discovery?.recommended ? (
              <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-950/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-emerald-400" />
                    <span className="text-sm font-semibold text-emerald-300">
                      Zero-Config Provider Detected: {discovery.recommended.name}
                    </span>
                  </div>
                  {discovery.recommended.detectedModel && (
                    <span className="text-xs font-mono bg-emerald-900/40 text-emerald-300 px-2 py-0.5 rounded border border-emerald-700/30">
                      {discovery.recommended.detectedModel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                  Active connection detected with zero keys required. You can connect immediately with 1 click.
                </p>
                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={handleAutoLink}
                    disabled={saving}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-lg transition-colors shadow-lg shadow-emerald-950"
                  >
                    Connect {discovery.recommended.name} (1-Click)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-4 py-2 border border-zinc-700 hover:border-zinc-600 text-zinc-300 text-xs rounded-lg transition-colors"
                  >
                    Choose another provider
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 text-center py-8">
                <p className="text-sm text-zinc-300">No local loopback daemon detected running.</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Start Ollama on port 11434, LM Studio on port 1234, or export an API key in your .env file.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="mt-4 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-lg transition-colors"
                >
                  Continue with Cloud API Keys →
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Channels & Overview */}
        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              3. Finalize Workspace
            </h2>
            <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 space-y-3">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">Selected Profile:</span>
                <span className="font-semibold text-zinc-200 uppercase">{selectedProfile}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">Linked AI Provider:</span>
                <span className="font-semibold text-emerald-400">
                  {snapshot?.linkedProvider?.providerId || 'Ollama (Local)'}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-zinc-500">Available Channels:</span>
                <span className="text-zinc-300">Desktop, Web Dashboard, CLI, Telegram</span>
              </div>
            </div>
            <div className="flex justify-between items-center pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs text-zinc-400 hover:text-zinc-200"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handleComplete}
                disabled={saving}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-lg transition-colors"
              >
                Complete Setup & Launch
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Finished */}
        {step === 4 && (
          <div className="space-y-5 text-center py-4">
            <div className="size-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
              <Check size={20} aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-white">Zavorth is Ready!</h2>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Your workspace is initialized and operational. You can now chat with the agent freely, trigger
              capabilities, or open sessions.
            </p>
            <div className="pt-4 flex justify-center gap-3">
              <a
                href="/control"
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-lg transition-colors"
              >
                Open Studio Cockpit →
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
