// Builds Latin's files: `wordbands.la.json`, `forms.la.json` and `definitions.la.json`.
// LatinISE gives each word's count and lemma. The English Wiktionary says which lemmas are
// words, and what they mean. A program guessed LatinISE's lemmas, so the build keeps one only if
// Wiktionary agrees that the form can belong to it.
//
// This is not part of build-bands.ts, because Latin has no subtitles, wordfreq list, lemma list
// or Leipzig file.
//
//   tsx scripts/build-latin.ts
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { jsonLines } from "./json-lines";

const here = dirname(fileURLToPath(import.meta.url));
const data = (f: string) => resolve(here, "../data", f);
const input = (f: string) => resolve(here, "../data/inputs", f);

// Where B2 ends. Below it the corpus's own lemma errors outnumber the rare words, and C1 and C2
// would claim a precision that the counts lack.
// @spec BAND-22
const LIST_END = 12000;
// A lemma whose unambiguous forms are this many times rarer than another candidate's is the
// wrong reading of a form they share: `sedis` is `sedes`, a seat, not `sedum`, a plant.
const RARER = 50;
// A word that shares its spelling with a name and is capitalized this often is mostly the name,
// so only its lowercase uses count: `titus` is a pigeon, and `gallus` a rooster.
// @spec FILTER-18
const NAME_SHARE = 0.7;
// A form written with a capital less often than this is no form of a town's or a river's name:
// `arva` is fields, not Arva in Spain.
// @spec FILTER-19
const PLACE_SHARE = 0.2;
// A family's adjective is its members' name, and so are these four.
const FAMILY = /\bgens\b|\bone named\b/;
const FAMOUS = new Set(["Augustinus", "Iustinianus", "Marcianus", "Pompeius"]);
const NUMERAL = /^(?=..)M*(CM|CD|D?C{0,4})(XC|XL|L?X{0,4})(IX|IV|V?I{0,4})$/;
// Wiktionary's entry for the comparative says only that it is one. Every other such word is either
// defined there or not in the list.
const MAIOR = "greater, larger; older";
const MAX_ENTRIES = 3;
const MAX_SENSES = 3;
const MAX_CHARS = 120;

const SKIP_POS = new Set(["abbrev", "symbol", "character", "suffix", "prefix", "affix", "infix", "interfix",
  "circumfix", "phrase", "proverb", "punct", "romanization", "unknown", "letter"]);
// The parts of speech that take no endings.
const FIXED = ["adverb", "conjunction", "preposition", "particle"];
// Words of their own to a reader, though Wiktionary files them as forms of `ab`, `ex`, `atque`,
// `neve` and `ut`.
const VARIANTS = new Set(["a", "e", "ac", "neu", "uti"]);
const PLACE = /countr|\bcit(y|ies)\b|\bplaces\b|\bregions\b|continent|\bstates\b|provinces|islands|capitals|settlements|rivers|mountains|\bseas\b/i;
const PERSON = /given name|surname|praenomina|nomina\b|cognomina/i;
const POS: Record<string, string> = {
  adj: "adjective", adv: "adverb", conj: "conjunction", det: "determiner", intj: "interjection",
  name: "name", noun: "noun", num: "number", particle: "particle", prep: "preposition",
  postp: "postposition", pron: "pronoun", verb: "verb", article: "article", contraction: "contraction",
};

type Sense = { glosses?: string[]; tags?: string[]; categories?: (string | { name?: string })[]; form_of?: { word?: string }[]; alt_of?: { word?: string }[] };
type Entry = { word?: string; lang_code?: string; pos?: string; senses?: Sense[]; forms?: { form?: string; tags?: string[] }[] };

const LETTERS = /^\p{L}+$/u;

const bare = (w: string) => w.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("æ", "ae").replaceAll("œ", "oe").replaceAll("Æ", "Ae").replaceAll("Œ", "Oe");
// Editors write `video` or `uideo`, and `iam` or `jam`, for one word.
const norm = (w: string) => bare(w).toLowerCase().replaceAll("j", "i").replaceAll("v", "u");
// The list holds no `j`, and `asListed` turns a typed `j` into `i`.
const title = (w: string) => bare(w).replaceAll("j", "i").replaceAll("J", "I");
const upsert = <K, V>(m: Map<K, V>, k: K, make: () => V): V => {
  let v = m.get(k);
  if (v === undefined) m.set(k, (v = make()));
  return v;
};
const bump = <K>(m: Map<K, number>, k: K, n: number) => m.set(k, (m.get(k) ?? 0) + n);

const INFLECTION = /^(inflection|alternative|obsolete|archaic|misspelling|.*\b(singular|plural|infinitive|participle|indicative|subjunctive|imperative|supine|gerund|comparative|superlative|degree|spelling|form)\b.*) of\b/i;

/** The sense's text where it says what the word means, not which form of another word it is. */
function meaning(s: Sense, variant = false): string | null {
  // Senses nest, and the innermost says the most: `altus` is "high" under a remark on height.
  const gloss = s.glosses?.at(-1)?.replace(/ ?\[[^\]]*\]/g, "").trim();
  if (!gloss) return null;
  if (s.alt_of?.length) return variant ? gloss : null;
  const tags = s.tags ?? [];
  // Old Latin's `se`, without, is not the pronoun a reader meets.
  if (tags.includes("misspelling") || tags.includes("Old-Latin") || /^used other than/i.test(gloss)) return null;
  // A participle is filed as a form of its verb, and often has a meaning of its own: `sapiens`.
  if ((s.form_of?.length || tags.includes("form-of")) && (!tags.includes("participle") || INFLECTION.test(gloss))) return null;
  // A gerundive files its meaning with no word on its verb: "which is to be obtained".
  if (/^which is to be\b/i.test(gloss)) return null;
  // A line that names only a case says nothing. The one for `vos` starts with "you".
  if (!/ of tū$/.test(gloss) && /\b(nominative|genitive|dative|accusative|ablative)\b.*\b(singular|plural)( of \S+)?$/.test(gloss)) return null;
  return /^(superlative|comparative) degree of|spelling of \S+$/i.test(gloss) ? null : gloss;
}

/** As many of the leading senses as fit on a line, the first one cut where it alone does not. */
function condense(glosses: string[]): string {
  const out: string[] = [];
  let length = 0;
  for (const raw of glosses) {
    let g = raw.replace(/\s+/g, " ").replace(/[.;,:]+$/, "");
    if (g.length > MAX_CHARS) g = g.replace(/ ?\([^()]*\)/g, "");
    const room = MAX_CHARS - length;
    if (g.length > room) {
      const cut = g.slice(0, room + 1).replace(/[,;(][^,;(]*$/, "").replace(/[,;: ]+$/, "");
      // No comma to cut at: a later sense is left out, and the first one stays whole.
      if (cut.length <= room) g = cut;
      else if (out.length) continue;
    }
    if (g.lastIndexOf("(") > g.lastIndexOf(")")) g = g.slice(0, g.lastIndexOf("(")).replace(/[,;: ]+$/, "");
    if (!g || out.includes(g)) continue;
    out.push(g);
    length += g.length;
    if (out.length === MAX_SENSES) break;
  }
  return out.join("; ");
}

/**
 * The extract's Latin entries, cut to what this build reads. Kept in
 * `data/inputs/lexicon.la.json`, one entry a line, because the extract is over 1GB of JSON.
 */
async function readEntries(): Promise<Entry[]> {
  const from = input("wiktextract-la.jsonl.gz"), kept = input("lexicon.la.json");
  if (!existsSync(kept) || statSync(kept).mtimeMs < statSync(from).mtimeMs) {
    const out: string[] = [];
    for await (const line of jsonLines(from)) {
      const e = JSON.parse(line) as Entry;
      if (e.lang_code !== "la" || !e.word || SKIP_POS.has(e.pos ?? "") || !LETTERS.test(bare(e.word))) continue;
      out.push(JSON.stringify({
        word: e.word,
        pos: e.pos,
        senses: (e.senses ?? []).map(({ glosses, tags, categories, form_of, alt_of }) =>
          ({ glosses, tags, form_of, alt_of, ...(e.pos === "name" ? { categories } : {}) })),
        forms: (e.forms ?? []).filter((f) => f.form && LETTERS.test(bare(f.form)) &&
          !(f.tags ?? []).some((t) => t === "table-tags" || t === "inflection-template" || t === "class")).map(({ form, tags }) => ({ form, ...(tags?.includes("comparative") ? { tags: ["comparative"] } : {}) })),
      }));
    }
    writeFileSync(kept, out.join("\n"));
  }
  return readFileSync(kept, "utf8").split("\n").map((l) => JSON.parse(l) as Entry);
}

type Def = [pos: string, text: string, capital: boolean];
interface Head { title: string; lower: string | null; defs: Def[]; own: boolean; pos: Set<string> }
const capitalized = (w: string) => w[0] !== w[0]!.toLowerCase();

async function main() {
  // Only a word with a meaning becomes a headword.
  // @spec FILTER-17
  const heads = new Map<string, Head>();
  const people = new Set<string>();
  const variants = new Set<string>();
  const participles = new Map<string, string>();
  // Normalized form -> the normalized lemmas it can belong to.
  const lemmasOf = new Map<string, Set<string>>();
  // Normalized form -> how Wiktionary spells it, `v` and `u` told apart.
  const spelt = new Map<string, string>();
  const file = (form: string, lemma: string) => {
    const f = norm(form);
    if (!LETTERS.test(f)) return;
    if (!spelt.has(f)) spelt.set(f, bare(form));
    upsert(lemmasOf, f, () => new Set()).add(norm(lemma));
  };

  for (const e of await readEntries()) {
    const w = e.word!;
    const key = norm(w);
    const senses = e.senses ?? [];
    for (const s of senses) for (const l of [...(s.form_of ?? []), ...(s.alt_of ?? [])]) if (l.word && LETTERS.test(bare(l.word))) file(w, l.word);
    if (senses.some((s) => s.alt_of?.length)) variants.add(key);
    const variant = VARIANTS.has(w) && (e.pos === "prep" || e.pos === "conj");
    const glosses = senses.map((s) => meaning(s, variant)).filter((g) => g !== null && !/^(the|an?) name of the .*letter|^scribal/i.test(g)) as string[];
    if (!glosses.length) continue;
    if (e.pos === "name") {
      const cats = senses.flatMap((s) => s.categories ?? []).map((c) => (typeof c === "string" ? c : c.name ?? "")).join(" | ");
      if (!PLACE.test(cats) || PERSON.test(cats)) {
        people.add(key);
        continue;
      }
    }
    if (capitalized(w) && (glosses.every((g) => FAMILY.test(g)) || FAMOUS.has(title(w)))) {
      people.add(key);
      continue;
    }
    const own = senses.some((s) => meaning(s, variant) !== null && !s.form_of?.length && !s.tags?.includes("participle"));
    // A participle works as an adjective where it is compared, as `sapientior`, or where it means
    // more than its verb does, as `praesens`, present. Any other is its verb.
    if (!own && !(e.forms ?? []).some((f) => f.tags?.length) && !(/[ae]ns$/.test(key) && !/^\w+ing\b/.test(glosses[0]!))) {
      participles.set(key, condense(glosses));
      continue;
    }
    const head = upsert(heads, key, () => ({ title: title(w), lower: null, defs: [], own, pos: new Set<string>() }));
    // A word's own entry spells it, before a place or a participle that shares its letters.
    if (own && !head.own) Object.assign(head, { title: title(w), own });
    if (!capitalized(w)) head.lower ??= title(w);
    const pos = own ? (POS[e.pos ?? ""] ?? e.pos ?? "") : "participle";
    head.pos.add(pos);
    head.defs.push([pos, condense(glosses), capitalized(w)]);
    file(w, w);
    if (own) for (const f of e.forms ?? []) file(f.form!, w);
  }

  // Each distinct line once, since the corpus repeats a few hundred thousand of them.
  const tokens = new Map<string, number>();
  const lines = createInterface({ input: createReadStream(input("latinise-6.txt"), "utf8"), crlfDelay: Infinity });
  for await (const line of lines) if (line[0] !== "<") bump(tokens, line, 1);

  // Form, lemma and whether the tag is a word that takes no endings -> count.
  const pairs = new Map<string, number>();
  const capital = new Map<string, number>();
  for (const [line, n] of tokens) {
    const [form, tag, lemma] = line.split("\t");
    if (!form || !lemma || tag === "PUN" || !LETTERS.test(form) || NUMERAL.test(form)) continue;
    // LatinISE numbers homographs: `dico#2`.
    const l = lemma.replace(/#\d+$/, "");
    if (!LETTERS.test(l)) continue;
    const k = `${norm(form)}\t${norm(l)}\t${tag === "ADV" || tag === "C" || tag === "PRE" ? "fixed" : ""}`;
    bump(pairs, k, n);
    if (form[0] !== form[0]!.toLowerCase()) bump(capital, k, n);
  }

  // `share` is how often the form is written with a capital. `Ci.` is Cicero, not the town of Cius.
  const candidates = (f: string, share = 1) =>
    [...(lemmasOf.get(f) ?? [])].filter((l) => heads.has(l) && ((share >= PLACE_SHARE && f.length > 2) || heads.get(l)!.lower !== null));
  // Uses that only one lemma can account for.
  const sure = new Map<string, number>();
  for (const [k, n] of pairs) {
    const c = candidates(k.split("\t")[0]!, (capital.get(k) ?? 0) / n);
    if (c.length === 1) bump(sure, c[0]!, n);
  }
  const likeliest = (c: string[]) => c.reduce((a, b) => ((sure.get(b) ?? 0) > (sure.get(a) ?? 0) ? b : a));
  const fixed = (l: string) => FIXED.some((p) => heads.get(l)!.pos.has(p));
  const only = (l: string, pos: string) => heads.get(l)!.pos.size === 1 && heads.get(l)!.pos.has(pos);
  const stem = (l: string) => l.replace(/(us|um|ae|a)$/, "");
  // After a change here, read the first 300 words of the list.
  // @spec FILTER-16
  const lemmaOf = (f: string, l: string, tagged: boolean, share: number): string | null => {
    // The enclitic `ve`, which LatinISE writes apart, is no form of any word.
    if (f === "ue") return null;
    // `Antonium` is Antonius, not the town of Antoing.
    if (share > NAME_SHARE && people.has(l) && !heads.has(l)) return null;
    const c = candidates(f, share);
    // LatinISE files nearly every form of `qui`, who, under `quis`, who?
    if (l === "quis" && f !== "quis" && c.includes("qui")) return "qui";
    if (f !== l && c.includes(f)) {
      // LatinISE files `vero` under `verus`, and `fere`, almost, under `ferus`, wild.
      if (tagged && fixed(f)) return f;
      if (heads.get(f)!.pos.has("adverb") && heads.get(l)?.pos.has("adjective") && /(e|ter|im)$/.test(f)) return f;
    }
    if (c.includes(l)) {
      const nouns = c.filter((x) => only(x, "noun"));
      if (f === l || !nouns.includes(l)) return l;
      const best = likeliest(nouns);
      // `forum` and `forus` share most forms, so rarity says nothing there and LatinISE decides.
      if (stem(best) === stem(l)) return l;
      return (sure.get(l) ?? 0) * RARER < (sure.get(best) ?? 0) ? best : l;
    }
    // `dicta` belongs to `dico`, before the rare noun `dictus`.
    if (heads.get(l)?.pos.has("verb") && [...(lemmasOf.get(f) ?? [])].some((p) => participles.has(p) && lemmasOf.get(p)?.has(l))) return l;
    // A word that is its own entry is that word, whatever lemma LatinISE filed it under.
    if (c.includes(f) && heads.get(f)!.own) return f;
    // An enclitic such as `ve` is no form of a noun.
    const fit = tagged ? c.filter(fixed) : c;
    if (fit.length) return likeliest(fit);
    if (heads.has(l) && (share >= PLACE_SHARE || heads.get(l)!.lower !== null)) return l;
    // LatinISE's lemma is itself a variant: `intelligo` for `intellego`.
    const via = tagged ? [] : candidates(l, share);
    return via.length ? likeliest(via) : null;
  };

  const count = new Map<string, number>();
  const capped = new Map<string, number>();
  const formUse = new Map<string, Map<string, number>>();
  let kept = 0, all = 0;
  for (const [k, n] of pairs) {
    const [f, l, tag] = k.split("\t") as [string, string, string];
    all += n;
    const to = lemmaOf(f, l, tag === "fixed", (capital.get(k) ?? 0) / n);
    if (!to) continue;
    kept += n;
    bump(count, to, n);
    bump(capped, to, capital.get(k) ?? 0);
    bump(upsert(formUse, f, () => new Map()), to, n);
  }

  // One spelling for a word and a name, `niger` and the Niger: the corpus's casing says which leads.
  for (const [l, n] of count) {
    const head = heads.get(l)!;
    if (!head.lower || !head.defs.some((d) => d[2])) continue;
    const name = capped.get(l)! / n > 0.5;
    if (!name) head.title = head.lower;
    head.defs.sort((a, b) => (name ? Number(b[2]) - Number(a[2]) : Number(a[2]) - Number(b[2])));
  }
  const names: string[] = [];
  for (const [l, n] of count) {
    if (!people.has(l) || capitalized(heads.get(l)!.title) || capped.get(l)! / n <= NAME_SHARE) continue;
    count.set(l, n - capped.get(l)!);
    names.push(l);
  }
  const keys = [...count.keys()].filter((l) => count.get(l)! > 0 && ([...l].length > 1 || ["a", "e", "o"].includes(l)))
    .sort((a, b) => count.get(b)! - count.get(a)! || (a < b ? -1 : 1)).slice(0, LIST_END);
  const inList = new Set(keys);
  const ranked = keys.map((l) => heads.get(l)!.title);

  const { freqBands, cefrBands } = JSON.parse(readFileSync(data("wordbands.en.json"), "utf8"));
  const reached = (b: { min: number }) => b.min <= ranked.length;
  writeFileSync(data("wordbands.la.json"), JSON.stringify({
    lang: "la", ranked, variants: {}, freqBands: freqBands.filter(reached), cefrBands: cefrBands.filter(reached),
  }));

  const listed = new Set(ranked.map((w) => w.toLowerCase()));
  const forms: [string, string][] = [];
  for (const [f, use] of formUse) {
    const [to] = [...use].reduce((a, b) => (b[1] > a[1] ? b : a));
    const key = (spelt.get(f) ?? f).toLowerCase().replaceAll("j", "i");
    if (inList.has(to) && !inList.has(f) && !listed.has(key)) forms.push([key, heads.get(to)!.title.toLowerCase()]);
  }
  // A headword's other spellings, whether or not the corpus writes them: `reverto`.
  const known = new Set(forms.map(([f]) => f));
  for (const f of variants) {
    const key = (spelt.get(f) ?? f).toLowerCase().replaceAll("j", "i");
    const c = candidates(f).filter((l) => inList.has(l));
    if (c.length && !heads.has(f) && !listed.has(key) && !known.has(key)) forms.push([key, heads.get(likeliest(c))!.title.toLowerCase()]);
  }
  forms.sort(([a], [b]) => (a < b ? -1 : 1));
  writeFileSync(data("forms.la.json"), JSON.stringify(Object.fromEntries(forms)));

  const definitions = Object.fromEntries(keys.map((l) => {
    const head = heads.get(l)!;
    // "apocopic form of ab" says nothing until `ab` is explained.
    const defs = head.defs.map(([pos, d]): [string, string] => {
      const of = /\bform of (\p{L}+)$/u.exec(d)?.[1];
      const base = of && heads.get(norm(of))?.defs[0]?.[1];
      return [pos, base ? `${d}: ${base}` : d];
    });
    // `factus` is mostly "made", though only "a making" is an entry of its own.
    if (participles.has(l) && !head.pos.has("participle")) defs.push(["participle", participles.get(l)!]);
    if (l === "maior") defs.unshift(["adjective", MAIOR]);
    const seen = new Set<string>();
    return [head.title.toLowerCase(), defs.filter(([, d]) => d && !seen.has(d) && seen.add(d)).slice(0, MAX_ENTRIES)];
  }));
  writeFileSync(data("definitions.la.json"), JSON.stringify(definitions));

  console.log(`heads ${heads.size}, words ${ranked.length}, last count ${count.get(keys.at(-1)!)}, forms ${forms.length},`,
    `tokens placed ${((100 * kept) / all).toFixed(1)}%`);
  console.log("mostly names, lowercase uses counted:", names.sort((a, b) => count.get(b)! - count.get(a)!).slice(0, 60).map((l) => `${l} ${count.get(l)}`).join(", "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
