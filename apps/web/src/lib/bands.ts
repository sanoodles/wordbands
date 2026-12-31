import "server-only";
import type { Band, BandSummary, BandView, Definition, WordBands, WordLevel } from "@/lib/types";
import { asListed, definingLevel, isSourceLang, spellOut, STAND_INS, type DefiningLang, type SourceLang } from "@/lib/languages";
// The per-language wordbands artifacts (built by scripts/build-bands.ts). Imported
// directly so Next bundles them into the API functions — each file is small.
import en from "../../data/wordbands.en.json";
import es from "../../data/wordbands.es.json";
import fr from "../../data/wordbands.fr.json";
import de from "../../data/wordbands.de.json";
import pt from "../../data/wordbands.pt.json";
// The defining levels, each keyed positionally against its language's `ranked`. Built outside
// this repo from a Wiktionary extract; see the defining-vocabulary spike.
import definingPt from "../../data/defining.pt.json";
import definingIt from "../../data/defining.it.json";
import definingFr from "../../data/defining.fr.json";
import definingEs from "../../data/defining.es.json";
import definingDe from "../../data/defining.de.json";
import definingEn from "../../data/defining.en.json";
import it from "../../data/wordbands.it.json";
// Latin's, built by scripts/build-latin.ts.
import la from "../../data/wordbands.la.json";

export { isSourceLang } from "@/lib/languages";

interface BandDef {
  key: string;
  label: string;
  /** Inclusive 1-based rank range; `max: null` = open-ended top band. */
  min: number;
  max: number | null;
}

interface DefiningBand {
  key: string;
  label: string;
  name: string;
}

/**
 * D1 to Dn plus the words the dictionary graph never placed, where n is however many levels
 * the language's dictionary peels into. Unlike `freq` and `cefr` this is not a rank window —
 * a level is a property of the word, so a band here is a set. D1 is the core the dictionary
 * explains everything else with; Dn is never used to define a word outside Dn. `none` is not
 * a level, it is the absence of one, and in Portuguese it is a fifth of the list.
 * @spec BAND-15
 */
// `name` spells the tab out (WCAG 3.1.4): the defining tabs fit only as abbreviations, and
// the glossary under the credits carries the expansion for everyone else.
function definingBands(levelCount: number): Map<string, DefiningBand> {
  const bands: DefiningBand[] = Array.from({ length: levelCount }, (_, i) => ({
    key: `D${i + 1}`,
    label: `D${i + 1}`,
    name: `Defining level ${i + 1}`,
  }));
  bands.push({ key: "none", label: "No level", name: "No defining level" });
  return new Map(bands.map((b) => [b.key, b]));
}

const definingKey = (c: string) => {
  const level = definingLevel(c);
  return level === null ? "none" : `D${level}`;
};

interface DefiningData {
  /** One char per ranked word: its level as a base-36 digit, "-" for a word with no level. */
  levels: string;
  /** How many levels the dictionary peels into, the deepest level found in `levels`. */
  levelCount: number;
  /** D1 to Dn, then `none`, in tab order. */
  bands: Map<string, DefiningBand>;
  /** Band key -> `ranked` indices, frequency order. */
  byKey: Map<string, number[]>;
}

/**
 * A rebuild of `wordbands.pt.json` that changed the ranking would slide every level onto
 * the wrong word, silently. The length is the free half of the guard and runs here;
 * `artifacts.test.ts` carries the digest, which is the half that actually proves identity.
 */
function loadDefining(ranked: string[], raw: { count: number; levels: string }): DefiningData {
  if (raw.count !== ranked.length || raw.levels.length !== ranked.length) {
    throw new Error(`defining artifact holds ${raw.count} words against ${ranked.length} ranked`);
  }
  const byKey = new Map<string, number[]>();
  let levelCount = 0;
  // Filled in frequency order, so each band's words come out ranked without a sort.
  ranked.forEach((_, i) => {
    const c = raw.levels[i]!;
    levelCount = Math.max(levelCount, definingLevel(c) ?? 0);
    const k = definingKey(c);
    const b = byKey.get(k);
    if (b) b.push(i);
    else byKey.set(k, [i]);
  });
  return { levels: raw.levels, levelCount, bands: definingBands(levelCount), byKey };
}

interface LangData {
  ranked: string[];
  freqBands: BandDef[];
  cefrBands: BandDef[];
  /** lowercased word -> 1-based frequency rank, built once per process. */
  rankOf: Map<string, number>;
  /** lowercased key -> both casings of a case-homograph ("essen" -> ["Essen","essen"]). */
  variants: Record<string, string[]>;
  /** 1- and 2-char prefix, lowercased and folded -> `ranked` indices, frequency order. */
  byPrefix: Map<string, number[]>;
  /** A word with a letter that has a stand-in, keyed on the stand-ins ("gruessen" -> "grüßen"). */
  spelled: Map<string, string>;
  /** Null in a language with no defining levels. */
  defining: DefiningData | null;
}

// Takes the diacritics off: "córdoba" -> "cordoba".
const fold = (s: string) => (/\P{ASCII}/u.test(s) ? s.normalize("NFD").replace(/\p{M}/gu, "") : s);

// `ranked` may carry display casing (e.g. German "Wasser"); lookups key on lowercase.
function load(
  data: {
    ranked: string[];
    variants?: Record<string, string[]>;
    freqBands: BandDef[];
    cefrBands: BandDef[];
  },
  defining: { count: number; levels: string } | null,
  source: SourceLang,
): LangData {
  const rankOf = new Map<string, number>();
  const byPrefix = new Map<string, number[]>();
  const spelled = new Map<string, string>();
  const bucket = (key: string, i: number) => {
    const b = byPrefix.get(key);
    if (b) b.push(i);
    else byPrefix.set(key, [i]);
  };
  data.ranked.forEach((w, i) => {
    const l = w.toLowerCase();
    rankOf.set(l, i + 1);
    const out = spellOut(source, l);
    // First wins, and the list runs in frequency order: `überschuss` before `überschuß`.
    if (out !== l && !spelled.has(out)) spelled.set(out, l);
    const key = fold(l.slice(0, 2));
    // Filled in frequency order, so a bucket already ranks its own candidates.
    bucket(key.slice(0, 1), i);
    if (key.length > 1) bucket(key, i);
    // A word that opens on a stand-in's letter is filed under the stand-in too:
    // `Ärger` folds to `ar`, and `aerger` asks the `ae` bucket. `œ` does not fold at all,
    // so `œil` needs the one-letter bucket `o` as well.
    const outKey = fold(out.slice(0, 2));
    if (outKey[0] !== key[0]) bucket(outKey.slice(0, 1), i);
    if (outKey.length > 1 && outKey !== key) bucket(outKey, i);
  });
  return {
    ranked: data.ranked,
    freqBands: data.freqBands,
    cefrBands: data.cefrBands,
    rankOf,
    variants: data.variants ?? {},
    byPrefix,
    spelled,
    defining: defining && loadDefining(data.ranked, defining),
  };
}

const REGISTRY: Record<SourceLang, LangData> = {
  en: load(en, definingEn, "en"),
  es: load(es, definingEs, "es"),
  fr: load(fr, definingFr, "fr"),
  de: load(de, definingDe, "de"),
  pt: load(pt, definingPt, "pt"),
  it: load(it, definingIt, "it"),
  la: load(la, null, "la"),
};

// Rank-window views only. Every `defining` caller branches before reaching this.
const defsFor = (d: LangData, view: BandView) => (view === "cefr" ? d.cefrBands : d.freqBands);
const bandAtRank = (defs: BandDef[], rank: number) =>
  defs.find((b) => rank >= b.min && (b.max === null || rank <= b.max));
const lastRank = (d: LangData, b: BandDef) =>
  b.max === null ? d.ranked.length : Math.min(b.max, d.ranked.length);

export function isView(v: string): v is BandView {
  return v === "freq" || v === "cefr" || v === "defining";
}

// @spec BAND-3, BAND-5, BAND-6
export function getWord(source: SourceLang, word: string): WordBands | null {
  const d = REGISTRY[source];
  const rank = d.rankOf.get(word.toLowerCase());
  if (rank === undefined) return null;
  const freq = bandAtRank(d.freqBands, rank)!;
  const cefr = bandAtRank(d.cefrBands, rank)!;
  const display = d.ranked[rank - 1]!;
  return {
    // Show the corpus's display casing ("Wasser"), not the caller's lowercased query.
    word: display,
    // Case-homographs carry both casings so the card can translate each; else just the word.
    forms: d.variants[display.toLowerCase()] ?? [display],
    rank,
    freq: { key: freq.key, label: freq.label },
    cefr: { key: cefr.key, label: cefr.label },
    // Every word lands in a band, `none` included, so the browser always has a tab to open.
    ...(d.defining && {
      defining: { ...d.defining.bands.get(definingKey(d.defining.levels[rank - 1]!))! },
    }),
  };
}

// The form -> base word maps, one per language. Imported dynamically rather than with the
// artifacts above: together they are several times their size, and they are read only when
// an exact lookup has already missed. A static import would parse them all at module load,
// on every route, to answer a question most requests never ask. The specifiers are literal
// so the bundler still traces each file into the deployment.
const FORMS: Record<SourceLang, () => Promise<{ default: Record<string, string> }>> = {
  en: () => import("../../data/forms.en.json"),
  es: () => import("../../data/forms.es.json"),
  fr: () => import("../../data/forms.fr.json"),
  de: () => import("../../data/forms.de.json"),
  pt: () => import("../../data/forms.pt.json"),
  it: () => import("../../data/forms.it.json"),
  la: () => import("../../data/forms.la.json"),
};
interface Forms {
  /** Form -> the indexed word it belongs to. */
  base: Map<string, string>;
  /** A form with a letter that has a stand-in, keyed on the stand-ins -> the indexed word it belongs to. */
  spelled: Map<string, string>;
}
const formsCache = new Map<SourceLang, Forms>();

async function formsOf(source: SourceLang): Promise<Forms> {
  let forms = formsCache.get(source);
  if (!forms) {
    // A Map, not the parsed object it arrives as: this is the one lookup keyed directly
    // on caller input, and a plain object answers "__proto__" and "constructor" with
    // inherited members that the caller would then take for a word.
    const base = new Map(Object.entries((await FORMS[source]()).default));
    const spelled = new Map<string, string>();
    const rank = (w: string) => REGISTRY[source].rankOf.get(w) ?? Infinity;
    for (const [form, word] of base) {
      const out = spellOut(source, form);
      if (out === form) continue;
      // The more frequent word wins: `floesse` is `flösse`, of `fließen`, before `flöße`.
      const had = spelled.get(out);
      if (had === undefined || rank(word) < rank(had)) spelled.set(out, word);
    }
    forms = { base, spelled };
    formsCache.set(source, forms);
  }
  return forms;
}

/**
 * The indexed word an inflected form belongs to, or null. The build merges every
 * inflection onto its lemma, so "branched" and "jede" are not entries of their own though
 * the build knew all along that they are "branch" and "jeder".
 * @spec FORM-4
 */
export async function resolveForm(source: SourceLang, word: string): Promise<string | null> {
  return (await formsOf(source)).base.get(word.toLowerCase()) ?? null;
}

/** The word a missed lookup answers with, and whether it is the typed word with its stand-ins resolved. */
export interface Resolved {
  word: string;
  respelt: boolean;
}

/**
 * What a word that is not an entry as typed answers with: the word its form belongs to, or
 * the word its stand-ins reach, as `ss` for `ß`. When both answer, the more frequent word wins.
 * `busse` is a form of `Bus`, and its stand-in reaches `Buße`, so buses win. `massen` is a
 * form of `Masse`, and its stand-in reaches `Maßen`.
 * @spec FORM-4, FORM-7
 */
export async function resolveMiss(source: SourceLang, word: string): Promise<Resolved | null> {
  const d = REGISTRY[source];
  const asked = word.toLowerCase();
  const forms = await formsOf(source);
  const form = forms.base.get(asked);
  // Spelled out first, so a word typed partly with the letters still meets its key: `grüsse`.
  const key = spellOut(source, asked);
  const entry = d.spelled.get(key);
  const viaForm = forms.spelled.get(key);
  const respelt: Resolved | null = entry
    ? { word: entry, respelt: true }
    : viaForm
      ? { word: viaForm, respelt: false }
      : null;
  const rank = (w: string) => d.rankOf.get(w.toLowerCase())!;
  if (form === undefined) return respelt;
  if (respelt && rank(respelt.word) < rank(form)) return respelt;
  return { word: form, respelt: false };
}

/**
 * A word's CEFR placement, keyed case-insensitively — what the word card's level badges
 * show. This is the one lookup taken against the *target* language, so the caller checks
 * `isSourceLang` first — only the indexed languages have levels. Unlike `getWord` it
 * is asked about a translated term, which is often a phrase or a word the language doesn't
 * have; a miss is ordinary, and simply goes unbadged.
 * @spec BAND-7, BAND-8
 */
export function getLevel(target: SourceLang, word: string): WordLevel | null {
  const d = REGISTRY[target];
  const rank = d.rankOf.get(asListed(word, target).toLowerCase());
  if (rank === undefined) return null;
  const b = bandAtRank(d.cefrBands, rank)!;
  return { key: b.key, label: b.label, rank };
}

/**
 * Each term's CEFR level in the language it is written in, keyed by the term as given. A
 * learner tells the alternatives apart by it, since neither source orders them by
 * difficulty. A phrase, or a word the list lacks, is simply absent.
 * @spec BAND-9
 */
export function levelsOf(target: string, terms: readonly string[]): Record<string, WordLevel> {
  // Levels come off the indexed word lists, so the target must be a source language too.
  if (!isSourceLang(target)) return {};
  // A Map, because `in` on an object is true for every Object.prototype key.
  const levels = new Map<string, WordLevel>();
  for (const term of terms) {
    if (!term || levels.has(term)) continue;
    const level = getLevel(target, term);
    if (level) levels.set(term, level);
  }
  return Object.fromEntries(levels);
}

// Wiktionary's English definitions of the Latin words. Dynamic for the reason the forms are.
let definitions: Map<string, Definition[]> | null = null;

/**
 * A Latin word's definitions in English, a line per entry of the word. None in any other language.
 * @spec WIKT-8
 */
export async function getDefinitions(source: SourceLang, word: string): Promise<Definition[] | undefined> {
  if (source !== "la") return undefined;
  definitions ??= new Map(
    Object.entries((await import("../../data/definitions.la.json")).default).map(([w, lines]) => [
      w,
      lines.map(([pos, text]) => ({ pos: pos!, text: text! })),
    ]),
  );
  return definitions.get(word.toLowerCase());
}

interface WiktionaryArtifact {
  terms: Record<string, string[]>;
  titles: Record<string, string | null>;
}

// Wiktionary's translations, one artifact per direction (built by
// scripts/build-wiktionary.ts). Dynamic for the reason the forms are: one route reads them,
// for one line of the word card, and one direction at a time.
const WIKTIONARY: Record<string, () => Promise<{ default: WiktionaryArtifact }>> = {
  "es-de": () => import("../../data/wiktionary.es-de.json"),
  "es-fr": () => import("../../data/wiktionary.es-fr.json"),
  "es-it": () => import("../../data/wiktionary.es-it.json"),
  "es-pt": () => import("../../data/wiktionary.es-pt.json"),
  "de-es": () => import("../../data/wiktionary.de-es.json"),
  "de-fr": () => import("../../data/wiktionary.de-fr.json"),
  "de-it": () => import("../../data/wiktionary.de-it.json"),
  "de-pt": () => import("../../data/wiktionary.de-pt.json"),
  "fr-es": () => import("../../data/wiktionary.fr-es.json"),
  "fr-de": () => import("../../data/wiktionary.fr-de.json"),
  "fr-it": () => import("../../data/wiktionary.fr-it.json"),
  "fr-pt": () => import("../../data/wiktionary.fr-pt.json"),
  "it-es": () => import("../../data/wiktionary.it-es.json"),
  "it-de": () => import("../../data/wiktionary.it-de.json"),
  "it-fr": () => import("../../data/wiktionary.it-fr.json"),
  "it-pt": () => import("../../data/wiktionary.it-pt.json"),
  "pt-es": () => import("../../data/wiktionary.pt-es.json"),
  "pt-de": () => import("../../data/wiktionary.pt-de.json"),
  "pt-fr": () => import("../../data/wiktionary.pt-fr.json"),
  "pt-it": () => import("../../data/wiktionary.pt-it.json"),
  // English's, which the card asks for only where Google's line has nothing.
  "es-en": () => import("../../data/wiktionary.es-en.json"),
  "de-en": () => import("../../data/wiktionary.de-en.json"),
  "fr-en": () => import("../../data/wiktionary.fr-en.json"),
  "it-en": () => import("../../data/wiktionary.it-en.json"),
  "pt-en": () => import("../../data/wiktionary.pt-en.json"),
  "en-es": () => import("../../data/wiktionary.en-es.json"),
  "en-de": () => import("../../data/wiktionary.en-de.json"),
  "en-fr": () => import("../../data/wiktionary.en-fr.json"),
  "en-it": () => import("../../data/wiktionary.en-it.json"),
  "en-pt": () => import("../../data/wiktionary.en-pt.json"),
  // Latin's, asked for on the same terms.
  "en-la": () => import("../../data/wiktionary.en-la.json"),
  "es-la": () => import("../../data/wiktionary.es-la.json"),
  "de-la": () => import("../../data/wiktionary.de-la.json"),
  "fr-la": () => import("../../data/wiktionary.fr-la.json"),
  "it-la": () => import("../../data/wiktionary.it-la.json"),
  "pt-la": () => import("../../data/wiktionary.pt-la.json"),
};
const wiktionaryCache = new Map<string, { terms: Map<string, string[]>; titles: Map<string, string | null> }>();

/** The pairs `getWiktionary` has data for, as `source-target`. */
export const WIKTIONARY_PAIRS = Object.keys(WIKTIONARY);

/**
 * Wiktionary's translations of a word into the target, with the title of the page they
 * link to — null where the source edition has no page for it. Null where the pair or the
 * word has no translations.
 * @spec WIKT-1, WIKT-5
 */
export async function getWiktionary(
  source: SourceLang,
  target: string,
  word: string,
): Promise<{ terms: string[]; title: string | null } | null> {
  const pair = `${source}-${target}`;
  if (!Object.hasOwn(WIKTIONARY, pair)) return null;
  let data = wiktionaryCache.get(pair);
  if (!data) {
    const { terms, titles } = (await WIKTIONARY[pair]!()).default;
    // Maps, for the reason `resolveForm` uses one: the key is caller input.
    data = { terms: new Map(Object.entries(terms)), titles: new Map(Object.entries(titles)) };
    wiktionaryCache.set(pair, data);
  }
  const key = word.toLowerCase();
  const terms = data.terms.get(key);
  if (!terms) return null;
  // Stored only where the page is not titled the way the list displays the word.
  const title = data.titles.has(key) ? data.titles.get(key)! : (getWord(source, key)?.word ?? key);
  return { terms, title };
}

/**
 * Everything the defining figure plots: the level of every ranked word, and the words
 * themselves so a point can name itself.
 *
 * This is the one place the whole ranking goes to the client — about 165KB gzipped — so it
 * is served on its own route and fetched only when the defining view is opened.
 * @spec BAND-13, BAND-15
 */
export function getDefiningPoints(
  source: DefiningLang,
): { levels: string; levelCount: number; words: string[] } {
  const d = REGISTRY[source];
  return { levels: d.defining!.levels, levelCount: d.defining!.levelCount, words: d.ranked };
}

/**
 * Every band of a view with its word count — the browser's tabs.
 * @spec BAND-4, BAND-12
 */
export function getBandSummary(source: SourceLang, view: BandView): BandSummary[] {
  const d = REGISTRY[source];
  if (view === "defining") {
    const def = d.defining;
    if (!def) return [];
    return [...def.bands.values()].map((b) => ({
      key: b.key,
      label: b.label,
      name: b.name,
      count: def.byKey.get(b.key)?.length ?? 0,
    })).filter((b) => b.count > 0);
  }
  return defsFor(d, view).map((b) => ({
    key: b.key,
    label: b.label,
    count: Math.max(0, lastRank(d, b) - b.min + 1),
  }));
}

/** One band's words, in frequency order. */
export function getBand(source: SourceLang, view: BandView, key: string): Band | null {
  const d = REGISTRY[source];
  if (view === "defining") {
    const idx = d.defining?.byKey.get(key);
    const def = d.defining?.bands.get(key);
    if (!idx || !def) return null;
    return { key: def.key, label: def.label, words: idx.map((i) => d.ranked[i]!) };
  }
  const b = defsFor(d, view).find((x) => x.key === key);
  if (!b) return null;
  return { key: b.key, label: b.label, words: d.ranked.slice(b.min - 1, lastRank(d, b)) };
}

// A letter typed without a diacritic also matches it with one; a typed diacritic must match.
// A letter's stand-in also matches it, and so does the start of one the query ends inside,
// since the next key may finish it. `europaeer` and `europaer` both reach `Europäer`, so a
// stand-in is tried and then the plain letter.
function matchesPrefix(
  word: string,
  prefix: string,
  standIns: Readonly<Record<string, string>> | undefined,
  j = 0,
  k = 0,
): boolean {
  for (; j < prefix.length; j++, k++) {
    const w = word[k];
    if (w === undefined) return false;
    const standIn = standIns?.[w];
    if (standIn) {
      const rest = prefix.slice(j);
      if (rest.startsWith(standIn) && matchesPrefix(word, prefix, standIns, j + standIn.length, k + 1)) return true;
      if (standIn.startsWith(rest)) return true;
    }
    if (prefix[j] !== w && prefix[j] !== fold(w)) return false;
  }
  return true;
}

/**
 * Words starting with `prefix`, most frequent first, for typeahead. An exact match
 * leads, ahead of frequency: commoner words sharing the prefix would otherwise crowd
 * it past `limit` — "ban" trails bank, band, bang, banana, bandit and banker — and
 * the search box reads the head of this list to decide whether what was typed is
 * itself a word, and so worth looking up unasked.
 * @spec BAND-10, BAND-14, BAND-18, BAND-19, BAND-23
 */
export function getSuggestions(source: SourceLang, prefix: string, limit = 8): string[] {
  // Composed, so a typed diacritic is one letter, as it is in the lists.
  const p = asListed(prefix.trim().toLowerCase(), source);
  if (!p) return [];
  const d = REGISTRY[source];
  // Every candidate shares the query's first two characters once folded, so one bucket
  // holds them all: a miss costs a failed lookup, and a hit never walks the rest of the list.
  const candidates = d.byPrefix.get(fold(p.slice(0, 2)));
  if (!candidates) return [];
  const exact = d.rankOf.get(p);
  const out: string[] = exact === undefined ? [] : [d.ranked[exact - 1]!];
  for (const i of candidates) {
    const word = d.ranked[i]!;
    const l = word.toLowerCase();
    if (l !== p && matchesPrefix(l, p, STAND_INS[source])) {
      out.push(word);
      if (out.length >= limit) break;
    }
  }
  return out;
}
