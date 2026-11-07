import { useStore } from '@nanostores/react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Cpu,
  Globe,
  Monitor,
  Pencil,
  Shield,
  SlidersHorizontal,
  Terminal,
  User,
  X,
  Zap
} from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { $onboardingAnswers, setOnboardingAnswers } from '@/store/onboarding-answers'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export interface ProfileOption {
  id: string
  title: string
  badge: string
  desc: string
  icon: typeof Terminal
}

export interface EngineOption {
  id: string
  name: string
  badge: string
  desc: string
  icon: typeof Cpu
}

export const CANONICAL_PROFILES: ProfileOption[] = [
  {
    id: 'developer',
    title: 'Developer',
    badge: 'Code & Tools',
    desc: 'Code review, terminal execution, subagents & git repositories.',
    icon: Terminal
  },
  {
    id: 'personal',
    title: 'Personal',
    badge: 'Everyday',
    desc: 'Daily assistant for notes, quick questions, reminders & routine tasks.',
    icon: User
  },
  {
    id: 'creator',
    title: 'Creator',
    badge: 'Creative',
    desc: 'Drafting, research notes, script writing & publication-ready content.',
    icon: Pencil
  },
  {
    id: 'business',
    title: 'Business',
    badge: 'Operations',
    desc: 'Structured audit trails, governance receipts & policy enforcement.',
    icon: Shield
  },
  {
    id: 'power',
    title: 'Power User',
    badge: 'Full Depth',
    desc: 'Daemon orchestration, custom provider mesh & raw runtime control.',
    icon: SlidersHorizontal
  }
]

export const CANONICAL_ENGINES: EngineOption[] = [
  {
    id: 'ollama',
    name: 'Ollama',
    badge: 'On-Device Private',
    desc: 'Local Llama 3, Qwen & DeepSeek models. Zero data leaves your PC.',
    icon: Cpu
  },
  {
    id: 'claude',
    name: 'Anthropic Claude',
    badge: 'Cloud Intelligence',
    desc: 'Claude 3.7 Sonnet & Opus with deep extended reasoning support.',
    icon: Bot
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    badge: 'Universal',
    desc: 'GPT-4o, o3-mini & OpenAI-compatible inference endpoints.',
    icon: Zap
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    badge: 'Ultra Fast',
    desc: 'Hardware-accelerated LPUs delivering 500+ tokens per second.',
    icon: Activity
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Multi-Model',
    desc: 'Single unified API key for 100+ open-source and proprietary models.',
    icon: Globe
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    badge: 'Local API',
    desc: 'Local model server integration over localhost port 1234.',
    icon: Monitor
  }
]

export function OnboardingView() {
  const navigate = useNavigate()
  const answers = useStore($onboardingAnswers)

  const [activeStep, setActiveStep] = useState<'profile' | 'provider' | 'ready'>('profile')
  const [selectedProfile, setSelectedProfile] = useState<string>(answers.context || 'developer')
  const [selectedEngine, setSelectedEngine] = useState<string>('ollama')

  const handleChooseProfile = (id: string) => {
    setSelectedProfile(id)
    setOnboardingAnswers({ context: id })
  }

  const handleChooseEngine = (id: string) => {
    setSelectedEngine(id)
  }

  const handleLaunch = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  const handleSkip = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 sm:p-6 animate-in fade-in-0 duration-200">
      <div className="relative flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-2xl shadow-black/80 backdrop-blur-2xl ring-1 ring-white/10 animate-in zoom-in-95 duration-200">
        {/* Subtle accent highlight line */}
        <div className="h-1 w-full bg-linear-to-r from-emerald-500/80 via-primary to-teal-400" />

        {/* Dismiss Button */}
        <button
          aria-label="Close onboarding"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          onClick={handleSkip}
          type="button"
        >
          <X className="size-4" />
        </button>

        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-border/40">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
            <Zap className="size-3" />
            <span>Day-Zero Guided Onboarding</span>
          </div>

          <h1 className="mt-2 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Welcome to Zavorth
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Configure your workspace operational profile and primary AI engine in a few guided steps.
          </p>

          {/* Stepper tabs */}
          <div className="mt-4 flex items-center gap-2">
            {[
              { id: 'profile', label: '1. Profile', icon: User },
              { id: 'provider', label: '2. Engine', icon: Cpu },
              { id: 'ready', label: '3. Ready', icon: CheckCircle2 }
            ].map(step => {
              const isActive = activeStep === step.id
              const isDone =
                (step.id === 'profile' && (activeStep === 'provider' || activeStep === 'ready')) ||
                (step.id === 'provider' && activeStep === 'ready')
              const StepIcon = step.icon

              return (
                <button
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
                    isActive
                      ? 'border-primary/80 bg-primary/15 text-primary shadow-xs ring-1 ring-primary/30'
                      : isDone
                        ? 'border-border/70 bg-muted/40 text-foreground hover:border-border'
                        : 'border-border/30 bg-transparent text-muted-foreground/70 hover:text-muted-foreground'
                  )}
                  key={step.id}
                  onClick={() => setActiveStep(step.id as any)}
                  type="button"
                >
                  <StepIcon className="size-3.5" />
                  <span>{step.label}</span>
                  {isDone && <Check className="size-3 text-primary stroke-[3]" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 overflow-y-auto max-h-[62vh]">
          {/* STEP 1: PROFILE */}
          {activeStep === 'profile' && (
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Operational Profile</h2>
                <p className="text-xs text-muted-foreground">
                  Select your work context to tailor system suggestions, tool permissions, and autonomy.
                </p>
              </div>

              <div className="grid gap-2 pt-1">
                {CANONICAL_PROFILES.map(profile => {
                  const isSelected = selectedProfile === profile.id
                  const Icon = profile.icon

                  return (
                    <button
                      className={cn(
                        'group relative flex items-center gap-3.5 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-primary/80 bg-primary/[0.08] shadow-xs ring-1 ring-primary/40'
                          : 'border-border/50 bg-background/50 hover:border-border hover:bg-accent/40'
                      )}
                      key={profile.id}
                      onClick={() => handleChooseProfile(profile.id)}
                      type="button"
                    >
                      <div
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors',
                          isSelected
                            ? 'bg-primary/20 text-primary'
                            : 'bg-muted/70 text-muted-foreground group-hover:text-foreground'
                        )}
                      >
                        <Icon className="size-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-foreground tracking-tight">
                            {profile.title}
                          </span>
                          <span
                            className={cn(
                              'rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                              isSelected
                                ? 'bg-primary/20 text-primary'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {profile.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                          {profile.desc}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/80 bg-background'
                        )}
                      >
                        {isSelected && <Check className="size-3 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 2: ENGINE */}
          {activeStep === 'provider' && (
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Inference Engine</h2>
                <p className="text-xs text-muted-foreground">
                  Connect your local model server or preferred cloud provider for private AI processing.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {CANONICAL_ENGINES.map(engine => {
                  const isSelected = selectedEngine === engine.id
                  const Icon = engine.icon

                  return (
                    <button
                      className={cn(
                        'group relative flex items-start gap-3 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-primary/80 bg-primary/[0.08] shadow-xs ring-1 ring-primary/40'
                          : 'border-border/50 bg-background/50 hover:border-border hover:bg-accent/40'
                      )}
                      key={engine.id}
                      onClick={() => handleChooseEngine(engine.id)}
                      type="button"
                    >
                      <div
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg mt-0.5 transition-colors',
                          isSelected
                            ? 'bg-primary/20 text-primary'
                            : 'bg-muted/70 text-muted-foreground group-hover:text-foreground'
                        )}
                      >
                        <Icon className="size-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-foreground">
                            {engine.name}
                          </span>
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[9px] font-medium',
                              isSelected
                                ? 'bg-primary/20 text-primary'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {engine.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground leading-snug">
                          {engine.desc}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors mt-0.5',
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/80 bg-background'
                        )}
                      >
                        {isSelected && <Check className="size-2.5 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 3: READY */}
          {activeStep === 'ready' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Configuration Summary</h2>
                <p className="text-xs text-muted-foreground">
                  Your Day-Zero environment is configured and ready for your first session.
                </p>
              </div>

              <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4 space-y-3">
                <div className="flex items-center gap-2 text-primary font-medium text-xs">
                  <CheckCircle2 className="size-4" />
                  <span>Sovereign Environment Prepared</span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-lg border border-border/50 bg-background/60 p-3">
                    <div className="text-[11px] text-muted-foreground">Selected Profile</div>
                    <div className="text-sm font-semibold text-foreground mt-0.5 capitalize">
                      {selectedProfile}
                    </div>
                    <span className="inline-block mt-1 text-[10px] text-primary bg-primary/10 px-1.5 py-0.5 rounded font-medium">
                      Active
                    </span>
                  </div>

                  <div className="rounded-lg border border-border/50 bg-background/60 p-3">
                    <div className="text-[11px] text-muted-foreground">AI Engine</div>
                    <div className="text-sm font-semibold text-foreground mt-0.5">
                      {CANONICAL_ENGINES.find(e => e.id === selectedEngine)?.name ?? 'Ollama'}
                    </div>
                    <span className="inline-block mt-1 text-[10px] text-primary bg-primary/10 px-1.5 py-0.5 rounded font-medium">
                      Configured
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
                <Shield className="size-4 shrink-0 text-emerald-500" />
                <span>
                  Sovereignty active: Models and data stay on your device with local encryption.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-border/50 bg-muted/20 px-6 py-4">
          {activeStep !== 'profile' ? (
            <Button
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => setActiveStep(activeStep === 'ready' ? 'provider' : 'profile')}
              size="sm"
              variant="ghost"
            >
              Back
            </Button>
          ) : (
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              onClick={handleSkip}
              type="button"
            >
              Skip setup for now →
            </button>
          )}

          {activeStep === 'ready' ? (
            <Button
              className="gap-2 text-xs font-medium px-4 shadow-sm cursor-pointer"
              onClick={handleLaunch}
              size="sm"
            >
              <span>Launch Zavorth Workspace</span>
              <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button
              className="gap-2 text-xs font-medium px-4 cursor-pointer"
              onClick={() => {
                if (activeStep === 'profile') setActiveStep('provider')
                else if (activeStep === 'provider') setActiveStep('ready')
              }}
              size="sm"
            >
              <span>Continue</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
