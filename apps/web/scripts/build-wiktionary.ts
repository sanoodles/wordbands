// Builds `data/wiktionary.<source>-<target>.json`: up to four translations of each source word,
// from the two languages' own Wiktionaries.
//
//   tsx scripts/build-wiktionary.ts
//
// The source edition lists the translations of the source word. The target edition lists the
// translations of its own words, and the build reads those backwards, because either edition
// alone lacks most of the words. A direction into Latin has the source edition alone, and keeps
// only words that the LatinISE corpus holds.
//
// README.md lists the input files, and docs/translation.md says why the card shows Wiktionary beside
// Google.
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonLines } from "./json-lines";

const here = dirname(fileURLToPath(import.meta.url));
const data = (f: string) => resolve(here, "../data", f);
const input = (f: string) => resolve(here, "../data/inputs", f);

// Every one into every other. Each extract is read once, since French's alone is 700MB.
const LANGS = ["es", "de", "fr", "it", "pt", "en"];

const LATIN = "la";
// How often LatinISE must hold a Latin term. Below this come misspellings, words of another
// language, and names coined for modern things.
const LATIN_MIN_COUNT = 10;
// Editions that list a word's Latin terms in alphabetical order, which says nothing about
// which is the main one. There the more frequent leads.
const LATIN_UNORDERED = new Set(["it"]);

// The card's line holds four terms, as Google's does.
const MAX_TERMS = 4;
// Past two words a translation is an explanation or a proverb rather than a term.
const MAX_WORDS = 2;

const ARTICLE: Record<string, RegExp> = {
  es: /^(?:el|la|los|las|un|una|unos|unas)\s+(?=\S)/i,
  de: /^(?:der|die|das|ein|eine)\s+(?=\S)/i,
  fr: /^(?:(?:le|la|les|un|une|des)\s+|l['’])(?=\S)/i,
  it: /^(?:(?:il|lo|la|i|gli|le|un|uno|una)\s+|(?:l|un)['’])(?=\S)/i,
  pt: /^(?:o|a|os|as|um|uma|uns|umas)\s+(?=\S)/i,
  // "to" too, since a table may list a verb as "to dance".
  en: /^(?:the|a|an|to)\s+(?=\S)/i,
};

// The English edition files dialects and dropped words under the standard language, marked
// by the name of the variety or by a tag. A learner wants neither.
const STANDARD: Record<string, readonly string[]> = {
  es: ["Spanish"],
  de: ["German"],
  fr: ["French"],
  it: ["Italian"],
  pt: ["Portuguese", "Brazilian Portuguese", "European Portuguese"],
  la: ["Latin"],
};
const NOT_STANDARD = new Set(["Alemannic-German", "dialectal", "archaic", "obsolete"]);

/**
 * The terms in one translation string, without notes, articles and phrases. The German edition
 * writes `bolso (Handtasche), bolsa (Einkaufstasche)`, and whole proverbs.
 */
function termsOf(raw: string, lang: string): string[] {
  const bare = raw.replace(/\([^()]*\)|\[[^\]]*\]/g, " ");
  if (/[()[\]]/.test(bare)) return [];
  const out: string[] = [];
  for (const piece of bare.split(/[,;/]/)) {
    const term = piece
      .replace(/^[\s¡¿!?.]+|[\s¡¿!?.]+$/g, "")
      .replace(/\s+/g, " ")
      .replace(ARTICLE[lang] ?? /$^/, "");
    if (!term || /\d/.test(term) || term.split(" ").length > MAX_WORDS) continue;
    out.push(term);
  }
  return out;
}

interface Edition {
  /** Language -> headword -> its translation terms into that language. */
  translations: Map<string, Map<string, string[]>>;
  /** Every page title holding an entry in the edition's own language. */
  heads: Set<string>;
}

/** One edition's entries in `lang`, with their translations into the other languages. */
async function harvest(lang: string): Promise<Edition> {
  const translations = new Map([...LANGS, LATIN].filter((l) => l !== lang).map((l) => [l, new Map<string, string[]>()]));
  const heads = new Set<string>();
  for await (const line of jsonLines(input(`wiktextract-${lang}.jsonl.gz`))) {
    type Item = { word?: string; lang_code?: string; lang?: string; tags?: string[] };
    const e = JSON.parse(line) as {
      word?: string;
      lang_code?: string;
      translations?: Item[];
      senses?: { translations?: Item[] }[];
    };
    if (e.lang_code !== lang || !e.word?.trim()) continue;
    const head = e.word.trim();
    heads.add(head);
    // English keeps most of its tables under a sense; the other five keep theirs on the entry.
    for (const t of [...(e.translations ?? []), ...(e.senses ?? []).flatMap((s) => s.translations ?? [])]) {
      const into = t.lang_code ? translations.get(t.lang_code) : undefined;
      if (!into || !t.word) continue;
      if (lang === "en" && (!STANDARD[t.lang_code!]?.includes(t.lang ?? "") || t.tags?.some((g) => NOT_STANDARD.has(g))))
        continue;
      const terms = into.get(head) ?? [];
      for (const term of termsOf(t.word, t.lang_code!)) if (!terms.includes(term)) terms.push(term);
      if (terms.length) into.set(head, terms);
    }
  }
  return { translations, heads };
}

function ranked(lang: string): string[] {
  return (JSON.parse(readFileSync(data(`wordbands.${lang}.json`), "utf8")) as { ranked: string[] }).ranked;
}

interface Artifact {
  source: string;
  target: string;
  /** A source word, lowercased, -> its terms in the target language. */
  terms: Record<string, string[]>;
  /** A word's page title where it is not the word as the list displays it; null where it has none. */
  titles: Record<string, string | null>;
}

/** Without the length marks, which only some tables write and Google's line never does. */
const unmarked = (term: string) => term.normalize("NFD").replace(/[\u0304\u0306]/g, "").normalize("NFC");

/** One key for every spelling of a Latin word: `uideo` and `video`, `caelum` and `cælum`. */
const latinKey = (word: string) =>
  word
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("j", "i")
    .replaceAll("v", "u")
    .replaceAll("æ", "ae")
    .replaceAll("œ", "oe");

/** How often LatinISE holds a term, as a form or as a lemma. A phrase counts as its rarest word. */
async function latinCounts(): Promise<(term: string) => number> {
  const forms = new Map<string, number>();
  const lemmas = new Map<string, number>();
  const add = (counts: Map<string, number>, word: string) => {
    const key = latinKey(word);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for await (const line of createInterface({ input: createReadStream(input("latinise-6.txt")), crlfDelay: Infinity })) {
    // A token is form, tag and lemma. The rest is markup.
    const [form, , lemma] = line.split("\t");
    if (lemma === undefined) continue;
    add(forms, form!);
    add(lemmas, lemma);
  }
  return (term) =>
    Math.min(...term.split(/[\s-]+/).map((w) => Math.max(forms.get(latinKey(w)) ?? 0, lemmas.get(latinKey(w)) ?? 0)));
}

interface Candidate {
  term: string;
  editions: Set<"source" | "target">;
  seen: number;
}

/**
 * One direction. A term both editions give comes first, since two sets of editors reached
 * it separately; then the more frequent in the target language; then the order it was met.
 */
function build(source: string, target: string, own: Edition, other: Edition): Artifact {
  const ownTerms = own.translations.get(target)!;
  const words = ranked(source);
  const known = new Set(words.map((w) => w.toLowerCase()));
  const rank = new Map(ranked(target).map((w, i) => [w.toLowerCase(), i + 1]));
  const found = new Map<string, Map<string, Candidate>>();
  let seen = 0;
  const add = (word: string, term: string, edition: "source" | "target") => {
    const key = word.toLowerCase();
    if (!known.has(key)) return;
    const terms = found.get(key) ?? new Map<string, Candidate>();
    const c = terms.get(term.toLowerCase()) ?? { term, editions: new Set(), seen: seen++ };
    c.editions.add(edition);
    terms.set(term.toLowerCase(), c);
    found.set(key, terms);
  };
  for (const [head, terms] of ownTerms) for (const term of terms) add(head, term, "source");
  for (const [head, terms] of other.translations.get(source)!) {
    // The target edition's headword becomes the term, so it passes the same cleaning.
    const [term, ...more] = termsOf(head, target);
    if (!term || more.length) continue;
    for (const word of terms) add(word, term, "target");
  }
  return assemble(source, target, own, found, (a, b) =>
    b.editions.size - a.editions.size ||
    (rank.get(a.term.toLowerCase()) ?? Infinity) - (rank.get(b.term.toLowerCase()) ?? Infinity) ||
    a.seen - b.seen,
  );
}

/**
 * One direction into Latin, from the source edition alone. It drops a term that LatinISE hardly
 * holds, and keeps the order of the table, which starts from the main sense. By frequency,
 * `dream` would start with `nox`.
 * @spec WIKT-4, WIKT-7
 */
function buildLatin(source: string, own: Edition, count: (term: string) => number): Artifact {
  const shown = new Map(ranked(source).map((w) => [w.toLowerCase(), w]));
  const found = new Map<string, Map<string, Candidate>>();
  let seen = 0;
  for (const [head, terms] of own.translations.get(LATIN)!) {
    const word = head.toLowerCase();
    if (!shown.has(word)) continue;
    // The entry of a name says nothing of the word: the river `Nahe` is not `nahe`, near.
    if (head !== word && head !== shown.get(word)) continue;
    for (const marked of terms) {
      const term = unmarked(marked);
      if (count(term) < LATIN_MIN_COUNT) continue;
      const kept = found.get(word) ?? new Map<string, Candidate>();
      const key = latinKey(term);
      if (!kept.has(key)) kept.set(key, { term, editions: new Set(["source"]), seen: seen++ });
      found.set(word, kept);
    }
  }
  return assemble(source, LATIN, own, found, (a, b) =>
    (LATIN_UNORDERED.has(source) ? count(b.term) - count(a.term) : 0) || a.seen - b.seen,
  );
}

/** The artifact of a direction: each word's best terms, and the page they link to. */
function assemble(
  source: string,
  target: string,
  own: Edition,
  found: Map<string, Map<string, Candidate>>,
  order: (a: Candidate, b: Candidate) => number,
): Artifact {
  const ownTerms = own.translations.get(target)!;
  const anyCasing = new Map<string, string>();
  for (const head of own.heads) if (!anyCasing.has(head.toLowerCase())) anyCasing.set(head.toLowerCase(), head);
  const terms: Record<string, string[]> = {};
  const titles: Record<string, string | null> = {};
  for (const w of ranked(source)) {
    const key = w.toLowerCase();
    const candidates = found.get(key);
    if (!candidates) continue;
    // The page the line links to: the entry its terms came from, where one did. The list shows
    // `soler` as "Soler", the surname, but its translations are on the page `soler`.
    const casings = [w, key, anyCasing.get(key)].filter((t): t is string => t !== undefined);
    const title = casings.find((t) => ownTerms.has(t)) ?? casings.find((t) => own.heads.has(t)) ?? null;
    if (title !== w) titles[key] = title;
    terms[key] = [...candidates.values()]
      .sort(order)
      .slice(0, MAX_TERMS)
      .map((c) => c.term);
  }
  return { source, target, terms, titles };
}

function report({ source, target, terms }: Artifact) {
  const a = JSON.parse(readFileSync(data(`wordbands.${source}.json`), "utf8")) as {
    ranked: string[];
    cefrBands: { key: string; min: number; max: number | null }[];
  };
  const cover = a.cefrBands
    .map((b) => {
      const band = a.ranked.slice(b.min - 1, b.max ?? a.ranked.length);
      if (!band.length) return null;
      // Own keys only: English lists "constructor".
      const n = band.filter((w) => Object.hasOwn(terms, w.toLowerCase())).length;
      return `${b.key} ${Math.round((100 * n) / band.length)}%`;
    })
    .filter(Boolean)
    .join(", ");
  console.log(`wiktionary.${source}-${target}.json  ${Object.keys(terms).length.toLocaleString("en-US")} words  ${cover}`);
}

async function main() {
  const editions = new Map<string, Edition>();
  for (const lang of LANGS) editions.set(lang, await harvest(lang));
  const count = await latinCounts();
  const write = (artifact: Artifact) => {
    writeFileSync(data(`wiktionary.${artifact.source}-${artifact.target}.json`), JSON.stringify(artifact));
    report(artifact);
  };
  for (const source of LANGS) {
    for (const target of LANGS)
      if (source !== target) write(build(source, target, editions.get(source)!, editions.get(target)!));
    write(buildLatin(source, editions.get(source)!, count));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
