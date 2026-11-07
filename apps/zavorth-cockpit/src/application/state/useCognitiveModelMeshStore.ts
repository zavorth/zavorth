import { useState, useCallback } from 'react';
import { CognitiveModelMesh } from '../../domain/provider/CognitiveModelMesh';

export function useCognitiveModelMeshStore() {
  const [mesh] = useState(() => new CognitiveModelMesh());
  const [revision, setRevision] = useState(0);

  const trigger = useCallback(() => setRevision((r) => r + 1), []);

  const setActiveModel = useCallback(
    (modelId: string) => {
      mesh.setActiveModel(modelId);
      trigger();
    },
    [mesh, trigger],
  );

  const setFallbackModel = useCallback(
    (modelId: string) => {
      mesh.setFallbackModel(modelId);
      trigger();
    },
    [mesh, trigger],
  );

  return {
    revision,
    mesh,
    state: mesh.state,
    models: mesh.state.models,
    vault: mesh.state.vault,
    activeModel: mesh.activeModel,
    fallbackModel: mesh.fallbackModel,
    setActiveModel,
    setFallbackModel,
  };
}

export type CognitiveModelMeshStore = ReturnType<typeof useCognitiveModelMeshStore>;
