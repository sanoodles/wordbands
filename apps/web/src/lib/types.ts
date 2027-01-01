// Shared API shapes — importable from both server (lib/bands) and client.

/**
 * Which way to split the vocabulary into bands. `freq` and `cefr` are rank windows;
 * `defining` is a property of the word rather than of its rank.
 */
export type BandView = "freq" | "cefr" | "defining";

export function isView(v: string): v is BandView {
  return v === "freq" || v === "cefr" || v === "defining";
}

/** A band a word belongs to, as shown on the word card and browser tabs. */
export interface BandRef {
  key: string;
  label: string;
}

/** Where a word sits in a language: its CEFR band, and the rank that put it there. */
export interface WordLevel extends BandRef {
  /** 1-based frequency rank (1 = most frequent). */
  rank: number;
}

/** One dictionary entry of a word: its part of speech, and its leading senses in English. */
export interface Definition {
  pos: string;
  text: string;
}

/** A single word's placement: its frequency rank and both band labelings. */
export interface WordBands {
  word: string;
  /**
   * The spellings to translate. Usually one. German "Essen" (food) and "essen" (to eat) share
   * an entry, so it has both, the more frequent first.
   */
  forms: string[];
  /** 1-based frequency rank (1 = most frequent). */
  rank: number;
  freq: BandRef;
  cefr: BandRef;
  /** Absent in a language with no defining levels. */
  defining?: BandRef;
  /** The word's meanings in English, in a language whose card shows them for a translation. */
  definitions?: Definition[];
  /**
   * The word that was asked for, if the answer is another: "branched" for "branch". Absent if
   * the word was found as typed. The card uses it to say so.
   */
  from?: string;
  /**
   * Set when the answer is `from` with its stand-ins written as the letters they stand for
   * ("Straße" for "strasse"), not its base word.
   */
  respelt?: true;
}

/** One band with its size — the browser's tabs/rail for a view. */
export interface BandSummary {
  key: string;
  label: string;
  /** Spelled out, where the visible label is an abbreviation ("D1"). Absent otherwise. */
  name?: string;
  /** Number of words in the band. */
  count: number;
}

/** A band's word list, in frequency order (most frequent first). */
export interface Band {
  key: string;
  label: string;
  words: string[];
}
