import type { ControlUiComponents as UIComponentsContract } from "zavorth/plugin-sdk/control-ui";

export type BaseSelectPickerOptionItem = Parameters<UIComponentsContract["mountSelectPicker"]>[1]["options"][number];

export interface SovereignWorkboardOptionFacet<OptionToken extends string = string>
  extends BaseSelectPickerOptionItem {
  readonly value: OptionToken;
  readonly icon?: string;
  readonly color?: string;
  readonly boardId?: string;
}
