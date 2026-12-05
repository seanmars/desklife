export type OptionFieldType =
  | "color"
  | "range"
  | "boolean"
  | "text"
  | "textarea"
  | "select";

export interface OptionFieldChoice {
  label: string;
  value: string;
}

export interface OptionFieldSchema {
  key: string;
  label: string;
  type: OptionFieldType;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: OptionFieldChoice[];
  placeholder?: string;
}
