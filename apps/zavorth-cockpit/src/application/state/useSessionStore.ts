import { useState, useCallback } from 'react';
import { SessionAggregate, SessionExecutionMode, SessionReasoningEffort, SessionProfile } from '@domain/session/SessionAggregate';
import { SubmitTurnUseCase } from '../use-cases/SubmitTurnUseCase';
import { IGatewayTransportPort } from '../ports/IGatewayTransportPort';

export function useSessionStore(gateway: IGatewayTransportPort) {
  const [session, setSession] = useState<SessionAggregate>(() =>
    SessionAggregate.createNew(`sess-${Date.now()}`),
  );

  const submitPrompt = useCallback(
    async (prompt: string) => {
      const useCase = new SubmitTurnUseCase(gateway);
      await useCase.execute(session, prompt, (updated) => setSession(updated));
    },
    [session, gateway],
  );

  const setMode = useCallback((mode: SessionExecutionMode) => {
    setSession((s) => s.withSettings(mode));
  }, []);

  const setEffort = useCallback((effort: SessionReasoningEffort) => {
    setSession((s) => s.withSettings(undefined, effort));
  }, []);

  const setProfile = useCallback((profile: SessionProfile) => {
    setSession((s) => s.withSettings(undefined, undefined, profile));
  }, []);

  const startNewSession = useCallback(() => {
    setSession(SessionAggregate.createNew(`sess-${Date.now()}`));
  }, []);

  return {
    session,
    submitPrompt,
    setMode,
    setEffort,
    setProfile,
    startNewSession,
    isStreaming: session.isStreaming,
  };
}
