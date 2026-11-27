export interface ImeAwareKeyEvent {
  readonly key: string;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
  readonly nativeEvent?: {
    readonly isComposing?: boolean;
    readonly keyCode?: number;
  };
}

export function isImeComposing(keyboardEvent: ImeAwareKeyEvent): boolean {
  const nativeData = keyboardEvent.nativeEvent ?? keyboardEvent;
  return (
    Boolean(nativeData.isComposing || keyboardEvent.isComposing) ||
    nativeData.keyCode === 229 ||
    keyboardEvent.keyCode === 229
  );
}

export function isSubmitEnter(keyboardEvent: ImeAwareKeyEvent): boolean {
  return keyboardEvent.key === 'Enter' && !isImeComposing(keyboardEvent);
}
