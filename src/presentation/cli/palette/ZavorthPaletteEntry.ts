export type ZavorthPaletteEntry = {
  id: string;
  command: string;
  title: string;
  description?: string;
  category: string;
  keywords: string[];
  suggested?: boolean;
  invoke: () => Promise<void> | void;
};

export type ZavorthPaletteCategory = {
  name: string;
  entries: ZavorthPaletteEntry[];
};

export type ZavorthPaletteQueryResult = {
  entry: ZavorthPaletteEntry;
  score: number;
};
