import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider, EN_MESSAGES } from '@zavorth/ui';
import { ConversationalOnboardingView } from '../src/presentation/zones/onboarding/ConversationalOnboardingView';

describe('Wave 10 — Conversational Onboarding (Aegis 3D) & Interactive Pills', () => {
  it('progresses through provider -> profile -> finish steps via clickable pills', () => {
    const onSelectProvider = vi.fn();
    const onSelectProfile = vi.fn();
    const onFinish = vi.fn();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <ConversationalOnboardingView
            providers={[
              { id: 'openai', name: 'OpenAI' },
              { id: 'ollama', name: 'Ollama' },
            ]}
            selectedProfileId="developer"
            onSelectProvider={onSelectProvider}
            onSelectProfile={onSelectProfile}
            onFinish={onFinish}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="aegis-canvas-mascot"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="onboarding-chat-finish-btn"]')).toBeNull();

    const providerBtn = container.querySelector('[data-testid="onboarding-chat-provider-ollama"]') as HTMLButtonElement;
    act(() => providerBtn.click());
    expect(onSelectProvider).toHaveBeenCalledWith('ollama');

    const profileBtn = container.querySelector('[data-testid="onboarding-chat-profile-creator"]') as HTMLButtonElement;
    act(() => profileBtn.click());
    expect(onSelectProfile).toHaveBeenCalledWith('creator');

    const finishBtn = container.querySelector('[data-testid="onboarding-chat-finish-btn"]') as HTMLButtonElement;
    expect(finishBtn).not.toBeNull();
    act(() => finishBtn.click());
    expect(onFinish).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    container.remove();
  });
});
