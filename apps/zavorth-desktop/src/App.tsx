import React, { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/presentation/shell/WorkspaceShell';
import { FeatureFlagsPanel } from '@/core/gateway';

export const App: React.FC = () => {
  const [showFeatureFlags, setShowFeatureFlags] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key === 'F') {
        event.preventDefault();
        setShowFeatureFlags((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <WorkspaceShell />
      <FeatureFlagsPanel isOpen={showFeatureFlags} onClose={() => setShowFeatureFlags(false)} />
    </>
  );
};

export default App;