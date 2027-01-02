import { afterEach, describe, expect, it, vi } from "vitest";
import { getBand } from "@/lib/bands";
import { GET as wordGET } from "./word/[word]/route";
import { GET as suggestGET } from "./suggest/route";
import { GET as bandsGET } from "./bands/[view]/route";
import { GET as bandGET } from "./band/[view]/[key]/route";
import { GET as translateGET } from "./translate/[word]/route";
import { GET as wiktionaryGET } from "./wiktionary/[word]/route";
import { GET as definingGET } from "./defining/route";

// A guaranteed-present headword (the single most frequent) and an absent one.
const REAL = getBand("en", "freq", "1")!.words[0]!;
const REAL_ES = getBand("es", "freq", "1")!.words[0]!;
const MISSING = "zzzzznotaword";
const req = (url: string) => new Request(`http://test${url}`);
const promise = <T>(v: T) => Promise.resolve(v);

describe("GET /api/word/[word]", () => {
  // @spec ROUTE-8
  it("returns the word's bands and lowercases the param", async () => {
    const res = await wordGET(req("/api/word/X"), { params: promise({ word: REAL.toUpperCase() }) });
    expect(res.status).toBe(200);
    const info = await res.json();
    expect(info.word).toBe(REAL);
    expect(info.rank).toBe(1);
    expect(info.freq.key).toBe("1");
    expect(info.cefr.key).toBe("A1");
  });

  // @spec ROUTE-9
  it("404s for an unknown word", async () => {
    const res = await wordGET(req("/api/word/x"), { params: promise({ word: MISSING }) });
    expect(res.status).toBe(404);
  });

  it("looks the word up in the requested source language", async () => {
    const res = await wordGET(req(`/api/word/x?source=es`), { params: promise({ word: REAL_ES }) });
    expect(res.status).toBe(200);
    expect((await res.json()).word).toBe(REAL_ES);
  });

  // @spec ROUTE-9
  it("404s for an unknown source language", async () => {
    const res = await wordGET(req("/api/word/x?source=zz"), { params: promise({ word: REAL }) });
    expect(res.status).toBe(404);
  });

  // @spec FORM-4
  it("answers an inflected form with its base word, naming the form asked for", async () => {
    const res = await wordGET(req("/api/word/x"), { params: promise({ word: "Branched" }) });
    expect(res.status).toBe(200);
    const info = await res.json();
    expect(info.word).toBe("branch");
    expect(info.from).toBe("branched");
  });

  // @spec FORM-3
  it("does not call a word found as typed a redirect", async () => {
    const res = await wordGET(req("/api/word/x"), { params: promise({ word: REAL }) });
    expect((await res.json()).from).toBeUndefined();
  });

  // Phones type `’`, and the lists write `'`. The word is the same, so it is no redirect.
  // @spec BAND-19, FORM-3
  it("reads a typed curly apostrophe as the straight one", async () => {
    const res = await wordGET(req("/api/word/x?source=fr"), { params: promise({ word: "Quelqu’un" }) });
    const info = await res.json();
    expect(info.word).toBe("quelqu'un");
    expect(info.from).toBeUndefined();
  });

  // A pasted word can carry its accent as a letter of its own.
  // @spec BAND-19
  it("composes a decomposed diacritic before it looks the word up", async () => {
    const res = await wordGET(req("/api/word/x?source=es"), { params: promise({ word: "co\u0301mo" }) });
    expect((await res.json()).word).toBe("cómo");
  });

  const askDe = async (word: string) =>
    (await wordGET(req("/api/word/x?source=de"), { params: promise({ word }) })).json();

  // @spec FORM-7, FORM-8
  it("answers ss written for ß with the ß spelling, and says so", async () => {
    expect(await askDe("gross")).toMatchObject({ word: "groß", from: "gross", respelt: true });
  });

  // `busse` is a form of `Bus` and could be `Buße`, penance. `massen` could be `Maßen`.
  // @spec FORM-7, FORM-8
  it("answers with the more frequent word when a form and the ß spelling disagree", async () => {
    expect(await askDe("strasse")).toMatchObject({ word: "Straße", from: "strasse", respelt: true });
    expect(await askDe("massen")).toMatchObject({ word: "Masse", from: "massen" });
    const bus = await askDe("busse");
    expect(bus).toMatchObject({ word: "Bus", from: "busse" });
    expect(bus.respelt).toBeUndefined();
  });

  // The ß spelling `großen` is itself a form, of `groß`.
  // @spec FORM-7, FORM-8
  it("follows the ß spelling through the form list, and calls the answer a base form", async () => {
    const info = await askDe("grossen");
    expect(info).toMatchObject({ word: "groß", from: "grossen" });
    expect(info.respelt).toBeUndefined();
  });

  // German writes `ae`, `oe` and `ue` where no umlaut is to hand.
  // @spec FORM-7, FORM-8
  it("answers ae, oe and ue written for ä, ö and ü with the umlaut spelling", async () => {
    expect(await askDe("fuer")).toMatchObject({ word: "für", from: "fuer", respelt: true });
    expect(await askDe("maedchen")).toMatchObject({ word: "Mädchen", from: "maedchen", respelt: true });
    expect(await askDe("europaeer")).toMatchObject({ word: "Europäer", respelt: true });
  });

  // A Swiss keyboard has `ü` and no `ß`, so a word arrives with one letter and one stand-in.
  // @spec FORM-7
  it("reads a word typed partly with the letters and partly with their stand-ins", async () => {
    expect(await askDe("grüsse")).toMatchObject({ word: "Gruß", from: "grüsse" });
    expect(await askDe("gruesse")).toMatchObject({ word: "Gruß", from: "gruesse" });
  });

  // Two words can share one spelling with stand-ins, a pre-1996 spelling among them.
  // @spec FORM-7
  it("answers with the more frequent word when two share the spelling with stand-ins", async () => {
    expect(await askDe("ueberschuss")).toMatchObject({ word: "Überschuss", respelt: true });
    expect(await askDe("floesse")).toMatchObject({ word: "fließen", from: "floesse" });
  });

  // Italian writes the vowel and an apostrophe for a final accented vowel.
  // @spec FORM-7, FORM-8
  it("answers an Italian vowel and apostrophe with the accented spelling", async () => {
    const askIt = async (word: string) =>
      (await wordGET(req("/api/word/x?source=it"), { params: promise({ word }) })).json();
    expect(await askIt("perche'")).toMatchObject({ word: "perché", from: "perche'", respelt: true });
    expect(await askIt("gia'")).toMatchObject({ word: "già", respelt: true });
    // `sarà` is a form of `essere`, so the answer is its base word.
    const sara = await askIt("sara'");
    expect(sara).toMatchObject({ word: "essere", from: "sara'" });
    expect(sara.respelt).toBeUndefined();
  });

  // French writes `oe` and `ae` for `œ` and `æ`, which no keyboard has.
  // @spec FORM-7, FORM-8
  it("answers French oe and ae with the ligature", async () => {
    const askFr = async (word: string) =>
      (await wordGET(req("/api/word/x?source=fr"), { params: promise({ word }) })).json();
    expect(await askFr("coeur")).toMatchObject({ word: "cœur", from: "coeur", respelt: true });
    expect(await askFr("naevus")).toMatchObject({ word: "nævus", respelt: true });
    // `sœurs` is a form of `sœur`, so the answer is its base word.
    const soeurs = await askFr("soeurs");
    expect(soeurs).toMatchObject({ word: "sœur", from: "soeurs" });
    expect(soeurs.respelt).toBeUndefined();
  });

  // @spec FORM-3, FORM-7
  it("keeps a word spelt with ss that is an entry as typed", async () => {
    const info = await askDe("masse");
    expect(info.word).toBe("Masse");
    expect(info.from).toBeUndefined();
  });

  // Next decodes the param before the handler sees it, so a decode here would be a second
  // one — and would throw on anything holding a stray percent.
  // @spec ROUTE-7
  it("treats the param as already decoded", async () => {
    const res = await wordGET(req("/api/word/x"), { params: promise({ word: "%" }) });
    expect(res.status).toBe(404);
  });
});

describe("GET /api/suggest", () => {
  it("returns prefix matches, honoring the limit", async () => {
    const res = await suggestGET(req("/api/suggest?q=th&limit=3"));
    const words = (await res.json()) as string[];
    expect(words.length).toBeLessThanOrEqual(3);
    expect(words.every((w) => w.startsWith("th"))).toBe(true);
  });

  // Unbounded, one lookup hands back the query's whole prefix bucket.
  // @spec ROUTE-11
  it("clamps a limit asking for more than a dropdown's worth", async () => {
    const res = await suggestGET(req("/api/suggest?q=a&limit=1000000000"));
    expect(((await res.json()) as string[]).length).toBeLessThanOrEqual(50);
  });

  // @spec ROUTE-11
  it("falls back to the default for a limit that is not a count", async () => {
    for (const qs of ["limit=abc", "limit=-1", "limit="]) {
      const res = await suggestGET(req(`/api/suggest?q=a&${qs}`));
      const words = (await res.json()) as string[];
      expect(words.length).toBeGreaterThan(0);
      expect(words.length).toBeLessThanOrEqual(8);
    }
  });
});

describe("GET /api/bands/[view]", () => {
  it("returns a summary for each view", async () => {
    for (const view of ["freq", "cefr"]) {
      const res = await bandsGET(req("/api/bands/x"), { params: promise({ view }) });
      expect(res.status).toBe(200);
      const summary = await res.json();
      expect(summary.length).toBe(6);
      expect(summary.every((b: { count: number }) => b.count > 0)).toBe(true);
    }
  });

  // @spec ROUTE-9
  it("404s for an unknown view", async () => {
    const res = await bandsGET(req("/api/bands/x"), { params: promise({ view: "nope" }) });
    expect(res.status).toBe(404);
  });
});

// A gtx dt=bd response: translation segments, then dictionary groups of scored entries.
function mockGtx(translation: string, pos: string, entries: [string, number][]) {
  const body = [
    [[translation, "x", null, null, 1]],
    [[pos, entries.map(([t]) => t), entries.map(([t, s]) => [t, [], null, s])]],
  ];
  return vi.fn(async () => new Response(JSON.stringify(body)));
}

const translate = (word: string, qs: string) =>
  translateGET(req(`/api/translate/x?${qs}`), { params: promise({ word }) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// This route answers by calling Google, so what it declines to forward matters as much as
// what it returns: unguarded it is a general-purpose translation relay on our own quota.
describe("GET /api/translate/[word] input", () => {
  // @spec GATE-5
  const refuses = async (word: string, qs: string) => {
    const upstream = vi.fn(async () => new Response("[]"));
    vi.stubGlobal("fetch", upstream);
    const res = await translate(word, qs);
    expect(res.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  };

  // @spec GATE-1
  it("refuses arbitrary text, which is what a word is not", async () => {
    await refuses("the quick brown fox jumps over the lazy dog", "source=en&target=es");
  });

  // @spec GATE-1
  it("refuses a word longer than any the corpora hold", async () => {
    await refuses("a".repeat(65), "source=en&target=es");
  });

  // @spec GATE-4
  it("refuses a target that is not a language code", async () => {
    await refuses("water", "source=en&target=notalanguage");
  });

  // @spec GATE-3
  it("refuses a source we do not index, and Latin, which the card never sends", async () => {
    await refuses("water", "source=zz&target=es");
    await refuses("saepe", "source=la&target=en&dict=1");
  });

  // @spec GATE-4
  it("still takes any language Google does as a target", async () => {
    vi.stubGlobal("fetch", mockGtx("水", "noun", [["水", 0.6]]));
    expect((await translate("water", "source=en&target=ja&dict=1")).status).toBe(200);
  });
});

// Google ranks a translation's alternatives by confidence, not difficulty, so the card badges
// each with its level in the language it's written in — "casa" A1 beside "domicilio" B1.
describe("GET /api/translate/[word] levels", () => {
  it("levels every dictionary term in the target language", async () => {
    vi.stubGlobal("fetch", mockGtx("casa", "noun", [["casa", 0.6], ["domicilio", 0.02]]));
    const { levels } = await (await translate("residence", "source=en&target=es&dict=1")).json();
    expect(levels.casa.key).toBe("A1");
    expect(levels.casa.rank).toBeGreaterThan(0);
    expect(levels.domicilio.key).not.toBe("A1");
  });

  it("levels the plain translation too, which is all there is without a dictionary", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([[["casa", "x"]]]))));
    const { levels } = await (await translate("house", "source=en&target=es")).json();
    expect(levels.casa.key).toBe("A1");
  });

  // Only the six indexed languages have a word list to place a term in.
  // @spec BAND-9
  it("leaves the terms unlevelled for a language we don't index", async () => {
    vi.stubGlobal("fetch", mockGtx("水", "noun", [["水", 0.6]]));
    const { levels } = await (await translate("water", "source=en&target=ja&dict=1")).json();
    expect(levels).toEqual({});
  });

  // "constructor" is an ordinary English headword. Keyed on an object literal it looked
  // already-seen, because `in` walks the prototype chain, and so never got a badge.
  it("levels a term that shares a name with an Object.prototype key", async () => {
    vi.stubGlobal("fetch", mockGtx("constructor", "noun", [["constructor", 0.6]]));
    const { levels } = await (await translate("constructor", "source=es&target=en&dict=1")).json();
    expect(Object.hasOwn(levels, "constructor")).toBe(true);
    expect(levels.constructor.rank).toBeGreaterThan(0);
  });

  // Phrases and words the list has no headword for are ordinary, and go unbadged.
  it("skips a term the target language has no entry for", async () => {
    vi.stubGlobal("fetch", mockGtx("navaja", "noun", [["navaja", 0.6], ["navajuela", 0.5]]));
    const { levels } = await (await translate("penknife", "source=en&target=es&dict=1")).json();
    expect(levels.navaja).toBeDefined();
    expect(levels.navajuela).toBeUndefined();
  });
});

// The gate decides what is forwarded; these two are what the route does with what it
// forwarded, and with what came back.
describe("GET /api/translate/[word] output", () => {
  const urlOf = (f: ReturnType<typeof vi.fn>) => new URL(String(f.mock.calls[0]![0]));

  // Google failing is not this app failing. hostile-input.test.ts sweeps for 5xx with a
  // healthy upstream, so nothing else here looks at an unhealthy one.
  // @spec GATE-6
  it("answers 502 when the upstream call fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await translate("water", "source=en&target=es")).status).toBe(502);
  });

  /** An answer as Google sends it, from the URL it ended at. */
  const answer = (body: string, status: number, type: string, url: string) => {
    const res = new Response(body, { status, headers: { "content-type": type } });
    Object.defineProperty(res, "url", { value: url });
    return res;
  };

  // A refusal is intermittent and Hobby keeps an hour of logs, so the 502 has to say it.
  // @spec GATE-8
  it("says what Google answered, in the log and the 502, and never the word", async () => {
    const refusal = answer(
      "<html>unusual traffic</html>",
      429,
      "text/html; charset=UTF-8",
      "https://www.google.com/sorry/index?continue=translate&q=fernweh",
    );
    vi.stubGlobal("fetch", vi.fn(async () => refusal));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await translate("Fernweh", "source=de&target=en");
    expect(res.status).toBe(502);
    const body = await res.text();
    expect(body).toBe("upstream error: 429 text/html; charset=UTF-8 from www.google.com/sorry/index");
    const line = log.mock.calls.map((c) => c.join(" ")).find((l) => l.startsWith("[translate]"));
    expect(line).toBe("[translate] de->en 429 text/html; charset=UTF-8 from www.google.com/sorry/index");
    expect(`${body} ${line}`.toLowerCase()).not.toContain("fernweh");
  });

  // Next caches a 200, so this is the refusal that would otherwise go unexplained.
  // @spec GATE-8
  it("counts an HTML page at the end of a redirect as a failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer("<html>captcha</html>", 200, "text/html", "https://www.google.com/sorry/index")),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await translate("water", "source=en&target=es");
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("upstream error: 200 text/html from www.google.com/sorry/index");
  });

  // @spec GATE-8
  it("names the error that stopped the call, by its name and code alone", async () => {
    const reset = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(reset)));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await translate("water", "source=en&target=es");
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("upstream error: TypeError ECONNRESET");
  });

  // @spec GATE-7
  it("lowercases the word, for a stable answer and a warmer cache", async () => {
    const upstream = mockGtx("agua", "noun", [["agua", 0.6]]);
    vi.stubGlobal("fetch", upstream);
    const res = await translate("Water", "source=en&target=es");
    expect(urlOf(upstream).searchParams.get("q")).toBe("water");
    expect((await res.json()).word).toBe("water");
  });

  // dt=bd is casing-sensitive — "Tiefe" is depth, "tiefe" is deep — so the casing is the
  // question being asked.
  // @spec GATE-7
  it("keeps the casing when asking for the dictionary block", async () => {
    const upstream = mockGtx("depth", "noun", [["depth", 0.6]]);
    vi.stubGlobal("fetch", upstream);
    const res = await translate("Tiefe", "source=de&target=en&dict=1");
    expect(urlOf(upstream).searchParams.get("q")).toBe("Tiefe");
    expect((await res.json()).word).toBe("Tiefe");
  });
});

// Between two languages that are not English, Google's dictionary is empty and its plain
// translation of a bare word is weak, so the meaning comes through English.
describe("GET /api/translate/[word] between two languages that are not English", () => {
  const dictOf = (pos: string, entries: [string, number][]) => [
    [[entries[0]![0], "x", null, null, 1]],
    [[pos, entries.map(([t]) => t), entries.map(([t, s]) => [t, [], null, s])]],
  ];
  // Google's answers by pair, and the pairs the route asked for, in order.
  const google = (answers: Record<string, unknown>) =>
    vi.fn(async (url: string | URL) => {
      const u = new URL(String(url));
      return new Response(JSON.stringify(answers[`${u.searchParams.get("sl")}-${u.searchParams.get("tl")}`] ?? [[]]));
    });
  const asked = (f: ReturnType<typeof google>) =>
    f.mock.calls.map(([url]) => {
      const u = new URL(String(url));
      return `${u.searchParams.get("sl")}-${u.searchParams.get("tl")}`;
    });

  // @spec GATE-9
  it("asks through English, and not for the plain translation it would not show", async () => {
    const f = google({ "es-en": dictOf("noun", [["water", 0.5]]), "en-de": dictOf("noun", [["Wasser", 0.5]]) });
    vi.stubGlobal("fetch", f);
    const res = await translate("agua", "source=es&target=de&dict=1");
    expect((await res.json()).groups).toEqual([{ pos: "noun", terms: ["Wasser"] }]);
    expect(asked(f)).toEqual(["es-en", "en-de"]);
  });

  // @spec GATE-9
  it("asks for the plain translation where English yields nothing to go through", async () => {
    const f = google({ "es-en": dictOf("noun", [["friend", 0.004]]), "es-de": [[["Freund", "x", null, null, 1]]] });
    vi.stubGlobal("fetch", f);
    const res = await translate("amigo", "source=es&target=de&dict=1");
    expect((await res.json()).translation).toBe("Freund");
    expect(asked(f)).toEqual(["es-en", "es-de"]);
  });

  // @spec GATE-10
  it("answers Latin from the dictionary", async () => {
    vi.stubGlobal("fetch", google({ "en-la": dictOf("noun", [["manus", 0.5]]) }));
    const res = await translate("hand", "source=en&target=la&dict=1");
    expect((await res.json()).groups).toEqual([{ pos: "noun", terms: ["manus"] }]);
  });

  // @spec GATE-10
  it("withholds the plain translation into Latin", async () => {
    vi.stubGlobal("fetch", google({ "en-la": [[["text", "text", null, null, 1]]] }));
    const res = await translate("text", "source=en&target=la&dict=1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ translation: "", groups: [], senses: [] });
  });

  // @spec GATE-10
  it("asks for no plain translation into Latin where English yields nothing", async () => {
    const f = google({ "es-en": dictOf("noun", [["friend", 0.004]]) });
    vi.stubGlobal("fetch", f);
    const res = await translate("amigo", "source=es&target=la&dict=1");
    expect(await res.json()).toMatchObject({ translation: "", groups: [] });
    expect(asked(f)).toEqual(["es-en"]);
  });
});

describe("GET /api/band/[view]/[key]", () => {
  it("returns a band's words in frequency order", async () => {
    const res = await bandGET(req("/api/band/x/x"), { params: promise({ view: "cefr", key: "A1" }) });
    expect(res.status).toBe(200);
    const band = await res.json();
    expect(band.key).toBe("A1");
    expect(band.words.slice(0, 2)).toEqual(["the", "I"]);
  });

  // @spec ROUTE-9
  it("404s for an unknown band or view", async () => {
    const bad = await bandGET(req("/api/band/x/x"), { params: promise({ view: "cefr", key: "Z9" }) });
    expect(bad.status).toBe(404);
    const badView = await bandGET(req("/api/band/x/x"), { params: promise({ view: "nope", key: "A1" }) });
    expect(badView.status).toBe(404);
  });
});

describe("GET /api/wiktionary/[word]", () => {
  const ask = (word: string, query: string) =>
    wiktionaryGET(req(`/api/wiktionary/x?${query}`), { params: promise({ word }) });

  // @spec WIKT-1, BAND-9
  it("answers Wiktionary's terms with their levels in the target language", async () => {
    const res = await ask("siesta", "source=es&target=de");
    expect(res.status).toBe(200);
    const { terms, title, levels } = await res.json();
    expect(terms).toEqual(expect.arrayContaining(["Siesta", "Nickerchen"]));
    expect(title).toBe("siesta");
    expect(levels.Nickerchen).toMatchObject({ rank: expect.any(Number) });
  });

  // @spec WIKT-5
  it("answers from committed data, calling no one", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const res = await ask("Wasser", "source=de&target=es");
    expect((await res.json()).terms).toContain("agua");
    expect(spy).not.toHaveBeenCalled();
  });

  // @spec ROUTE-8
  it("lowercases the param, and links the page the way Wiktionary titles it", async () => {
    const { terms, title } = await (await ask("WASSER", "source=de&target=es")).json();
    expect(terms).toContain("agua");
    expect(title).toBe("Wasser");
  });

  // @spec WIKT-5, WIKT-6
  it("answers the pairs with English from committed data too", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const into = await (await ask("Wasser", "source=de&target=en")).json();
    expect(into.terms).toContain("water");
    expect(into.levels.water).toMatchObject({ key: "A1" });
    const from = await (await ask("water", "source=en&target=es")).json();
    expect(from.terms).toContain("agua");
    expect(from.title).toBe("water");
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers no terms for a pair or a word it has none for", async () => {
    for (const [word, query] of [
      ["siesta", "source=es&target=ja"],
      [MISSING, "source=es&target=de"],
      ["siesta", "source=es&target=__proto__"],
    ] as const) {
      const res = await ask(word, query);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ terms: [], title: null, levels: {} });
    }
  });

  // @spec ROUTE-9
  it("404s for an unknown source language", async () => {
    expect((await ask("siesta", "source=xx&target=de")).status).toBe(404);
  });
});

// An answer from committed data is the same for every visitor until the next deploy, and
// Vercel's CDN keys its cache on the deployment. So it may serve the answer again itself.
describe("what Vercel's CDN may keep", () => {
  const kept = (res: Response) => res.headers.get("Vercel-CDN-Cache-Control");
  const word = (w: string) => wordGET(req("/api/word/x"), { params: promise({ word: w }) });

  // @spec HEAD-6
  it("keeps every answer read from committed data, found or not", async () => {
    const answers = [
      await word(REAL),
      await word(MISSING),
      await word("branched"),
      await suggestGET(req("/api/suggest?q=wat")),
      await bandsGET(req("/api/bands/x"), { params: promise({ view: "cefr" }) }),
      await bandGET(req("/api/band/x/x"), { params: promise({ view: "cefr", key: "A1" }) }),
      await bandGET(req("/api/band/x/x"), { params: promise({ view: "cefr", key: "Z9" }) }),
      await definingGET(req("/api/defining?source=de")),
      await wiktionaryGET(req("/api/wiktionary/x?source=es&target=de"), { params: promise({ word: "siesta" }) }),
      await wordGET(req("/api/word/x?source=xx"), { params: promise({ word: REAL }) }),
    ];
    expect(answers.map((r) => r.status)).toEqual([200, 404, 200, 200, 200, 200, 404, 200, 200, 404]);
    for (const res of answers) expect(kept(res)).toMatch(/^max-age=\d+$/);
  });

  // @spec HEAD-6
  it("keeps an answer Google gave, and never a failure", async () => {
    vi.stubGlobal("fetch", mockGtx("agua", "noun", [["agua", 0.5]]));
    const answered = await translate("water", "source=en&target=es");
    expect(answered.status).toBe(200);
    expect(kept(answered)).toMatch(/^max-age=\d+$/);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await translate("water", "source=en&target=es");
    expect(failed.status).toBe(502);
    expect(kept(failed)).toBeNull();
  });
});

describe("Latin", () => {
  const word = async (w: string, source = "la") =>
    (await wordGET(req(`/api/word/x?source=${source}`), { params: promise({ word: w }) })).json();

  // @spec WIKT-8
  it("answers a word with its English definitions, and a form with its base word's", async () => {
    expect((await word("aqua")).definitions[0]).toMatchObject({ pos: "noun", text: expect.stringMatching(/water/) });
    expect(await word("tulit")).toMatchObject({ word: "fero", from: "tulit", definitions: [{ pos: "verb" }] });
    expect(await word("water", "en")).not.toHaveProperty("definitions");
  });

  // @spec BAND-23, FORM-7
  it("reads the spellings Latin editions use", async () => {
    for (const w of ["vīta", "VITA"]) expect(await word(w), w).toMatchObject({ word: "vita" });
    expect(await word("jam")).not.toHaveProperty("from");
    expect(await word("uideo")).toMatchObject({ word: "video", from: "uideo", respelt: true });
    // A form in the same spelling: `vidit`.
    expect(await word("uidit")).toMatchObject({ word: "video", from: "uidit" });
  });

  // @spec BAND-11, ROUTE-9
  it("404s for the defining view", async () => {
    const view = promise({ view: "defining" });
    expect((await bandsGET(req("/api/bands/x?source=la"), { params: view })).status).toBe(404);
    expect((await bandGET(req("/api/band/x/x?source=la"), { params: promise({ view: "defining", key: "D1" }) })).status).toBe(404);
    expect((await definingGET(req("/api/defining?source=la"))).status).toBe(404);
  });
});
