import { describe, expect, it } from "vitest";
import {
  getBand,
  getBandSummary,
  getDefiningPoints,
  getDefinitions,
  getLevel,
  getSuggestions,
  getWiktionary,
  getWord,
  WIKTIONARY_PAIRS,
} from "@/lib/bands";
import {
  asListed,
  DEFINING_EXAMPLE,
  DEFINING_LEVEL_COUNT,
  type DefiningLang,
  hasDefining,
  hasWiktionary,
  hasWiktionaryFallback,
  SOURCE_LANGS,
  WIKTIONARY_LANGS,
} from "@/lib/languages";

// German carries display casing (nouns/names capitalized) while lookups stay
// case-insensitive; other languages are unaffected. See scripts/build-bands.ts.
describe("source-language casing", () => {
  // @spec BAND-5, FILTER-6
  it("shows a German noun capitalized, however it was queried", () => {
    expect(getWord("de", "wasser")?.word).toBe("Wasser");
    expect(getWord("de", "WASSER")?.word).toBe("Wasser");
  });

  // @spec FILTER-6
  it("keeps a German verb lowercase (homograph resolved by frequency)", () => {
    expect(getWord("de", "sein")?.word).toBe("sein");
  });

  // @spec BAND-5, BAND-10
  it("matches typeahead on a lowercase prefix but returns display casing", () => {
    const hits = getSuggestions("de", "wass");
    expect(hits).toContain("Wasser");
    expect(hits.every((w) => w.toLowerCase().startsWith("wass"))).toBe(true);
  });

  // @spec FILTER-7
  it("leaves languages without a casing source lowercase", () => {
    const w = getBand("en", "freq", "1")!.words[0]!;
    expect(w).toBe(w.toLowerCase());
  });
});

describe("case-homographs", () => {
  // @spec BAND-6
  it("returns both casings for a homograph, most frequent first", () => {
    expect(getWord("de", "essen")?.forms).toEqual(["Essen", "essen"]);
    expect(getWord("de", "ESSEN")?.forms).toEqual(["Essen", "essen"]);
  });

  // @spec BAND-6
  it("returns just the single word for a non-homograph", () => {
    expect(getWord("de", "wasser")?.forms).toEqual(["Wasser"]);
    expect(getWord("en", "the")?.forms).toEqual(["the"]);
  });
});

// Every language uses the same limits, so a difference is a build error.
// @spec BAND-1, BAND-2
describe("band definitions", () => {
  const LANGS = ["en", "es", "fr", "de", "pt", "it"] as const;
  const TOPS = [
    ["A1", 1000],
    ["A2", 3000],
    ["B1", 6000],
    ["B2", 12000],
    ["C1", 25000],
  ] as const;

  // Asserted through the words rather than the definitions, so this fails on a band
  // that is defined right and emitted wrong.
  const topsOf = (lang: (typeof LANGS)[number]) => {
    const { words } = getDefiningPoints(lang);
    return TOPS.map(([key, top]) => [
      key,
      getWord(lang, words[top - 1]!)?.cefr.key === key && getWord(lang, words[top]!)?.cefr.key !== key ? top : null,
    ]);
  };

  it("tops each CEFR band at its calibrated rank", () => {
    expect(topsOf("en")).toEqual(TOPS.map(([k, r]) => [k, r]));
  });

  it("uses the same thresholds in every language", () => {
    for (const lang of LANGS) expect(topsOf(lang), lang).toEqual(topsOf("en"));
  });

  it("keeps the two views over one list, so the same word is in both", () => {
    for (const lang of LANGS) {
      const total = (view: "freq" | "cefr") =>
        getBandSummary(lang, view).reduce((n, b) => n + b.count, 0);
      expect(total("cefr"), lang).toBe(total("freq"));
    }
  });
});

// C2 ends at rank 50,000, and no list goes past it. `rare` starts after it, so no list reaches
// `rare`.
// See `CEFR_BANDS` and `LIST_END` in scripts/build-bands.ts.
describe("CEFR tail", () => {
  // @spec BAND-1
  it("bounds C2 instead of letting it swallow the list", () => {
    for (const lang of ["en", "es", "fr", "de", "pt", "it"] as const) {
      const c2 = getBandSummary(lang, "cefr").find((b) => b.key === "C2")!;
      expect(c2.count, lang).toBeLessThanOrEqual(25000);
    }
  });

  // @spec BAND-16
  it("ends every list by rank 50,000", () => {
    for (const lang of ["en", "es", "fr", "de", "pt", "it"] as const) {
      expect(getDefiningPoints(lang).words.length, lang).toBeLessThanOrEqual(50000);
    }
  });

  // @spec BAND-4, FILTER-4
  it("offers the tail band exactly where a list runs past it, and never empty", () => {
    for (const lang of ["en", "es", "fr", "de", "pt", "it"] as const) {
      const bands = getBandSummary(lang, "cefr");
      const total = bands.reduce((n, b) => n + b.count, 0);
      expect(bands.map((b) => b.key).includes("rare"), lang).toBe(total > 50000);
      expect(bands.every((b) => b.count > 0), lang).toBe(true);
    }
  });

  // @spec FILTER-4
  // Whichever band a list ends in, its last word has to be in it — that is the property
  // `getWord`'s non-null band assertion rests on.
  it("gives the deepest word of every list a band", () => {
    for (const lang of ["en", "es", "fr", "de", "pt", "it"] as const) {
      const last = getBandSummary(lang, "cefr").at(-1)!.key;
      const deepest = getBand(lang, "cefr", last)!.words.at(-1)!;
      expect(getWord(lang, deepest)!.cefr.key, lang).toBe(last);
    }
  });

  // The last words of a list are where names and misspellings would be.
  it("keeps the deepest word inside C2", () => {
    for (const lang of ["fr", "it"] as const) {
      const c2 = getBand(lang, "cefr", "C2")!;
      const last = c2.words.at(-1)!;
      expect(getWord(lang, last)!.cefr.key).toBe("C2");
    }
  });

  // getWord asserts a band exists at every rank, so a gap would be a crash, not a miss.
  // @spec BAND-3
  it("leaves no rank uncovered by a band", () => {
    const sum = (bs: { count: number }[]) => bs.reduce((n, b) => n + b.count, 0);
    for (const lang of ["en", "es", "de"] as const) {
      const cefr = getBandSummary(lang, "cefr");
      expect(sum(cefr)).toBe(sum(getBandSummary(lang, "freq")));
      expect(cefr.every((b) => b.count > 0)).toBe(true);
    }
  });
});

// The level badges on the word card. Google orders the alternatives by confidence,
// not difficulty, so the level is what separates the word to learn from the one beside it.
describe("translation levels", () => {
  it("places a term at its CEFR band and rank", () => {
    const water = getLevel("en", "water")!;
    expect(water.key).toBe("A1");
    expect(water.rank).toBeGreaterThan(0);
    // Same meaning, far rarer alternative — the difference the badge exists to show.
    expect(getLevel("en", "aqua")!.rank).toBeGreaterThan(water.rank * 5);
  });

  // @spec BAND-7
  it("keys case-insensitively, so a capitalized term still resolves", () => {
    expect(getLevel("de", "wasser")).toEqual(getLevel("de", "Wasser"));
  });

  // A translated term is routinely something the list has no headword for; not an error.
  // @spec BAND-8
  it("returns nothing for a phrase or a word the language doesn't carry", () => {
    expect(getLevel("es", "usar naja")).toBeNull();
    expect(getLevel("en", "zzzzznotaword")).toBeNull();
  });
});

// Suggestions come from a prefix index bucketed on the first one or two characters;
// queries shorter than the bucket key still have to reach the right bucket.
describe("typeahead", () => {
  // @spec BAND-10
  it("suggests on a single character, most frequent first", () => {
    const hits = getSuggestions("en", "a");
    expect(hits.every((w) => w.startsWith("a"))).toBe(true);
    expect(hits).toHaveLength(8);
    expect(hits[0]).toBe("a");
  });

  it("returns nothing for a prefix no word starts with", () => {
    expect(getSuggestions("en", "zzq")).toEqual([]);
    expect(getSuggestions("en", "qx")).toEqual([]);
  });

  // @spec BAND-10
  it("honours the limit and keeps frequency order", () => {
    const hits = getSuggestions("en", "th", 3);
    expect(hits).toHaveLength(3);
    expect(hits[0]).toBe("the");
  });

  // The search box reads the head of the list to decide whether the typed text is
  // itself a word, so the exact match has to be there however crowded the prefix is.
  // @spec BAND-10
  it("leads with the exact match, ahead of commoner words sharing the prefix", () => {
    expect(getSuggestions("en", "ban", 3)).toEqual(["ban", "bank", "band"]);
  });

  // @spec BAND-14
  it("matches a letter typed without a diacritic to that letter with one", () => {
    const hits = getSuggestions("es", "cordo");
    expect(hits).toContain("cordón");
    expect(hits).toContain("cordobés");
  });

  // @spec BAND-14
  it("matches a letter typed with a diacritic only to itself", () => {
    const hits = getSuggestions("es", "có");
    expect(hits).toContain("cómo");
    expect(hits.every((w) => w.toLowerCase().startsWith("có"))).toBe(true);
  });

  // The search box looks up the head of the list unasked, so it has to be the spelling typed.
  // @spec BAND-10, BAND-14
  it("leads with the exact spelling, ahead of a commoner word that differs by a diacritic", () => {
    expect(getSuggestions("es", "ano", 2)).toEqual(["ano", "año"]);
  });

  it("reads a decomposed diacritic as the letter it composes", () => {
    expect(getSuggestions("es", "co\u0301mo")[0]).toBe("cómo");
  });

  // Phones type `’`, and the lists write `'`.
  // @spec BAND-19
  it("reads a typed curly apostrophe as the straight one", () => {
    expect(getSuggestions("fr", "quelqu’un")[0]).toBe("quelqu'un");
    expect(getSuggestions("fr", "quelqu’")).toContain("quelqu'un");
  });

  // German writes `ss` where no `ß` is to hand, and Swiss German always does.
  // @spec BAND-18
  it("matches a typed ss to ß", () => {
    expect(getSuggestions("de", "strasse")[0]).toBe("Straße");
    expect(getSuggestions("de", "gross")).toContain("groß");
  });

  // The next key may be the second `s`.
  // @spec BAND-18
  it("matches the s a query ends on to ß, and no s before another letter", () => {
    expect(getSuggestions("de", "stras")).toContain("Straße");
    expect(getSuggestions("de", "strase")).not.toContain("Straße");
  });

  // @spec BAND-18
  it("matches a typed ae, oe and ue to ä, ö and ü", () => {
    expect(getSuggestions("de", "fuer")[0]).toBe("für");
    expect(getSuggestions("de", "schoen")).toContain("schön");
    expect(getSuggestions("de", "maed")).toContain("Mädchen");
  });

  // The index is keyed on a word's first two letters, and `Ärger` folds to `ar`.
  // @spec BAND-18
  it("matches a stand-in that opens the word", () => {
    expect(getSuggestions("de", "aerger")[0]).toBe("Ärger");
    expect(getSuggestions("de", "oel")).toContain("Öl");
    expect(getSuggestions("de", "uebung")[0]).toBe("Übung");
  });

  // `ae` is a stand-in for `ä` in `europaeer`, and `a` alone is in `europaer`.
  // @spec BAND-18
  it("tries a stand-in and the plain letter both", () => {
    expect(getSuggestions("de", "europaeer")).toContain("Europäer");
    expect(getSuggestions("de", "europaer")).toContain("Europäer");
  });

  // Italian writes the vowel and an apostrophe where no accent key is to hand.
  // @spec BAND-20
  it("matches an Italian vowel and apostrophe to the accented vowel", () => {
    expect(getSuggestions("it", "perche'")[0]).toBe("perché");
    expect(getSuggestions("it", "citta'")[0]).toBe("città");
    expect(getSuggestions("it", "cosi'")[0]).toBe("così");
    // A phone types the curly apostrophe (BAND-19).
    expect(getSuggestions("it", "perche’")[0]).toBe("perché");
  });

  // No keyboard has `œ` or `æ`, so French writes `oe` and `ae`.
  // @spec BAND-21
  it("matches French oe and ae to the ligature", () => {
    expect(getSuggestions("fr", "coeur")[0]).toBe("cœur");
    expect(getSuggestions("fr", "noe")).toContain("nœud");
    expect(getSuggestions("fr", "naev")).toContain("nævus");
    // The first letter of a pair that ends the query: the next key may finish it.
    expect(getSuggestions("fr", "ranco")).toContain("rancœur");
    // `œ` does not fold to `o`, so a word that opens on it is filed under `o` as well.
    expect(getSuggestions("fr", "o", 100)).toContain("œil");
    // A word written with `oe` keeps its own spelling.
    expect(getSuggestions("fr", "moelle")[0]).toBe("moelle");
  });

  // @spec BAND-18
  it("matches a typed ß only to ß", () => {
    const hits = getSuggestions("de", "straß");
    expect(hits).toContain("Straße");
    expect(hits.every((w) => w.toLowerCase().startsWith("straß"))).toBe(true);
  });
});

describe("Latin", () => {
  // Its list ends where B2 does, so it has no higher band to offer.
  // @spec BAND-2, BAND-4, BAND-22
  it("tops its bands where the others do, and ends at B2", () => {
    expect(getBandSummary("la", "cefr").map((b) => [b.key, b.count])).toEqual([
      ["A1", 1000], ["A2", 2000], ["B1", 3000], ["B2", 6000],
    ]);
    expect(getBand("la", "cefr", "C1")).toBeNull();
    const freq = getBandSummary("la", "freq");
    expect(freq.reduce((n, b) => n + b.count, 0)).toBe(12000);
    expect(freq.every((b) => b.count > 0)).toBe(true);
  });

  // @spec BAND-23
  it("reads length marks, ligatures and j as the list writes them", () => {
    expect(getSuggestions("la", "vīta")[0]).toBe("vita");
    expect(getSuggestions("la", "cæl")).toContain("caelum");
    expect(getSuggestions("la", "pœna")[0]).toBe("poena");
    expect(getSuggestions("la", "jam")[0]).toBe("iam");
    // Another language keeps its own.
    expect(asListed("vīta Jœæ", "en")).toBe("vīta Jœæ");
    expect(asListed("JŒÆ", "la")).toBe("IOeAe");
  });

  // @spec BAND-23
  it("matches a typed u to v, and a typed v only to v", () => {
    expect(getSuggestions("la", "uideo")[0]).toBe("video");
    expect(getSuggestions("la", "seruus")[0]).toBe("servus");
    expect(getSuggestions("la", "vrb")).toEqual([]);
    expect(getSuggestions("la", "u", 50)).toEqual(expect.arrayContaining(["ut", "video"]));
  });

  // Google writes `judex`, and the list `iudex`.
  // @spec BAND-9, BAND-23
  it("gives a Latin translation its level, however it is spelled", () => {
    expect(getLevel("la", "Judex")).toEqual(getLevel("la", "iudex"));
    expect(getLevel("la", "iudex")?.key).toBe("A1");
  });

  // @spec WIKT-8
  it("defines Latin words, and no others", async () => {
    expect((await getDefinitions("la", "Saepe"))?.[0]).toMatchObject({ pos: "adverb", text: expect.stringMatching(/^often/) });
    expect((await getDefinitions("la", "liber"))?.map((d) => d.pos)).toEqual(["adjective", "noun"]);
    expect(await getDefinitions("la", "__proto__")).toBeUndefined();
    expect(await getDefinitions("en", "a")).toBeUndefined();
  });
});

// @spec BAND-24
describe("names of people", () => {
  it("are in no band, and a lookup still finds them", () => {
    for (const [lang, name] of [["en", "Michael"], ["de", "Peter"], ["es", "Pablo"]] as const) {
      const word = getWord(lang, name)!;
      for (const view of ["cefr", "freq", "defining"] as const)
        expect(getBand(lang, view, word[view]!.key)!.words, `${name} ${view}`).not.toContain(name);
      expect(getSuggestions(lang, name, 5)).toContain(name);
      expect(getDefiningPoints(lang).words[word.rank - 1]).toBe(name);
    }
  });

  it("are not in a band's count", () => {
    for (const lang of SOURCE_LANGS) for (const view of ["cefr", "freq", "defining"] as const)
      for (const { key, count } of getBandSummary(lang, view))
        expect(count, `${lang} ${view} ${key}`).toBe(getBand(lang, view, key)!.words.length);
  });
});

// A defining level says how heavily the dictionary leans on a word when defining others,
// which is not a rank window and not a learning order.
describe("the defining view", () => {
  /** 1 to n, for the language's own count of levels. */
  const levelsOf = (lang: DefiningLang) =>
    Array.from({ length: DEFINING_LEVEL_COUNT[lang] }, (_, i) => i + 1);

  // @spec BAND-11
  it("is offered by every language but Latin", () => {
    expect(getBandSummary("la", "defining")).toEqual([]);
    expect(getBand("la", "defining", "D1")).toBeNull();
    expect(getBand("la", "defining", "none")).toBeNull();
    expect(getWord("la", "aqua")).not.toHaveProperty("defining");
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      expect(getBandSummary(lang, "defining").length, lang).toBeGreaterThan(0);
      expect(getWord(lang, DEFINING_EXAMPLE[lang])?.defining, lang).toBeDefined();
    }
  });

  // The other two views are total because every rank falls in a window. This one is total
  // only because `none` is offered as a band — a fifth of the list in Portuguese has no
  // level. A level the bands do not name would drop its words from the sum.
  // @spec BAND-12
  it("puts every word in a band, the unlevelled ones in `none`", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const bands = getBandSummary(lang, "defining");
      const sum = (v: Parameters<typeof getBandSummary>[1]) =>
        getBandSummary(lang, v).reduce((n, b) => n + b.count, 0);
      expect(sum("defining"), lang).toBe(sum("freq"));
      expect(bands.map((b) => b.key), lang).toEqual([...levelsOf(lang).map((l) => `D${l}`), "none"]);
    }
  });

  // The exact sizes move with every rebuild. So these limits are wide, and catch only levels that
  // went missing or piled up in the core.
  it("leaves most words with a level, and few of them in the core", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const share = (key: string) =>
        getBand(lang, "defining", key)!.words.length / getDefiningPoints(lang).words.length;
      expect(share("none"), lang).toBeGreaterThan(0);
      expect(share("none"), lang).toBeLessThan(0.3);
      expect(share("D1"), lang).toBeGreaterThan(0);
      expect(share("D1"), lang).toBeLessThan(0.05);
    }
  });

  // A wordier dictionary peels further, so each language has its own count.
  // Past D9 a level is a base-36 digit: D14 is stored as "e".
  // @spec BAND-15
  it("offers as many levels as the language's dictionary peels into", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const levels = getBandSummary(lang, "defining").filter((b) => b.key !== "none");
      expect(levels.map((b) => b.key), lang).toEqual(levelsOf(lang).map((l) => `D${l}`));
      expect(getDefiningPoints(lang).levelCount, lang).toBe(DEFINING_LEVEL_COUNT[lang]);
      expect(getBand(lang, "defining", `D${DEFINING_LEVEL_COUNT[lang] + 1}`), lang).toBeNull();
    }
  });

  // WCAG 3.1.4: the defining tabs fit only as abbreviations, so each carries a
  // spelled-out name for the tab to be called by.
  it("spells out every defining band, and abbreviates none of the others", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const bands = getBandSummary(lang, "defining");
      expect(bands.map((b) => b.name), lang).toEqual([
        ...levelsOf(lang).map((l) => `Defining level ${l}`),
        "No defining level",
      ]);
    }
    // The CEFR and frequency labels are words already, so they carry no second name.
    for (const view of ["cefr", "freq"] as const)
      expect(getBandSummary("pt", view).every((b) => b.name === undefined), view).toBe(true);
  });

  // D1 is the core the dictionary explains everything else with, so it is tiny and its
  // words are the commonest ones. `john` is in the list and has no level at all.
  it("answers a word with its level", () => {
    expect(getWord("pt", "água")?.defining?.key).toBe("D2");
    expect(getWord("pt", "ser")?.defining?.key).toBe("D1");
    expect(getWord("pt", "Michael")?.defining?.key).toBe("none");
    expect(getWord("it", "acqua")?.defining?.key).toBe("D3");
    expect(getWord("it", "essere")?.defining?.key).toBe("D1");
    expect(getWord("it", "ehi")?.defining?.key).toBe("none");
    expect(getWord("fr", "eau")?.defining?.key).toBe("D3");
    expect(getWord("fr", "être")?.defining?.key).toBe("D1");
    expect(getWord("fr", "messieurs")?.defining?.key).toBe("none");
    expect(getWord("es", "agua")?.defining?.key).toBe("D4");
    expect(getWord("es", "ser")?.defining?.key).toBe("D1");
    expect(getWord("es", "movilización")?.defining?.key).toBe("none");
    expect(getWord("de", "Wasser")?.defining?.key).toBe("D1");
    expect(getWord("de", "sein")?.defining?.key).toBe("D1");
    expect(getWord("de", "Sicherheitssystem")?.defining?.key).toBe("none");
    expect(getWord("en", "dog")?.defining?.key).toBe("D3");
    expect(getWord("en", "be")?.defining?.key).toBe("D1");
    expect(getWord("en", "anymore")?.defining?.key).toBe("none");
    // The dictionary spells it only with the ligature, so the other spelling takes its level.
    expect(getWord("fr", "caecum")?.defining?.key).toBe(getWord("fr", "cæcum")?.defining?.key);
    expect(getWord("fr", "œil")?.defining?.key).toBe("D3");
  });

  // The French Wiktionary writes `quelqu’un` with either apostrophe, and the list writes
  // `quelqu'un`. Portuguese hangs a pronoun on its verb, and both are uses: `chegar-se`
  // uses `chegar` and `se`, and `tê-la` uses `ter`, not the listed word `tê`.
  it("counts a use however its definition spells the word", () => {
    expect(getWord("fr", "quelqu'un")?.defining?.key).toBe("D1");
    expect(getWord("fr", "aujourd'hui")?.defining?.key).toBe("D4");
    expect(getWord("pt", "chegar")?.defining?.key).toBe("D2");
    expect(getWord("pt", "tê")?.defining?.key).toBe("D7");
    expect(getWord("pt", "lhe")?.defining?.key).toBe("D2");
  });

  // The Spanish Wiktionary's page for `proliferar` numbers two senses and leaves both
  // empty. The definitions of `hongo`, `musgo` and `proliferación` use the word. German
  // `anderen` and French `aux` are forms that Wiktionary files only under another word.
  // @spec BAND-17
  it("gives a level to a word that definitions use, whatever its own entry holds", () => {
    for (const [lang, w] of [
      ["es", "proliferar"], ["es", "introducir"], ["it", "casa"],
      ["fr", "aux"], ["de", "anderen"], ["en", "etc"],
    ] as const) expect(getWord(lang, w)?.defining?.key, `${lang} ${w}`).not.toBe("none");
    expect(getWord("es", "proliferar")?.defining?.key).toBe("D10");
  });

  // The scale measures what the dictionary leans on, not what a learner meets first, and
  // each language's example is the word that proves the two come apart: A1 vocabulary at
  // the bottom level, because no definition outside it is written in terms of "hello". The
  // figure's caption makes this claim, so every language it can be shown for has to back it.
  it("does not order words by difficulty", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const example = DEFINING_EXAMPLE[lang];
      expect(getWord(lang, example)?.cefr.key, example).toBe("A1");
      expect(getWord(lang, example)?.defining?.key, example).toBe(`D${DEFINING_LEVEL_COUNT[lang]}`);
    }
  });

  // The figure plots a point per levelled word, positioned by its index in `words`. One
  // char missing from `levels` would shift every point after it onto the wrong word.
  // @spec BAND-13
  it("serves the figure one level per ranked word", () => {
    for (const lang of SOURCE_LANGS.filter(hasDefining)) {
      const p = getDefiningPoints(lang);
      expect(p.levels, lang).toHaveLength(p.words.length);
      // The bands and the figure say the same about every word that both show.
      const shown = new Set(getBandSummary(lang, "freq").flatMap((b) => getBand(lang, "freq", b.key)!.words));
      for (const { key } of getBandSummary(lang, "defining")) {
        const digit = key === "none" ? "-" : Number(key.slice(1)).toString(36);
        expect(getBand(lang, "defining", key)!.words, `${lang} ${key}`)
          .toEqual(p.words.filter((w, i) => p.levels[i] === digit && shown.has(w)));
      }
    }
  });

  it("lists a band in frequency order", () => {
    const d1 = getBand("pt", "defining", "D1")!;
    expect(d1.words.slice(0, 4)).toEqual(["o", "de", "a", "que"]);
    const d1It = getBand("it", "defining", "D1")!;
    expect(d1It.words.slice(0, 4)).toEqual(["essere", "di", "e", "il"]);
    const d1Fr = getBand("fr", "defining", "D1")!;
    expect(d1Fr.words.slice(0, 4)).toEqual(["le", "être", "de", "il"]);
    const d1En = getBand("en", "defining", "D1")!;
    expect(d1En.words.slice(0, 4)).toEqual(["the", "I", "be", "to"]);
  });
});

describe("Wiktionary's translations", () => {
  // @spec WIKT-1, WIKT-6
  it("loads data for exactly the pairs the card asks for", () => {
    const beside = WIKTIONARY_LANGS.flatMap((s) => WIKTIONARY_LANGS.filter((t) => t !== s).map((t) => `${s}-${t}`));
    const standIn = [
      ...WIKTIONARY_LANGS.flatMap((l) => [`${l}-en`, `en-${l}`]),
      ...SOURCE_LANGS.filter((l) => l !== "la").map((l) => `${l}-la`),
    ];
    expect([...WIKTIONARY_PAIRS].sort()).toEqual([...beside, ...standIn].sort());
    for (const pair of WIKTIONARY_PAIRS) {
      const [source, target] = pair.split("-") as [(typeof SOURCE_LANGS)[number], string];
      // Each pair is one kind or the other, never both.
      expect(hasWiktionary(source, target) !== hasWiktionaryFallback(source, target), pair).toBe(true);
    }
    expect(hasWiktionary("de", "en")).toBe(false);
    expect(hasWiktionaryFallback("de", "en")).toBe(true);
    expect(hasWiktionaryFallback("en", "ja")).toBe(false);
    expect(hasWiktionaryFallback("en", "en")).toBe(false);
    expect(hasWiktionaryFallback("la", "la")).toBe(false);
  });

  it("answers null for a pair or a word it has nothing for", async () => {
    expect(await getWiktionary("es", "ja", "siesta")).toBeNull();
    expect(await getWiktionary("es", "de", "zzzzznotaword")).toBeNull();
    expect(await getWiktionary("es", "de", "__proto__")).toBeNull();
    expect(await getWiktionary("es", "de", "siesta")).toMatchObject({ title: "siesta" });
  });
});
