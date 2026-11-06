import { IThemeEnginePort, ThemeId } from '../ports/IThemeEnginePort';

export class ChangeThemeUseCase {
  public constructor(private readonly themeEngine: IThemeEnginePort) {}

  public execute(theme: ThemeId): void {
    this.themeEngine.applyTheme(theme);
  }

  public current(): ThemeId {
    return this.themeEngine.getActiveTheme();
  }
}
