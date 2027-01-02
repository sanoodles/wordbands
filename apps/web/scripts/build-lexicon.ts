// Reads each language's own Wiktionary into a small file for build-bands.ts, because the
// extract is too large to read on every build. Input: `data/inputs/wiktextract-<code>.jsonl.gz`.
// Output: `data/inputs/lexicon.<code>.json`.
//
//   tsx scripts/build-lexicon.ts [lang]   # one language, or all if omitted
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonLines } from "./json-lines";

const here = dirname(fileURLToPath(import.meta.url));
const input = (f: string) => resolve(here, "../data/inputs", f);

const LANGS = ["en", "es", "fr", "de", "pt", "it"];

// Parts of speech that are not a word a learner looks up.
const SKIP_POS = new Set(["name", "abbrev", "symbol", "character", "suffix", "prefix", "affix", "infix",
  "interfix", "circumfix", "phrase", "proverb", "punct", "romanization", "unknown"]);
const ABBREV_TAGS = new Set(["abbreviation", "acronym", "initialism"]);
// Parts of speech whose words have no inflections to merge.
const INVARIABLE_POS = new Set(["prep", "conj", "adv", "num"]);
const NOT_LEMMA_TAGS = new Set(["form-of", "alt-of", "misspelling", ...ABBREV_TAGS]);

export interface Lexicon {
  /** Lowercase lemma headwords. */
  heads: string[];
  /** Lowercase proper nouns: filed only as names, or, outside German, only ever spelt capitalized. */
  names: string[];
  /** Lowercase words filed only as abbreviations, acronyms or initialisms. */
  abbrev: string[];
  /** `[lemma, form]` pairs from the senses that say "form of", in the dump's order. */
  forms: [string, string][];
  /** Lowercase names filed as a place and never as a person, or as a country or continent at all. */
  places: string[];
  /** Lowercase given names. Some are words too, such as `grace`. */
  given: string[];
  /** Lowercase surnames and the like that are no other word and no given name. */
  surnames: string[];
  /** Lowercase prepositions, conjunctions, adverbs and numerals, but for those filed as a form. */
  invariable: string[];
}

// How each edition marks a place or a person among its names. The editions differ:
// Spanish tags `España` with the topic "countries", Italian `Italia` as toponymic, and
// English files `France` under "Countries in Europe". A name that is also a person's,
// such as `Mary` or `Israel`, matches both and counts as neither.
const PLACE = /countr|\bcit(y|ies)\b|\bplaces\b|\bregions\b|continent|\bstates\b|provinces|islands|capitals|toponym|geograph|países|ciudades|penínsulas|\bpays\b|villes|régions|staaten|städte|länder|nazioni|città|cidades|capitais/i;
// A country or a continent is vocabulary even where it is also a surname or a given name,
// as `España`, `Francia`, `France` and `India` are.
const COUNTRY = /countr|continent|países|continentes|\bpays\b|länder|staat|nazioni|stati\b/i;
// Not "nomi propri": Italian files every proper noun there, `Italia` included.
const PERSON = /given name|surname|antropónim|apellido|prénom|nom de famille|vorname|nachname|familienname|prenomi|cognomi|prenome|sobrenome/i;
// The same for one sense, whose definition often says it better than its category does.
const PERSON_SENSE = new RegExp(`${PERSON.source}|antropôn|nombre de pila|cognome|nome próprio|nome proprio (di persona|maschile|femminile)`, "i");
const GIVEN = /given name|antropón|antropôn|nombre de pila|prénom|vorname|prenomi|prenome|nome proprio (di persona|maschile|femminile)/i;

type Category = string | { name?: string };
type Sense = { glosses?: string[]; tags?: string[]; topics?: string[]; categories?: Category[]; form_of?: { word?: string }[]; alt_of?: unknown[] };
type Entry = { word?: string; lang_code?: string; pos?: string; senses?: Sense[]; categories?: Category[] };

// Everything an entry says about what kind of name it is, as one string to match against.
function nameSignals(e: Entry): string {
  const cats = [...(e.categories ?? []), ...(e.senses ?? []).flatMap((s) => s.categories ?? [])];
  const marks = (e.senses ?? []).flatMap((s) => [...(s.tags ?? []), ...(s.topics ?? [])]);
  return [...cats.map((c) => (typeof c === "string" ? c : c.name ?? "")), ...marks].join(" | ");
}

const senseSignals = (s: Sense) => `${nameSignals({ senses: [s] })} | ${s.glosses?.[0] ?? ""}`;

async function extract(lang: string): Promise<Lexicon> {
  const lemmaSpelt = new Map<string, Set<string>>();
  const spelt = new Map<string, Set<string>>();
  const named = new Set<string>(), other = new Set<string>();
  const abbrev = new Set<string>(), plain = new Set<string>();
  const forms = new Map<string, [string, string]>();
  const invariable = new Set<string>();
  const place = new Set<string>(), person = new Set<string>(), country = new Set<string>();
  // The first sense of a word's first name entry: `London` is a city before it is a surname.
  const personFirst = new Map<string, boolean>();
  const given = new Set<string>();
  for await (const line of jsonLines(input(`wiktextract-${lang}.jsonl.gz`))) {
    const e = JSON.parse(line) as Entry;
    const w = e.word?.trim();
    if (e.lang_code !== lang || !w || w.includes(" ")) continue;
    const lw = w.toLowerCase();
    (spelt.get(lw) ?? spelt.set(lw, new Set()).get(lw)!).add(w);
    // Portuguese files its names as nouns.
    const senseList = e.senses ?? [];
    if (w !== lw && senseList.length && (e.pos === "name" || lang === "pt")) {
      // English files each sense of a name on its own, so there the whole entry says less.
      const whole = lang === "en" ? "" : nameSignals({ categories: e.categories ?? [] });
      if (!personFirst.has(lw))
        personFirst.set(lw, PERSON_SENSE.test(senseSignals(senseList[0]!)) || (senseList.length === 1 && PERSON_SENSE.test(whole)));
      if (GIVEN.test(whole) || senseList.some((s) => GIVEN.test(senseSignals(s)))) given.add(lw);
    }
    if (e.pos === "name") {
      named.add(lw);
      const signals = nameSignals(e);
      if (PLACE.test(signals)) place.add(lw);
      if (COUNTRY.test(signals)) country.add(lw);
      if (PERSON.test(signals)) person.add(lw);
      continue;
    }
    other.add(lw);
    const senses = e.senses ?? [];
    const abbrevSense = (s: Sense) => (s.tags ?? []).some((t) => ABBREV_TAGS.has(t));
    if (e.pos === "abbrev" || (senses.length > 0 && senses.every(abbrevSense))) abbrev.add(lw);
    else plain.add(lw);
    if (SKIP_POS.has(e.pos ?? "")) continue;
    for (const s of senses) {
      if (!(s.form_of?.length || s.alt_of?.length || (s.tags ?? []).some((t) => NOT_LEMMA_TAGS.has(t)))) {
        (lemmaSpelt.get(lw) ?? lemmaSpelt.set(lw, new Set()).get(lw)!).add(w);
        if (INVARIABLE_POS.has(e.pos ?? "")) invariable.add(lw);
      }
      for (const f of s.form_of ?? []) {
        const lemma = f.word?.trim();
        if (lemma && !lemma.includes(" ") && lemma.toLowerCase() !== lw) forms.set(`${lemma}\t${w}`, [lemma, w]);
      }
    }
  }
  const capped = (s: string) => s[0] !== s[0]!.toLowerCase();
  // Portuguese Wiktionary files `Joaçaba` as a plain noun, so the part of speech alone
  // misses its place names. German capitalizes every noun, so there it is all there is.
  const names = new Set([...named].filter((w) => !other.has(w)));
  if (lang !== "de") for (const [lw, s] of spelt) if ([...s].every(capped)) names.add(lw);
  const heads = [...lemmaSpelt.keys()].filter((w) => !names.has(w));
  const headSet = new Set(heads);
  // Nearly every English name is also a town in America, so there only a country counts as a place.
  const somewhere = lang === "en" ? country : place;
  const people = [...personFirst].filter(([w, first]) => first && !somewhere.has(w)).map(([w]) => w).sort();
  return {
    heads: heads.sort(),
    names: [...names].sort(),
    abbrev: [...abbrev].filter((w) => !plain.has(w) && !headSet.has(w)).sort(),
    forms: [...forms.values()].filter(([lemma]) => !names.has(lemma.toLowerCase())),
    places: [...place].filter((w) => country.has(w) || !person.has(w)).sort(),
    given: people.filter((w) => given.has(w)),
    surnames: people.filter((w) => !given.has(w) && !other.has(w)),
    invariable: [...invariable].filter((w) => headSet.has(w)).sort(),
  };
}

const only = process.argv[2];
if (only && !LANGS.includes(only)) {
  console.error(`unknown language "${only}" (have: ${LANGS.join(", ")})`);
  process.exit(1);
}
async function main() {
  for (const lang of LANGS) {
    if (only && only !== lang) continue;
    const lex = await extract(lang);
    writeFileSync(input(`lexicon.${lang}.json`), JSON.stringify(lex));
    console.log(`[${lang}] heads ${lex.heads.length.toLocaleString()}, names ${lex.names.length.toLocaleString()},`,
      `abbreviations ${lex.abbrev.length.toLocaleString()}, forms ${lex.forms.length.toLocaleString()},`,
      `places ${lex.places.length.toLocaleString()}, given names ${lex.given.length.toLocaleString()},`,
      `surnames ${lex.surnames.length.toLocaleString()}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
