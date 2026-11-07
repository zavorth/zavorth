import { useState, useEffect, useCallback, useMemo } from 'react';
import { MessageTurn } from '../../domain/conversation/MessageTurn';
import { SessionDirectory, SessionItem } from '../../domain/conversation/SessionDirectory';
import { ModelCatalog, ModelOption } from '../../domain/provider/ModelCatalog';
import { IConversationTransportPort } from '../ports/IConversationTransportPort';

export function useConversationStore(adapter: IConversationTransportPort) {
  const [activeSessionId, setActiveSessionId] = useState<string>(
    'sharp-crab-dd18d3ad5b6948c98e9c46e318de6829',
  );
  const [activeSessionTitle, setActiveSessionTitle] = useState<string>('sharp-crab');
  const [turns, setTurns] = useState<readonly MessageTurn[]>([]);
  const [directory, setDirectory] = useState<SessionDirectory>(SessionDirectory.createDefault());
  const [selectedModel, setSelectedModel] = useState<ModelOption>(ModelCatalog.getDefaultModel());
  const [securityClearance, setSecurityClearance] = useState<string>('Acesso total');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [isModelConfigModalOpen, setIsModelConfigModalOpen] = useState<boolean>(false);
  const [streamingContent, setStreamingContent] = useState<string>('');

  // Initial load
  useEffect(() => {
    let isCancelled = false;
    async function load() {
      const dir = await adapter.listSessions();
      if (!isCancelled) {
        setDirectory(dir);
      }
      const loadedTurns = await adapter.loadSessionTurns(activeSessionId);
      if (!isCancelled) {
        setTurns(loadedTurns);
      }
    }
    void load();
    return () => {
      isCancelled = true;
    };
  }, [adapter, activeSessionId]);

  const switchSession = useCallback(
    async (sessionId: string, title?: string) => {
      setActiveSessionId(sessionId);
      if (title) {
        setActiveSessionTitle(title);
      }
      const loadedTurns = await adapter.loadSessionTurns(sessionId);
      setTurns(loadedTurns);
    },
    [adapter],
  );

  const createNewSession = useCallback(async () => {
    const generatedSuffix = Math.random().toString(36).substring(2, 8);
    const newId = `session-${generatedSuffix}-${Date.now().toString(36)}`;
    const newTitle = `agent-task-${generatedSuffix}`;
    const newSessionItem: SessionItem = {
      id: newId,
      title: newTitle,
      subtitle: 'New Session',
      group: 'OUTRAS',
      updatedAt: Date.now(),
    };

    const updatedDir = directory.withNewSession(newSessionItem);
    setDirectory(updatedDir);
    await switchSession(newId, newTitle);
  }, [directory, switchSession]);

  const submitPrompt = useCallback(
    async (prompt: string) => {
      if (!prompt.trim() || isStreaming) return;

      const userTurn = new MessageTurn({
        id: `turn_${Date.now()}_user`,
        role: 'user',
        content: prompt.trim(),
        timestamp: Date.now(),
        status: 'completed',
        senderLabel: 'G',
      });

      const pendingAssistantTurn = new MessageTurn({
        id: `turn_${Date.now() + 1}_assistant`,
        role: 'assistant',
        content: '',
        timestamp: Date.now() + 1,
        status: 'streaming',
        modeBadge: 'Deep research',
      });

      setTurns((prev) => [...prev, userTurn, pendingAssistantTurn]);
      setIsStreaming(true);
      setStreamingContent('');

      try {
        const finalTurn = await adapter.submitTurn(
          {
            sessionId: activeSessionId,
            prompt: prompt.trim(),
            modelId: selectedModel.id,
            securityClearance,
          },
          (chunk) => {
            setStreamingContent((prev) => prev + chunk);
          },
        );

        setTurns((prev) =>
          prev.map((t) => (t.id === pendingAssistantTurn.id ? finalTurn : t)),
        );
      } catch (err) {
        const errorTurn = pendingAssistantTurn.withError(
          err instanceof Error ? err.message : 'Falha na comunicação com o agente',
        );
        setTurns((prev) =>
          prev.map((t) => (t.id === pendingAssistantTurn.id ? errorTurn : t)),
        );
      } finally {
        setIsStreaming(false);
        setStreamingContent('');
      }
    },
    [adapter, activeSessionId, selectedModel.id, securityClearance, isStreaming],
  );

  const retryLastTurn = useCallback(async () => {
    const lastUserTurn = [...turns].reverse().find((t) => t.role === 'user');
    if (!lastUserTurn) return;
    // Remove last assistant error turn if exists
    setTurns((prev) => {
      const lastIndex = prev.length - 1;
      if (lastIndex >= 0 && prev[lastIndex]?.role === 'assistant') {
        return prev.slice(0, lastIndex);
      }
      return prev;
    });
    await submitPrompt(lastUserTurn.content);
  }, [turns, submitPrompt]);

  const toggleGroupCollapse = useCallback((groupKey: string) => {
    setDirectory((prev) => prev.toggleGroupCollapse(groupKey));
  }, []);

  const openModelConfigModal = useCallback(() => {
    setIsModelConfigModalOpen(true);
  }, []);

  const closeModelConfigModal = useCallback(() => {
    setIsModelConfigModalOpen(false);
  }, []);

  const saveModelAccount = useCallback(
    async (apiKey: string) => {
      await adapter.configureModelAccount(selectedModel.id, apiKey);
      setIsModelConfigModalOpen(false);
      // Automatically retry last turn once model is configured
      await retryLastTurn();
    },
    [adapter, selectedModel.id, retryLastTurn],
  );

  return useMemo(
    () => ({
      activeSessionId,
      activeSessionTitle,
      turns,
      directory,
      selectedModel,
      securityClearance,
      isStreaming,
      streamingContent,
      isModelConfigModalOpen,
      switchSession,
      createNewSession,
      submitPrompt,
      retryLastTurn,
      setSelectedModel,
      setSecurityClearance,
      toggleGroupCollapse,
      openModelConfigModal,
      closeModelConfigModal,
      saveModelAccount,
    }),
    [
      activeSessionId,
      activeSessionTitle,
      turns,
      directory,
      selectedModel,
      securityClearance,
      isStreaming,
      streamingContent,
      isModelConfigModalOpen,
      switchSession,
      createNewSession,
      submitPrompt,
      retryLastTurn,
      toggleGroupCollapse,
      openModelConfigModal,
      closeModelConfigModal,
      saveModelAccount,
    ],
  );
}
