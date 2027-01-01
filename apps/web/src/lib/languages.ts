// The source languages whose vocabulary the app bands — the axis a learner picks from.
// Distinct from the target language, which a word is translated into on the word card.
// Shared by the server (lib/bands) and the client UI.

export const SOURCE_LANGS = ["en", "es", "fr", "de", "pt", "it", "la"] as const;
export type SourceLang = (typeof SOURCE_LANGS)[number];

/**
 * The languages with defining levels. Latin has none, because the levels need a dictionary that
 * explains Latin in Latin.
 * @spec BAND-11
 */
export type DefiningLang = Exclude<SourceLang, "la">;
export const hasDefining = (source: SourceLang): source is DefiningLang => source !== "la";

/**
 * Whether the word card shows English definitions instead of translations. Google often
 * translates Latin wrongly: `saepe`, often, becomes "fence".
 * @spec WIKT-8
 */
export const hasDefinitions = (source: SourceLang) => source === "la";

/**
 * The language a word is translated into: any language that Google takes. `isSourceLang` says
 * whether we also index it, which the CEFR levels and the swap need.
 */
export type TargetLang = string;

export const DEFAULT_SOURCE: SourceLang = "en";

/**
 * How many defining levels each language has, for the glossary, which has no data to count them
 * in. `bands.test.ts` compares this with the data.
 *
 * The counts differ because a dictionary with longer definitions peels further. With one count
 * for all, levels would be merged or split, and a level would not be one round of the peel.
 * @spec BAND-11, BAND-15
 */
export const DEFINING_LEVEL_COUNT: Record<DefiningLang, number> = {
  pt: 7,
  it: 7,
  fr: 14,
  es: 11,
  de: 5,
  en: 20,
};

/** A word's defining level from its one-character code: a base-36 digit, or "-" for none. */
export const definingLevel = (c: string): number | null => (c === "-" ? null : parseInt(c, 36));

/**
 * An A1 word at the bottom level of each language, named by the caption. French and English have
 * no A1 greeting at that level.
 */
export const DEFINING_EXAMPLE: Record<DefiningLang, string> = {
  pt: "olá",
  it: "ciao",
  fr: "demain",
  es: "hola",
  de: "hallo",
  en: "tomorrow",
};

export function isSourceLang(v: string): v is SourceLang {
  return (SOURCE_LANGS as readonly string[]).includes(v);
}

export interface SourceLangMeta {
  /** Name in the language's own tongue, for the picker. */
  name: string;
  /** Where its frequency ranking comes from, credited beneath the browser. */
  corpus: { name: string; url: string };
}

const SUBTLEX_US = {
  name: "SUBTLEX-US",
  url: "https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus",
};
// OpenSubtitles-derived frequency lists (hermitdave/FrequencyWords, 2018).
const opensubs = (path: string) => ({
  name: "OpenSubtitles frequencies",
  url: `https://github.com/hermitdave/FrequencyWords/tree/master/content/2018/${path}`,
});

export const SOURCE_LANG_META: Record<SourceLang, SourceLangMeta> = {
  en: { name: "English", corpus: SUBTLEX_US },
  es: { name: "Español", corpus: opensubs("es") },
  fr: { name: "Français", corpus: opensubs("fr") },
  de: { name: "Deutsch", corpus: opensubs("de") },
  pt: { name: "Português", corpus: opensubs("pt") },
  it: { name: "Italiano", corpus: opensubs("it") },
  la: { name: "Latina", corpus: { name: "LatinISE corpus", url: "http://hdl.handle.net/11372/LRT-6140" } },
};

/** A Latin word's section of its page in the English Wiktionary. */
export const latinEntryHref = (word: string) =>
  `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}#Latin`;

// The Nuovo De Mauro keys its pages without diacritics: "caffè" is /parola/caffe.
const bare = (w: string) => w.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/**
 * The address of a word's etymology, in a dictionary of its own language. Latin's is in
 * English.
 * @spec ETYM-2, ETYM-3
 */
const ETYMOLOGY: Record<SourceLang, (word: string) => string> = {
  en: (w) => `https://www.etymonline.com/word/${encodeURIComponent(w)}`,
  // The entry, not Pfeifer's own page: a compound he lacks still shows its parts there. The
  // capital stays, because `essen` and `Essen` are two entries.
  de: (w) => `https://www.dwds.de/wb/${encodeURIComponent(w)}#etymwb-1`,
  fr: (w) => `https://www.cnrtl.fr/etymologie/${encodeURIComponent(w)}`,
  // Lowercase, because the page is case-sensitive: `Dios` has no entry, and `dios` has one.
  es: (w) => `https://dle.rae.es/${encodeURIComponent(w.toLowerCase())}`,
  it: (w) => `https://dizionario.internazionale.it/parola/${encodeURIComponent(bare(w))}`,
  pt: (w) => `https://dicionario.priberam.org/${encodeURIComponent(w)}`,
  la: (w) => latinEntryHref(w),
};

export const etymologyHref = (word: string, source: SourceLang) => ETYMOLOGY[source](word);
/** The language that dictionary is written in. */
export const etymologyLang = (source: SourceLang) => (source === "la" ? "en" : source);

/**
 * The card shows Wiktionary's line between any two of these languages. `bands.test.ts` checks
 * that `bands` has the data for each direction.
 * @spec WIKT-1
 */
export const WIKTIONARY_LANGS: readonly SourceLang[] = ["es", "de", "fr", "it", "pt"];

export const hasWiktionary = (source: SourceLang, target: TargetLang) =>
  source !== target &&
  WIKTIONARY_LANGS.includes(source) &&
  (WIKTIONARY_LANGS as readonly string[]).includes(target);

/**
 * Whether Wiktionary's line shows only if Google's has nothing: between English and one of
 * `WIKTIONARY_LANGS`, and from any source into Latin.
 * @spec WIKT-6
 */
export const hasWiktionaryFallback = (source: SourceLang, target: TargetLang) =>
  (source === "en" && (WIKTIONARY_LANGS as readonly string[]).includes(target)) ||
  (target === "en" && WIKTIONARY_LANGS.includes(source)) ||
  (target === "la" && source !== "la");

/** A page of the source language's own Wiktionary. Titles are case-sensitive there. */
export const wiktionaryHref = (title: string, source: SourceLang) =>
  `https://${source}.wiktionary.org/wiki/${encodeURIComponent(title)}`;

/**
 * A typed word, spelled as the lists spell it: composed letters and a straight apostrophe,
 * because phones type `’`. Latin also loses its length marks, and its ligatures and `j` are
 * respelled: `vīta` -> `vita`, `cælum` -> `caelum`, `jam` -> `iam`.
 * @spec BAND-19, BAND-23
 */
export function asListed(s: string, source: SourceLang): string {
  const typed = s.normalize("NFC").replaceAll("’", "'");
  if (source !== "la") return typed;
  return typed.normalize("NFD").replace(/\p{M}/gu, "")
    .replaceAll("æ", "ae").replaceAll("Æ", "Ae").replaceAll("œ", "oe").replaceAll("Œ", "Oe")
    .replaceAll("j", "i").replaceAll("J", "I");
}

/**
 * Letters that some keyboards lack, and what people type instead: German `ue` for `ü` and `ss`
 * for `ß`, Italian `perche'` for `perché`, French `oe` for `œ`. Many Latin editions print `u`
 * for `v`.
 *
 * Italians write the apostrophe only for a last letter. The table also allows it inside a word, as
 * in `e'lite`, because nobody types that and a rule about position would complicate the table.
 * @spec BAND-18, BAND-20, BAND-21, BAND-23, FORM-7
 */
export const STAND_INS: Partial<Record<SourceLang, Readonly<Record<string, string>>>> = {
  de: { ä: "ae", ö: "oe", ü: "ue", ß: "ss" },
  it: { à: "a'", è: "e'", é: "e'", ì: "i'", ò: "o'", ù: "u'" },
  fr: { œ: "oe", æ: "ae" },
  la: { v: "u" },
};

/** The word with each letter that has a stand-in written as the stand-in: "grüße" -> "gruesse". */
export function spellOut(source: SourceLang, word: string): string {
  const standIns = STAND_INS[source];
  if (!standIns) return word;
  let out = "";
  for (const ch of word) out += standIns[ch] ?? ch;
  return out;
}

/** The letters `word` holds where `typed` wrote their stand-ins: "ü" and "ß" for "gruessen". */
export function lettersStoodIn(source: SourceLang, word: string, typed: string): string[] {
  const count = (s: string, ch: string) => [...s.toLowerCase()].filter((c) => c === ch).length;
  return Object.keys(STAND_INS[source] ?? {}).filter((ch) => count(word, ch) > count(typed, ch));
}

/** A language's name in English. `SOURCE_LANG_META.name` is its name in the language itself. */
export function englishName(code: string): string {
  const fallback = isSourceLang(code) ? SOURCE_LANG_META[code].name : code;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? fallback;
  } catch {
    return fallback;
  }
}
