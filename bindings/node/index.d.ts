import type { Language } from "tree-sitter";

type BashLanguage = Language & {
  HIGHLIGHTS_QUERY: string;
};

export declare const bash: BashLanguage;
