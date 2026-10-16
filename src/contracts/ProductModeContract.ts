export type ZavorthProductMode = 'chat' | 'assistant' | 'builder' | 'operator';
export type ZavorthProfile = 'core' | 'ops' | 'full';

export type ZavorthProductModeSnapshot = {
  id: ZavorthProductMode;
  label: string;
  summary: string;
  description: string;
  defaultRuntimeProfile: ZavorthProfile;
  runtimeProfile: ZavorthProfile;
  profileAligned: boolean;
  visibleSurfaces: string[];
  hiddenByDefault: string[];
  escalationTargets: ZavorthProductMode[];
  commands: {
    show: string;
    set: string;
    cliStatus: string;
    cliSet: string;
  };
};
