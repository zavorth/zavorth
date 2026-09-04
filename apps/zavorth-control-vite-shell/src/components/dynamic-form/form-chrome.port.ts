export interface FormChrome {
  wrapGroup(title: string, body: string): string;
  wrapField(label: string, control: string, hint: string, required: boolean): string;
}
