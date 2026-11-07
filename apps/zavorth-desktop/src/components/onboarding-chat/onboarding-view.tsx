import { useStore } from '@nanostores/react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { ProfileCard } from '@/components/onboarding-chat/cards/profile'
import { ProviderCard } from '@/components/onboarding-chat/cards/provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CheckCircle2, ChevronRight, Cpu, User, Zap } from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { $onboardingAnswers } from '@/store/onboarding-answers'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export function OnboardingView() {
  const navigate = useNavigate()
  const answers = useStore($onboardingAnswers)
  const [activeStep, setActiveStep] = useState<'profile' | 'provider' | 'ready'>('profile')

  const profileCommitted = answers.committed.includes('profile')
  const providerCommitted = answers.committed.includes('provider')

  const handleLaunch = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  const handleSkip = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-start overflow-y-auto bg-background/95 p-6 md:p-10">
      <div className="w-full max-w-2xl space-y-8 animate-in fade-in-0 duration-300">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
            <Zap className="h-3.5 w-3.5" />
            <span>Day-Zero Guided Onboarding</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Welcome to Zavorth
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure your sovereign workspace profile and primary AI engine in a few guided steps.
          </p>
          <div className="pt-1">
            <button
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors cursor-pointer"
              onClick={handleSkip}
              type="button"
            >
              Skip setup for now and explore workspace &rarr;
            </button>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-center gap-2 sm:gap-4">
          <button
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeStep === 'profile'
                ? 'border-primary bg-primary/10 text-primary'
                : profileCommitted
                  ? 'border-border bg-muted/40 text-foreground'
                  : 'border-border/50 text-muted-foreground'
            )}
            onClick={() => setActiveStep('profile')}
            type="button"
          >
            <User className="h-4 w-4" />
            <span>1. Profile</span>
            {profileCommitted && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
          </button>

          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />

          <button
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeStep === 'provider'
                ? 'border-primary bg-primary/10 text-primary'
                : providerCommitted
                  ? 'border-border bg-muted/40 text-foreground'
                  : 'border-border/50 text-muted-foreground'
            )}
            onClick={() => setActiveStep('provider')}
            type="button"
          >
            <Cpu className="h-4 w-4" />
            <span>2. Engine</span>
            {providerCommitted && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
          </button>

          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />

          <button
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeStep === 'ready'
                ? 'border-primary bg-primary/10 text-primary'
                : profileCommitted && providerCommitted
                  ? 'border-border bg-muted/40 text-foreground'
                  : 'border-border/50 text-muted-foreground'
            )}
            onClick={() => setActiveStep('ready')}
            type="button"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>3. Ready</span>
          </button>
        </div>

        {/* Active Step Content */}
        <div className="rounded-2xl border border-border/70 bg-card/60 p-6 shadow-sm backdrop-blur-xs">
          {activeStep === 'profile' && (
            <div className="space-y-4">
              <div className="border-b border-border/40 pb-3">
                <h2 className="text-base font-semibold text-foreground">Operational Profile</h2>
                <p className="text-xs text-muted-foreground">
                  Select your work context to tailor system suggestions, tool permissions, and autonomy.
                </p>
              </div>

              <div className="py-2">
                <ProfileCard attrs={{}} locked={false} />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setActiveStep('provider')}
                  size="sm"
                  variant="outline"
                >
                  Next: Engine <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {activeStep === 'provider' && (
            <div className="space-y-4">
              <div className="border-b border-border/40 pb-3">
                <h2 className="text-base font-semibold text-foreground">Inference Engine</h2>
                <p className="text-xs text-muted-foreground">
                  Connect your local model server or preferred cloud provider for private AI processing.
                </p>
              </div>

              <div className="py-2">
                <ProviderCard attrs={{}} locked={false} />
              </div>

              <div className="flex justify-between pt-2">
                <Button
                  onClick={() => setActiveStep('profile')}
                  size="sm"
                  variant="ghost"
                >
                  Back to Profile
                </Button>
                <Button
                  onClick={() => setActiveStep('ready')}
                  size="sm"
                  variant="outline"
                >
                  Next: Review <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {activeStep === 'ready' && (
            <div className="space-y-6">
              <div className="border-b border-border/40 pb-3">
                <h2 className="text-base font-semibold text-foreground">Configuration Summary</h2>
                <p className="text-xs text-muted-foreground">
                  Your Day-Zero environment is configured and ready for your first session.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/50 bg-background/40 p-4 space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">Selected Profile</div>
                  <div className="text-sm font-semibold text-foreground">
                    {answers.context || 'Developer'}
                  </div>
                  <Badge size="xs" variant="outline">
                    {profileCommitted ? 'Saved' : 'Default'}
                  </Badge>
                </div>

                <div className="rounded-xl border border-border/50 bg-background/40 p-4 space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">AI Engine</div>
                  <div className="text-sm font-semibold text-foreground">
                    {providerCommitted ? 'Connected Engine' : 'Ollama (On Device)'}
                  </div>
                  <Badge size="xs" variant="outline">
                    {providerCommitted ? 'Saved' : 'Auto-detected'}
                  </Badge>
                </div>
              </div>

              <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Next generation sovereignty</p>
                <p className="mt-1">
                  You can change these preferences anytime from Settings. Your conversations, models, and data stay local to your device.
                </p>
              </div>

              <div className="flex justify-between pt-2">
                <Button
                  onClick={() => setActiveStep('provider')}
                  size="sm"
                  variant="ghost"
                >
                  Back to Engine
                </Button>
                <Button
                  className="gap-2"
                  onClick={handleLaunch}
                  size="default"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Launch Zavorth Workspace</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
