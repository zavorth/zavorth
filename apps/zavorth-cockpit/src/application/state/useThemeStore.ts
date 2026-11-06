import { useState, useCallback, useEffect } from 'react';
import { ThemeId, IThemeEnginePort } from '../ports/IThemeEnginePort';
import { ChangeThemeUseCase } from '../use-cases/ChangeThemeUseCase';

export function useThemeStore(themeEngine: IThemeEnginePort) {
  const [activeTheme, setActiveTheme] = useState<ThemeId>(() => themeEngine.getActiveTheme());

  useEffect(() => {
    themeEngine.applyTheme(activeTheme);
  }, [activeTheme, themeEngine]);

  const setTheme = useCallback(
    (nextTheme: ThemeId) => {
      const useCase = new ChangeThemeUseCase(themeEngine);
      useCase.execute(nextTheme);
      setActiveTheme(nextTheme);
    },
    [themeEngine],
  );

  return {
    activeTheme,
    setTheme,
  };
}
