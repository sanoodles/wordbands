// Builds `data/wordbands.<code>.json` for each source language except Latin: a word ranking by
// frequency, and the limits of the frequency and CEFR bands.
//
//   tsx scripts/build-bands.ts [lang]   # one language, or all if omitted
//
// Each ranking is the mean of two sources: a subtitle list, and wordfreq. A lemma
// list and Wiktionary merge each inflected form into its base word: go, goes, going, went -> go.
//
// The CEFR limits come from the median ranks of the English CEFR-J Wordlist. Every language
// uses the same limits. docs/build-filters.md holds the measured agreement.
//
// README.md lists the input files of each language, and where each one comes from.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type FreqSource, norm, readSubtitles, readWordfreq } from "./frequencies";

const here = dirname(fileURLToPath(import.meta.url));
const data = (f: string) => resolve(here, "../data", f);
const input = (f: string) => resolve(here, "../data/inputs", f);

interface BandDef {
  key: string;
  label: string;
  /** Inclusive 1-based rank range; `max: null` = open-ended top band. */
  min: number;
  max: number | null;
}

// Frequency view: rank bands, the standard vocabulary-pedagogy "K-bands".
const FREQ_BANDS: BandDef[] = [
  { key: "1", label: "Top 1,000", min: 1, max: 1000 },
  { key: "2", label: "1,001–2,000", min: 1001, max: 2000 },
  { key: "3", label: "2,001–3,000", min: 2001, max: 3000 },
  { key: "4", label: "3,001–5,000", min: 3001, max: 5000 },
  { key: "5", label: "5,001–10,000", min: 5001, max: 10000 },
  { key: "6", label: "10,001+", min: 10001, max: null },
];

// The limits up to B2 fit the median ranks of CEFR-J, which ends there. C1 and C2 continue the
// trend: each limit is about twice the one before.
//
// No list reaches `rare`. It has no end, so every rank is in a band and `getWord` always finds
// one.
// @spec BAND-1, BAND-2
const CEFR_BANDS: BandDef[] = [
  { key: "A1", label: "A1 · Beginner", min: 1, max: 1000 },
  { key: "A2", label: "A2 · Elementary", min: 1001, max: 3000 },
  { key: "B1", label: "B1 · Intermediate", min: 3001, max: 6000 },
  { key: "B2", label: "B2 · Upper-intermediate", min: 6001, max: 12000 },
  { key: "C1", label: "C1 · Advanced", min: 12001, max: 25000 },
  { key: "C2", label: "C2 · Proficiency", min: 25001, max: 50000 },
  { key: "rare", label: "Rare · beyond C2", min: 50001, max: null },
];

// Past this rank most subtitle words are junk, so a dictionary has to vouch for a word (see
// `dictGate`). docs/build-filters.md says what was measured.
// @spec FILTER-4
const DICT_GATE = 25000;

// Below about 10 occurrences, the OpenSubtitles lists are mostly noise. English does not use
// this, because its SUBTLEX column is per million words, not a count.
const MIN_COUNT = 10;

// Subtitles are dialogue, so formal and technical words hardly occur in them. So each word's
// rank comes from the mean of its subtitle frequency and its wordfreq frequency.
// docs/build-filters.md holds what else was measured.
// @spec FILTER-11
// Where wordfreq's own large lists end, in occurrences per million.
const FLOOR_PM = 0.01;
// The lists end where C2 ends. Written German's compounds would otherwise make its list several
// times longer.
// @spec BAND-16
const LIST_END = 50000;
// A left part that starts this many different words is an elision (`l'`, `dell'`, `j'`)
// rather than the front of one word (`aujourd'hui`).
const ELISION_MIN_STARTS = 50;
// A form this many times as frequent as the lemma Wiktionary files it under, and not spelt
// as that lemma plus an ending, is a different word that happens to be spelt like that
// form: `atores` (actors) under the verb `atorar`, `áfrica` under `áfrico`.
const FORM_MAX_RATIO = 10;
// How many times as often as its rivals a word must be written for a form to merge into it:
// `getroffen` is filed under `treffen` and the rare `triefen`.
const FOLD_MIN_RATIO = 10;
const ROMAN = /^m{0,4}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;

/**
 * Split a word at its apostrophes, unless the language writes it whole. With `keep`, each left
 * part keeps its apostrophe, so the word test rejects `l'` and `dell'`.
 */
function splitApostrophes(pm: Map<string, number>, whole: Set<string>, keep: boolean): Map<string, number> {
  const out = new Map<string, number>();
  const add = (w: string, f: number) => out.set(w, (out.get(w) ?? 0) + f);
  for (const [w, f] of pm) {
    if (!w.includes("'") || whole.has(w)) {
      add(w, f);
      continue;
    }
    const parts = w.split("'");
    parts.forEach((p, i) => {
      if (p) add(keep && i < parts.length - 1 ? `${p}'` : p, f);
    });
  }
  return out;
}

/** The asked spellings hunspell refuses, in one call. */
function hunspellRefuses(asked: string[], dictBase: string | string[]): Set<string> {
  const dict = [dictBase].flat().map(input).join(",");
  const r = spawnSync("hunspell", ["-d", dict, "-l"], {
    input: asked.join("\n") + "\n",
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (r.error) throw new Error(`hunspell could not run: ${r.error.message}`);
  return new Set(r.stdout.split(/\r?\n/).filter(Boolean));
}

/**
 * Maps a word to its standard spelling: Swiss `strasse` -> `straße`, pre-1996 `daß` -> `dass`.
 * Only a word that the spell checker refuses moves. If several spellings fit, the most frequent
 * wins. With `rarer`, a word moves only if the new spelling is at least as frequent, or never
 * occurs. `rarer` protects another word in use, and a spelling that nobody writes is none: only
 * Swiss sources write `ostpreussische`, and it still moves to `ostpreußische`.
 * @spec FILTER-15
 */
function respellings(
  tokens: Iterable<string>,
  { pairs, rarer }: { pairs: [string, string][]; rarer: boolean },
  dictBase: string | string[],
  pm: (w: string) => number,
): Map<string, string> {
  const alternatives = new Map<string, string[]>();
  for (const t of tokens) {
    const out = new Set<string>();
    for (const [a, b] of pairs) {
      for (const [from, to] of [[a, b], [b, a]] as const) {
        const at: number[] = [];
        for (let i = t.indexOf(from); i >= 0; i = t.indexOf(from, i + from.length)) at.push(i);
        // A word holds two or three at most; past that the swaps outnumber what they find.
        if (!at.length || at.length > 3) continue;
        for (let mask = 1; mask < 1 << at.length; mask++) {
          let s = t;
          for (let j = at.length - 1; j >= 0; j--) {
            if (mask & (1 << j)) s = s.slice(0, at[j]) + to + s.slice(at[j]! + from.length);
          }
          out.add(s);
        }
      }
    }
    if (out.size) alternatives.set(t, [...out]);
  }
  const refused = spellRejects([...new Set([...alternatives.keys(), ...[...alternatives.values()].flat()])], dictBase);
  const moves = new Map<string, string>();
  for (const [t, alts] of alternatives) {
    if (!refused.has(t)) continue;
    const taken = alts.filter((a) => !refused.has(a));
    if (!taken.length) continue;
    const to = taken.reduce((x, y) => (pm(y) > pm(x) ? y : x));
    if (!rarer || pm(to) >= pm(t) || pm(to) === 0) moves.set(t, to);
  }
  return moves;
}

interface Lexicon {
  heads: string[];
  names: string[];
  abbrev: string[];
  forms: [string, string][];
  places: string[];
  given: string[];
  surnames: string[];
  invariable: string[];
}

// Parts of web addresses, which are not vocabulary. They rank by the subtitles alone, or wordfreq
// would put `http` in A2.
const WEB_TOKENS = ["http", "https", "www", "html"];

function readLexicon(code: string): Lexicon {
  const file = input(`lexicon.${code}.json`);
  if (!existsSync(file)) throw new Error(`lexicon.${code}.json is missing from data/inputs/: run build:lexicon`);
  return JSON.parse(readFileSync(file, "utf8")) as Lexicon;
}

interface LangConfig {
  code: string;
  freq: FreqSource;
  lemmaFile: string;
  /** Single-grapheme tokens that are real words in this language (else dropped as noise). */
  singleLetterOk: Set<string>;
  /** Multi-letter subtitle/contraction remnants this corpus lists as standalone "words". */
  fragments: Set<string>;
  /**
   * If a form has several lemmas, take the one that is written most often, and let an
   * invariable word keep its own entry (`FILTER-20`, `FILTER-21`). Without this, the lemma
   * list's first lemma wins, which measured better for German and English.
   */
  lemmaByUse?: boolean;
  /** Forms the rules file under the wrong word, each to its word or to itself (`FILTER-22`). */
  exceptions?: Map<string, string>;
  /**
   * Merge a headword of the lemma list that Wiktionary files only as a form (`FILTER-23`).
   * German's list heads `gesagt` and `kleine` beside `sagen` and `klein`.
   */
  foldForms?: boolean;
  /** Sample words for the build report (word -> rank spot-check). */
  spotChecks: string[];
  /**
   * A Leipzig Corpora sentences file, one `id<TAB>sentence` a line. The build reads from it
   * which words the language capitalizes in the middle of a sentence. Without it, every word is
   * lowercase.
   */
  casingFile?: string;
  /** Determiners, for the name filter: a common noun follows one, a personal name rarely does. */
  determiners?: Set<string>;
  /**
   * Pronouns that this language joins to a verb with a hyphen: "diz-me", "donne-moi". The build
   * merges such a form into the verb. It compares whole segments, so "guarda-chuva" stays a
   * word.
   */
  clitics?: Set<string>;
  /**
   * Pronouns that this language writes onto the end of a verb: "matarlos", "offrirti". `first`
   * are those that another can follow, as in "dámelo". `hosts`
   * are the verb forms that can take one: the ending, what to put back to get the whole form, and
   * the infinitives it belongs to. Without them, "castrone" would be "castro" and "ne".
   */
  joined?: { pronouns: string[]; first: string[]; hosts: [end: RegExp, whole: string, infinitive: RegExp][]; except?: RegExp };
  /** Verb endings that follow a mesoclitic pronoun ("contar-te-ia" = contar + te + ia). */
  mesoEndings?: Set<string>;
  /** Compounds ending in something spelled like a clitic, kept whole. */
  cliticExceptions?: Set<string>;
  /**
   * Past this rank, a word stays only if the dictionaries know it, because most of the words
   * there are names, foreign words and misspellings. It also drops some real words, such as
   * "préventivement".
   */
  dictGate?: number;
  /**
   * The names of the Hunspell dictionaries in `data/inputs/`, which check the words before rank
   * `DICT_GATE` (see `spellRejects`). Portuguese and English need two each, because each has
   * two standard spellings.
   */
  spellDict?: string | string[];
  /**
   * Keeps a word that `spellDict` refuses, if the lemma list and Wiktionary both head it and
   * these dictionaries do not hold it. Only Spanish gains from it: in the other languages, such
   * words are mostly foreign words or an old spelling.
   */
  spareUnless?: string[];
  /**
   * Pairs of letters that one spelling of the language writes for the other: `ss` for `ß`, `oe`
   * for `œ`. See `respellings`.
   *
   * `rarer` is for German, where it keeps the name `Russ` out of `Ruß`. French cannot use it,
   * because `belle-soeur` is written more often than `belle-sœur`.
   */
  respell?: { pairs: [string, string][]; rarer: boolean };
  /**
   * How this language builds a compound or a derived word inside one word, for
   * `makeVouchMorphology`: the letters that join two parts, the prefixes and the suffixes.
   */
  morphology?: {
    links: string[];
    prefixes: string[];
    suffixes: string[];
    /** Real parts shorter than `MORPH_MIN_PART`, which the splitter would otherwise refuse. */
    shortParts: Set<string>;
  };
}

/** `form>lemma` pairs, for `exceptions`. */
const pairsOf = (s: string) =>
  new Map(s.trim().split(/\s+/).map((p) => p.split(">") as [string, string]));

const LANGS: Record<string, LangConfig> = {
  en: {
    code: "en",
    freq: { file: "subtlex.csv", format: "csv", wordCol: "Word", freqCol: "SUBTLWF", perMillion: true },
    lemmaFile: "lemma-en.txt",
    exceptions: pairsOf(`
      as>as more>more most>most least>least yeah>yeah hi>hi nope>nope thanks>thanks
      willing>willing data>data media>media politics>politics physics>physics
      clothes>clothes clothing>clothing pants>pants trousers>trousers pajamas>pajamas
      panties>panties scissors>scissors goods>goods headquarters>headquarters
      barracks>barracks corps>corps mars>mars
    `),
    dictGate: DICT_GATE,
    // In `en/` of LibreOffice/dictionaries. `en_US` alone refuses `honour` and `realise`.
    spellDict: ["en_US", "en_GB"],
    singleLetterOk: new Set(["a", "i"]),
    fragments: new Set(["re", "ll", "ve", "em", "im", "n", "st", "nd", "rd", "th"]),
    spotChecks: ["the", "be", "water", "government", "philosophy", "entropy", "photosynthesis"],
    casingFile: "casing-en.txt",
    determiners: new Set([
      "the", "a", "an", "this", "that", "these", "those",
      "my", "your", "his", "her", "its", "our", "their",
      "some", "any", "no", "every", "each", "another",
    ]),
  },
  es: {
    code: "es",
    freq: { file: "freq-es.txt", format: "list", wordCol: 0, freqCol: 1, minCount: MIN_COUNT },
    lemmaFile: "lemma-es.txt",
    lemmaByUse: true,
    exceptions: pairsOf(`
      un>uno nos>nos son>ser sones>sones era>ser esto>este he>haber des>dar sé>saber ven>venir ande>andar cabe>caber
      volando>volar sentado>sentar forzado>forzar temblando>temblar mamando>mamar tiritando>tiritar
      medido>medir abundo>abundar aposta>apostar zafo>zafar estados>estado compras>compra
      entradas>entrada llamadas>llamada heridas>herida gafas>gafas
      metas>meta apuestas>apuesta molesta>molestar crea>crear
      una>uno unas>uno vete>ir adecuado>adecuado apropiado>apropiado divertido>divertido
      privada>privado james>james charles>charles pete>pete bruce>bruce parís>parís roma>roma
      gracias>gracias vacaciones>vacaciones celos>celos modales>modales afueras>afueras
      cosquillas>cosquillas señorita>señorita doña>doña computadora>computadora fruta>fruta
      cruce>cruce suele>soler suelen>soler verse>ver afecta>afectar hechos>hecho vueltas>vuelta
      salidas>salida subidas>subida jugadas>jugada vistas>vista
      pasa>pasar mira>mirar dije>decir haya>haber trata>tratar pienso>pensar cuesta>costar
      tomo>tomar saca>sacar toca>tocar queda>quedar dejo>dejar debe>deber vaya>ir deja>dejar
      resulta>resultar deje>dejar alegro>alegrar salga>salir supe>saber manda>mandar quita>quitar
      busco>buscar muera>morir recibí>recibir calla>callar acepto>aceptar abra>abrir sobra>sobrar
      pega>pegar empiece>empezar basa>basar enseña>enseñar grita>gritar comparte>compartir
      miente>mentir salva>salvar rodea>rodear saluda>saludar conserva>conservar escriba>escribir
      ve>ver dolar>dólar llama>llamar habla>hablar espera>esperar escucha>escuchar gana>ganar busca>buscar
      ganas>ganas sobras>sobras piensos>piensos tomos>tomos
    `),
    dictGate: DICT_GATE,
    // In `es/`, which has one file per country. docs/build-filters.md says why only this one.
    spellDict: "es_ES",
    singleLetterOk: new Set(["a", "y", "o", "e", "u"]),
    fragments: new Set(),
    spotChecks: ["de", "ser", "agua", "gobierno", "filosofía", "entropía"],
    casingFile: "casing-es.txt",
    // The checker lacks `dislexia` and `pescadería`. Without the English dictionaries, `country`
    // and `light` would pass too.
    spareUnless: ["en_US", "en_GB"],
    joined: {
      pronouns: ["me", "te", "se", "lo", "la", "los", "las", "le", "les", "nos", "os"],
      first: ["me", "te", "se", "nos", "os"],
      // Any longer form than "di" has a written accent before a pronoun, unless it ends in r, ndo or
      // d: "pásala". So "pasarela" is no verb. Each "n" makes a plural, because "ayuda" is a noun
      // too, and "ayudan" is not.
      hosts: [
        [/(?<=r|ndo|d)$/, "", /[aeií]r(se)?$/],
        [/(?<=^[^aeiouáéí]*[aeiouáéí]n?)$/, "", /[aeií]r(se)?$/],
        [/(?<=^[^aeiouáéí]*[aeéá])$/, "n", /[aeií]r(se)?$/],
        [/(?<=[áéíóú].*([ae]n?|mos))$/, "", /[aeií]r(se)?$/],
        [/(?<=[áéíóú].*[ae])$/, "n", /[aeií]r(se)?$/],
        // "vámonos" is "vamos" and "nos".
        [/(?<=[áéíóú].*mo)$/, "s", /[aeií]r(se)?$/],
        [/(?<=^ha)z$/, "cen", /hacer$/],
        [/(?<=^sal)$/, "en", /salir$/],
      ],
    },
    determiners: new Set([
      "el", "la", "los", "las", "lo", "un", "una", "unos", "unas",
      "del", "al", "este", "esta", "estos", "estas", "ese", "esa", "esos", "esas",
      "mi", "tu", "su", "mis", "tus", "sus", "nuestro", "nuestra", "cada", "otro", "otra",
    ]),
  },
  fr: {
    code: "fr",
    freq: { file: "freq-fr.txt", format: "list", wordCol: 0, freqCol: 1, minCount: MIN_COUNT },
    lemmaFile: "lemma-fr.txt",
    lemmaByUse: true,
    exceptions: pairsOf(`
      vous>vous nous>nous soit>être pu>pouvoir pus>pouvoir sus>savoir faite>faire faites>faire
      dites>dire forte>fort belles>beau différentes>différent certaines>certain
      coordonnées>coordonnée regonfle>regonfler joignant>joindre gavé>gaver
      tue>tuer vis>vivre avions>avion sortes>sorte voies>voie
      couches>couche pensées>pensée données>donnée
      cela>cela discours>discours concours>concours
      secours>secours tapis>tapis chut>chut chine>chine
      fils>fils sens>sens cours>cours bois>bois bus>bus fonds>fonds parcours>parcours
      recours>recours compromis>compromis remords>remords mépris>mépris environs>environs
      épouse>épouse hélas>hélas missions>mission revenus>revenu vins>vin entrées>entrée
      reprises>reprise revues>revue vues>vue communes>commune boite>boîte fonde>fonder
    `),
    dictGate: DICT_GATE,
    // In `fr_FR/dictionaries/`. It is Dicollecte's *classique* list.
    spellDict: "fr",
    // Not `ae` for `æ`: French writes `supernovae` and `personae`, though its checker takes
    // only the ligature.
    respell: { pairs: [["oe", "œ"]], rarer: false },
    singleLetterOk: new Set(["à", "a", "y"]),
    fragments: new Set(["sync"]),
    spotChecks: ["de", "être", "eau", "gouvernement", "philosophie", "entropie"],
    casingFile: "casing-fr.txt",
    // Elided forms ("l'eau") tokenize as one word, so they can't precede — the
    // non-elided determiners carry the test.
    determiners: new Set([
      "le", "la", "les", "un", "une", "des", "du", "au", "aux",
      "ce", "cet", "cette", "ces", "mon", "ma", "mes", "ton", "ta", "tes",
      "son", "sa", "ses", "notre", "votre", "leur", "leurs", "chaque", "autre",
    ]),
    clitics: new Set([
      // Inverted subjects ("est-ce", "avez-vous"), with the euphonic t of "a-t-il".
      "je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles", "ce", "t",
      // Imperative objects ("donne-moi", "vas-y").
      "moi", "toi", "lui", "leur", "le", "la", "les", "en", "y",
      // Not pronouns, but joined the same way ("jour-là"). A word that Wiktionary heads stays
      // whole ("celui-là").
      "là", "ci",
    ]),
    cliticExceptions: new Set(["rendez-vous", "garde-à-vous"]),
  },
  de: {
    code: "de",
    freq: { file: "freq-de.txt", format: "list", wordCol: 0, freqCol: 1, minCount: MIN_COUNT },
    lemmaFile: "lemma-de.txt",
    foldForms: true,
    exceptions: pairsOf(`
      wegen>wegen trotz>trotz falls>falls offenbar>offenbar einst>einst äußerst>äußerst
      mittels>mittels anstelle>anstelle mitten>mitten anfangs>anfangs rechts>rechts
      namens>namens weiter>weiter schade>schade nähe>nähe weile>weile klappe>klappe
      dauer>dauer presse>presse stärke>stärke eile>eile wärme>wärme kürze>kürze
      zugriff>zugriff aufstieg>aufstieg anstand>anstand nachfrage>nachfrage butter>butter
      sahne>sahne schweiß>schweiß scheiße>scheiße jeans>jeans gelangen>gelangen
      platten>platte betriebe>betrieb siebten>siebt
      vorsitzender>vorsitzender vorsitzende>vorsitzender vorsitzenden>vorsitzender
      vorsitzendem>vorsitzender überlebende>überlebender überlebenden>überlebender
      überlebender>überlebender angehört>angehören
      gefangener>gefangener gefangene>gefangener gefangenen>gefangener gefangenem>gefangener
      vorgesetzter>vorgesetzter vorgesetzte>vorgesetzter vorgesetzten>vorgesetzter
      vorgesetztem>vorgesetzter verbündeter>verbündeter verbündete>verbündeter
      verbündeten>verbündeter verbündetem>verbündeter angeklagter>angeklagter
      angeklagte>angeklagter angeklagten>angeklagter
      geschworener>geschworener geschworene>geschworener geschworenen>geschworener
      beauftragter>beauftragter beauftragte>beauftragter
      beauftragten>beauftragter schalte>schalten
      dachte>denken dachten>denken dachtest>denken dachtet>denken dacht>denken gedacht>denken
      gehört>gehören gehörte>gehören gefällt>gefallen gebracht>bringen angekommen>ankommen
      gefahren>fahren gebeten>bitten verbracht>verbringen verbrachte>verbringen
      angeboten>anbieten verpasst>verpassen vermisst>vermissen passierte>passieren
      schicke>schicken zieh>ziehen heiße>heißen gleiche>gleich wahre>wahr nette>nett
      blaue>blau dunkle>dunkel
    `),
    dictGate: DICT_GATE,
    // In `de/`. It is igerman98.
    spellDict: "de_DE_frami",
    respell: { pairs: [["ss", "ß"]], rarer: true },
    morphology: {
      links: ["", "s", "es", "n", "en", "er", "e", "ns"],
      prefixes: ["ver", "be", "ent", "er", "zer", "ab", "an", "auf", "aus", "ein",
        "vor", "um", "über", "unter", "durch", "mit", "nach", "zu", "un", "miss"],
      suffixes: ["igkeit", "lichkeit", "heit", "keit", "ung", "schaft", "lich", "isch",
        "bar", "los", "haft", "tum", "nis", "ling", "chen", "lein", "erei", "ismus", "ität"],
      shortParts: new Set(["amt", "art", "bad", "bau", "end", "tag", "weg", "zug",
        "ton", "tor", "uhr", "ort"]),
    },
    singleLetterOk: new Set(),
    fragments: new Set(),
    spotChecks: ["ich", "sein", "wasser", "regierung", "philosophie", "entropie"],
    casingFile: "casing-de.txt",
    determiners: new Set([
      "der", "die", "das", "den", "dem", "des",
      "ein", "eine", "einen", "einem", "einer", "eines",
      "kein", "keine", "keinen", "keinem", "keiner",
      "mein", "dein", "sein", "ihr", "unser", "euer",
      "diese", "dieser", "dieses", "diesem", "diesen",
    ]),
  },
  pt: {
    code: "pt",
    freq: { file: "freq-pt.txt", format: "list", wordCol: 0, freqCol: 1, minCount: MIN_COUNT },
    lemmaFile: "lemma-pt.txt",
    lemmaByUse: true,
    exceptions: pairsOf(`
      quer>querer duas>dois dous>dois dês>dar devera>dever nego>negar acelerando>acelerar
      duzentas>duzentos trezentas>trezentos quatrocentas>quatrocentos quinhentas>quinhentos
      seiscentas>seiscentos setecentas>setecentos oitocentas>oitocentos novecentas>novecentos
      mundos>mundo mentes>mente pacas>paca precisa>precisar temo>temer ama>amar amas>amar
      dados>dado estados>estado compras>compra peças>peça vendas>venda ouvidos>ouvido pares>par
      feridas>ferida apostas>aposta meias>meia
      precisas>precisar metas>meta china>china coordenadas>coordenada
      cinco>cinco trinta>trinta nós>nós
      pelo>pelo pela>pelo pelos>pelo pelas>pelo desse>desse dessa>desse desses>desse dessas>desse
      deste>deste desta>deste destes>deste destas>deste disto>disto
      paris>paris charles>charles pete>pete adam>adam rose>rose
      ato>ato atos>ato correto>correto correta>correto corretos>correto corretas>correto
      equipe>equipe equipes>equipe graças>graças parabéns>parabéns férias>férias óculos>óculos
      controle>controle controles>controle ira>ira cabine>cabine quarenta>quarenta vaca>vaca
      vacas>vaca transplante>transplante reles>reles vice>vice sozinho>sozinho sozinha>sozinho
      sozinhos>sozinho sozinhas>sozinho partidos>partido termos>termo vias>via postos>posto
      milhares>milhar entradas>entrada completa>completo bilhões>bilhão
    `),
    dictGate: DICT_GATE,
    // In `pt_PT/` and `pt_BR/`. The first alone refuses `econômico`, and the second `económico`.
    spellDict: ["pt_PT", "pt_BR"],
    singleLetterOk: new Set(["a", "o", "e", "é", "à", "á"]),
    fragments: new Set(["pt-subs", "pt-pt"]),
    spotChecks: ["que", "ser", "água", "governo", "filosofia", "entropia"],
    casingFile: "casing-pt.txt",
    determiners: new Set([
      "o", "a", "os", "as", "um", "uma", "uns", "umas",
      "do", "da", "dos", "das", "no", "na", "nos", "nas", "ao", "à",
      "este", "esta", "esse", "essa", "aquele", "aquela",
      "meu", "minha", "seu", "sua", "nosso", "nossa", "cada", "outro", "outra",
    ]),
    clitics: new Set([
      "me", "te", "se", "lhe", "lhes", "nos", "vos",
      // Direct objects, plus the -lo/-no allomorphs taken after -r and after a nasal.
      "o", "a", "os", "as", "lo", "la", "los", "las", "no", "na", "nas",
      // Contracted indirect+direct pairs ("dá-mo" = dá + me + o).
      "mo", "ma", "mos", "mas", "to", "ta", "tos", "tas", "lho", "lha", "lhos", "lhas",
    ]),
    mesoEndings: new Set([
      "ei", "ás", "á", "emos", "eis", "ão",
      "ia", "ias", "íamos", "íeis", "iam",
    ]),
  },
  it: {
    code: "it",
    freq: { file: "freq-it.txt", format: "list", wordCol: 0, freqCol: 1, minCount: MIN_COUNT },
    lemmaFile: "lemma-it.txt",
    lemmaByUse: true,
    exceptions: pairsOf(`
      dei>del degli>del dello>del delle>della dai>dal dagli>dal dallo>dal dalle>dalla
      ai>al agli>al allo>al alle>alla nei>nel negli>nel nello>nel nelle>nella
      sui>sul sugli>sul sullo>sul sulle>sulla coi>col sia>essere fa>fare vuoi>volere cogli>cogliere
      allargando>allargare giusta>giusto faziosi>fazioso faziose>fazioso superbe>superbo vie>via
      san>san salve>salve manca>mancare manchi>mancare usa>usare ferma>fermare fermi>fermare
      date>dare prese>prendere fidi>fidare morti>morto minima>minimo parenti>parente
      contanti>contante abitanti>abitante
      saluti>saluto partite>partita promesse>promessa ferite>ferita
      sentite>sentire sali>salire onde>onda uccise>uccidere
      visto>vedere visti>vedere viste>vedere sette>sette bei>bello coloro>coloro
      farci>fare triste>triste tristi>triste rosa>rosa rose>rosa alan>alan
      incinta>incinta incinte>incinta sci>sci ipotesi>ipotesi tesi>tesi serie>serie venti>venti
      spasso>spasso orlo>orlo galla>galla accidenti>accidenti occhiali>occhiali
      migliore>migliore migliori>migliore maggiori>maggiore seguenti>seguente
      partecipanti>partecipante manifestanti>manifestante emergenti>emergente piante>pianta
      alimenti>alimento entrate>entrata passi>passo
    `),
    dictGate: DICT_GATE,
    // In `it_IT/`.
    spellDict: "it_IT",
    singleLetterOk: new Set(["a", "e", "è", "i", "o"]),
    fragments: new Set(["srt"]),
    spotChecks: ["di", "essere", "acqua", "società", "filosofia", "entropia"],
    casingFile: "casing-it.txt",
    joined: {
      // Most of these are nouns and adjectives: "negoziale". So "guardale" stays too.
      except: /[ai](le|ne)$/,
      pronouns: ["mi", "ti", "si", "ci", "vi", "lo", "la", "li", "le", "ne", "gli"],
      first: ["me", "te", "se", "ce", "ve", "glie", "mi", "ci", "vi"],
      hosts: [
        // "farlo" is "fare" and "lo", and "porsi" is "porre" and "si".
        [/r$/, "re", /re$/],
        [/r$/, "rre", /rre$/],
        [/(?<=ndo|iamo|te)$/, "", /re$/],
        // By the infinitive or the plural, because "porta", "unite" and "leggi" are also nouns or
        // adjectives.
        [/te$/, "re", /re$/],
        [/(?<=a)$/, "re", /are$/],
        [/i$/, "ono", /[ei]re$/],
        [/(?<=i)$/, "", /[ei]re$/],
        // "dimmi" and "fallo" double the consonant.
        [/(?<=^(di|da|fa|sta))[mtcln]$/, "re", /re$/],
        [/(?<=^va)[mtcln]$/, "", /re$/],
      ],
    },
    determiners: new Set([
      "il", "lo", "la", "i", "gli", "le", "un", "uno", "una",
      "del", "dello", "della", "dei", "degli", "delle", "al", "alla", "nel", "nella",
      "questo", "questa", "questi", "queste", "quel", "quella",
      "mio", "mia", "tuo", "tua", "suo", "sua", "nostro", "ogni", "altro", "altra",
    ]),
  },
};

// A token must start and end with a letter (any script), allowing internal
// apostrophes/hyphens — so clitic remnants like French "l'"/"qu'" are rejected while
// "aujourd'hui" survives.
const WORD_OK = /^\p{L}([\p{L}'-]*\p{L})?$/u;

function makeClean(cfg: LangConfig) {
  return (w: string | undefined): string | null => {
    if (!w) return null;
    w = w.trim().toLowerCase();
    if (!WORD_OK.test(w) || cfg.fragments.has(w)) return null;
    if ([...w].length === 1 && !cfg.singleLetterOk.has(w)) return null;
    return w;
  };
}

/**
 * Removes the pronouns joined to a verb: "diz-me" -> "diz", "a-t-il" -> "a". Portuguese can put
 * the pronoun inside the verb ("contar-te-ia"), so the verb ending after it goes too. Returns
 * null if there is nothing to remove.
 * @spec FILTER-1, FILTER-2
 */
function declitic(w: string, cfg: LangConfig): string | null {
  if (!cfg.clitics || !w.includes("-") || cfg.cliticExceptions?.has(w)) return null;
  const p = w.split("-");
  let end = p.length;
  if (end === 3 && cfg.clitics.has(p[1]!) && cfg.mesoEndings?.has(p[2]!)) end = 1;
  else while (end > 1 && cfg.clitics.has(p[end - 1]!)) end--;
  return end === p.length ? null : p.slice(0, end).join("-");
}

/**
 * The verb that a word is, with one or two pronouns written onto it: "dámelo" -> "dar". Null if it
 * is no such word. `lemmaOf` names the lemma of a known form.
 * @spec FILTER-25
 */
function joinedVerb(w: string, cfg: LangConfig, lemmaOf: (form: string) => string | null): string | null {
  const { pronouns, first, hosts } = cfg.joined!;
  const strip = (s: string, ends: string[]) => ends.filter((p) => s.endsWith(p)).map((p) => s.slice(0, -p.length));
  const once = strip(w, pronouns);
  // Two pronouns before one: "dímelo" is "di", "me" and "lo", and not "dime" and "lo".
  for (const rest of [...once.flatMap((s) => strip(s, first)), ...once]) {
    if (rest.length < 2) continue;
    for (const [end, whole, infinitive] of hosts) {
      if (!end.test(rest)) continue;
      const form = rest.replace(end, whole);
      // The accent is there only because of the pronoun: "ayúdame" is "ayuda" and "me".
      const plain = form.normalize("NFD").replace(/[\u0300\u0301]/g, "").normalize("NFC");
      for (const f of [form, plain]) {
        const lemma = lemmaOf(f);
        if (lemma !== null && infinitive.test(lemma)) return lemma;
      }
    }
  }
  return null;
}

// Portuguese drops the infinitive's -r before -lo/-la and accents the vowel
// ("fazer" + "o" -> "fazê-lo"), so the bare stem needs it back to be a word again.
const STEM_REPAIR: [RegExp, string][] = [[/á$/, "ar"], [/ê$/, "er"], [/ô$/, "or"]];

// --- Casing: a lowercase word -> its capitalized spelling. A word that is absent stays
// lowercase.
//
// Three sources decide, in this order:
//
//   1. The Leipzig sentences: how often the word has a capital in the middle of a sentence. The
//      first word of a sentence does not count, because it always has one.
//   2. The lemma list, for a word the sentences hardly hold, and only if the list has one spelling.
//   3. The spell checker, for a word that neither of them decides. It gets a capital if the checker
//      accepts it only with one.
//
// One threshold serves every language.
const CASING_MIN_SHARE = 0.7;
const CASING_MIN_COUNT = 5;
// \p{L}, not [^\W\d_]: JavaScript's \W is ASCII even under the u flag, so that class
// would split `Mejía` into `Mej` and `a`, and no accented word would be measured.
const CASING_TOKEN = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;

// A word that is used with and without a capital, such as "Essen" (food) and "essen" (to eat),
// is one entry, but the card translates both spellings. This is how often the rarer spelling
// must occur. A low value only costs a lookup, because the card drops a line that adds nothing.
const HOMOGRAPH_MIN_COUNT = 100;
const HOMOGRAPH_MIN_SHARE = 0.1;

// Subtitles hold many personal names. A name is dropped only if the other two signals agree:
// the lemma list keeps surnames that are also words ("Koch"), and the casing keeps short words
// that are also names ("von"). So the filter needs a casing file.
const NAMES_FILE = "names.txt";
// Above this rank a hit is far likelier to be a loanword noun missing from the lemma
// list ("Boss", "Sheriff") than a name, so leave the head alone.
// @spec FILTER-5
const NAME_RANK_FLOOR = 1000;
const NAME_CAP_SHARE = 0.9;
const NAME_MIN_OBS = 5;
// Rescue: michmech misses plenty of ordinary nouns ("Kuss", "Fass", "Geduld"), and many
// are surnames too. Taking a determiner this often marks a common noun, not a name.
const NAME_DET_SHARE = 0.1;

let namesCache: Set<string> | null = null;
const loadNames = () =>
  (namesCache ??= new Set(
    readFileSync(input(NAMES_FILE), "utf8")
      .split(/\r?\n/)
      .map((l) => l.replace(/^﻿/, "").trim().toLowerCase())
      .filter(Boolean),
  ));

const isAllCaps = (w: string) => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
const isCapped = (w: string) => w[0] !== w[0]!.toLowerCase();
const topKey = (counts: Map<string, number>) =>
  [...counts].sort((a, b) => b[1] - a[1])[0]![0];

interface CorpusStat {
  tot: number;
  cap: number;
  /** occurrences directly after a determiner — a common noun takes them, a name doesn't */
  det: number;
  /** capitalized spelling -> count, to pick the dominant display form */
  forms: Map<string, number>;
}

function corpusCasing(file: string, determiners: Set<string>): Map<string, CorpusStat> {
  const stat = new Map<string, CorpusStat>();
  for (const line of readFileSync(input(file), "utf8").split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const toks = line.slice(tab + 1).match(CASING_TOKEN);
    if (!toks) continue;
    for (let i = 1; i < toks.length; i++) { // skip toks[0]: sentence-initial
      const w = toks[i]!;
      const key = w.toLowerCase();
      let s = stat.get(key);
      if (!s) stat.set(key, (s = { tot: 0, cap: 0, det: 0, forms: new Map() }));
      s.tot++;
      if (determiners.has(toks[i - 1]!.toLowerCase())) s.det++;
      if (isCapped(w) && !isAllCaps(w)) {
        s.cap++;
        s.forms.set(w, (s.forms.get(w) ?? 0) + 1);
      }
    }
  }
  return stat;
}

// The lemma list's own casings: lowercase key -> its (non-ALL-CAPS) spellings. German
// lists a capitalized spelling for nouns, so this is an authoritative "is there a noun
// with this spelling" signal.
function lemmaSpellings(pairs: [string, string][]): Map<string, Set<string>> {
  const spellings = new Map<string, Set<string>>();
  for (const [lemma] of pairs) {
    if (!lemma || isAllCaps(lemma)) continue;
    const key = lemma.toLowerCase();
    let s = spellings.get(key);
    if (!s) spellings.set(key, (s = new Set()));
    s.add(lemma);
  }
  return spellings;
}

// Unambiguous authoritative casing: key -> its single capitalized spelling.
function dictCasing(spellings: Map<string, Set<string>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, forms] of spellings) {
    if (forms.size === 1 && isCapped([...forms][0]!)) out.set(key, [...forms][0]!);
  }
  return out;
}

// Casing display forms + case-homograph variants for a language.
// @spec FILTER-6, FILTER-7
function buildCasing(pairs: [string, string][], corpus: Map<string, CorpusStat>): {
  casing: Map<string, string>;
  variants: Map<string, string[]>;
  corpus: Map<string, CorpusStat>;
} {
  const spellings = lemmaSpellings(pairs);
  const dict = dictCasing(spellings);
  const casing = new Map<string, string>();
  for (const key of new Set([...corpus.keys(), ...dict.keys()])) {
    const c = corpus.get(key);
    if (c && c.tot >= CASING_MIN_COUNT) {
      if (c.cap / c.tot >= CASING_MIN_SHARE) casing.set(key, topKey(c.forms)); // corpus decisive
    } else if (dict.has(key)) {
      casing.set(key, dict.get(key)!); // rare tail: authoritative dictionary
    }
  }

  // Case-homographs: both casings genuinely used mid-sentence AND the lemma list has a
  // capitalized spelling — i.e. the capitalized form is a real common noun, not a
  // surname ("Klein") or a sentence/quote-capitalized adjective ("schwarz"). Store both
  // spellings, more frequent casing first, for the card to translate separately.
  const hasNoun = (key: string) => [...(spellings.get(key) ?? [])].some(isCapped);
  const variants = new Map<string, string[]>();
  for (const [key, c] of corpus) {
    const low = c.tot - c.cap;
    const minority = Math.min(c.cap, low);
    if (c.cap === 0 || minority < HOMOGRAPH_MIN_COUNT || minority / c.tot < HOMOGRAPH_MIN_SHARE) continue;
    if (!hasNoun(key)) continue;
    const capForm = topKey(c.forms);
    variants.set(key, c.cap >= low ? [capForm, key] : [key, capForm]);
  }
  return { casing, variants, corpus };
}

// --- Truncated lemma stems.
//
// The lemma list files some words under a stem that is not a word: "jed" for jede, jeden and
// jeder. The entry then moves to the form that the corpus writes.
// @spec FILTER-8
const STEM_MIN_FORM = 20;

/** Stem headword -> the form actually written, for headwords that are not words at all. */
function stemRepairs(
  formsOf: Map<string, string[]>,
  loneTarget: (head: string, form: string) => string | null,
  corpus: Map<string, CorpusStat>,
  dictBase: string | string[],
): Map<string, string> {
  const seen = (w: string) => corpus.get(w)?.tot ?? 0;
  const candidates = new Map<string, string>();
  for (const [head, forms] of formsOf) {
    // A lone form that is a word of its own takes the entry: the lemma list files
    // `aujourd'hui` under `aujourd'huie` and nothing else, and Wiktionary heads it.
    const lone = forms.length === 1 ? loneTarget(head, forms[0]!) : null;
    // Every form extending the headword is what marks it a stem rather than a word with
    // inflections: "Dach" does not extend "dachen", so a miscombined entry is left alone.
    if (lone === null && forms.length < 2) continue;
    if (lone === null && !forms.every((f) => f.startsWith(head) && f.length > head.length)) continue;
    const best = lone ?? forms.reduce((a, b) => (seen(b) > seen(a) ? b : a));
    if (seen(best) < STEM_MIN_FORM) continue;
    candidates.set(head, best);
  }
  // Only a dictionary can tell which of these is not a word. The corpus cannot, because German
  // adjectives nearly always have an ending: bare "afrikanisch" is as rare as "jed".
  const notWords = spellRejects([...candidates.keys()], dictBase);
  return new Map([...candidates].filter(([head]) => notWords.has(head)));
}

/**
 * The words before rank `DICT_GATE` that a spell checker rejects. Past that rank the checker is
 * the wrong test, because it lacks many rare but real words.
 *
 * A word is rejected only if the checker refuses it both with and without a capital, because
 * the list may hold a German noun in lowercase.
 * @spec FILTER-9
 */
function spellRejects(words: string[], dictBase: string | string[]): Set<string> {
  const bases = [dictBase].flat();
  for (const base of bases) {
    for (const ext of [".dic", ".aff"]) {
      if (existsSync(input(base) + ext)) continue;
      throw new Error(`${base}${ext} is missing from data/inputs/ (see README.md)`);
    }
  }
  // hunspell takes several dictionaries comma-separated and accepts a word any of them
  // holds, which is how one language spans two orthographies.
  const dict = bases.map(input).join(",");
  const ask = (spell: (w: string) => string) => {
    const asked = words.map(spell);
    const r = spawnSync("hunspell", ["-d", dict, "-l"], {
      input: asked.join("\n") + "\n",
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
    // ENOENT means that hunspell is not installed. Without this error, the build would keep
    // every word.
    if (r.error) throw new Error(`hunspell could not run: ${r.error.message}`);
    // It echoes the spelling it was given, so a casing's answer is read back by position.
    const bad = new Set(r.stdout.split(/\r?\n/).filter(Boolean));
    return new Set(words.filter((w, i) => bad.has(asked[i]!)));
  };
  const casings = [(w: string) => w, (w: string) => w.charAt(0).toUpperCase() + w.slice(1)];
  // Refused only where both casings were refused, so the answers intersect.
  let refused: Set<string> | undefined;
  for (const casing of casings) {
    const bad = ask((w) => casing(w.toLowerCase()));
    const seen = refused;
    refused = seen ? new Set([...bad].filter((w) => seen.has(w))) : bad;
    if (refused.size === 0) return refused;
  }
  return refused ?? new Set<string>();
}

// --- Word formation, the second way past `dictGate`.
//
// German writes compounds as one word and keeps making new ones, such as "Bananenbrotrezept",
// so no list can hold them all. The build accepts a word if it can split it by the rules of
// `morphology`.
// @spec FILTER-10
const MORPH_MIN_PART = 4;
const MORPH_MAX_PARTS = 3;

/**
 * Whether the language's word formation explains a word that the lemma list lacks.
 *
 * The head of a compound and the stem of a derivation must be lemmas, or inflected forms would
 * pass too: "rettungsbooten" splits on "booten".
 *
 * The split itself is never shown, so a wrong split of a real word does no harm. But names
 * split too ("carleton" is carl+ton), so a part that is a name and not in the lemma list
 * rejects the word.
 */
function makeVouchMorphology(cfg: LangConfig, isHeadword: Set<string>, known: (w: string) => boolean) {
  const m = cfg.morphology;
  if (!m) return () => false;
  const names = loadNames();
  const okPart = (p: string) => p.length >= MORPH_MIN_PART || m.shortParts.has(p);
  const okHead = (p: string) => okPart(p) && isHeadword.has(p);
  const okMod = (p: string) => okPart(p) && known(p);

  const split = (w: string, depth = 0): string[] | null => {
    if (depth >= MORPH_MAX_PARTS - 1) return null;
    for (let i = w.length - 1; i >= MORPH_MIN_PART; i--) {
      const head = w.slice(i);
      if (!okHead(head)) continue;
      for (const link of m.links) {
        if (link && !w.slice(0, i).endsWith(link)) continue;
        const mod = link ? w.slice(0, i - link.length) : w.slice(0, i);
        if (mod.length < MORPH_MIN_PART) continue;
        if (okMod(mod)) return [mod, head];
        const deeper = split(mod, depth + 1);
        if (deeper) return [...deeper, head];
      }
    }
    return null;
  };
  const derived = (w: string) => m.suffixes.some((s) => {
    if (!w.endsWith(s) || w.length - s.length < MORPH_MIN_PART) return false;
    const stem = w.slice(0, -s.length);
    return [stem, stem + "e", stem + "en", stem + "er", stem.replace(/e$/, "")].some((t) => isHeadword.has(t));
  });
  const prefixed = (w: string) => m.prefixes.some((p) =>
    w.startsWith(p) && w.length - p.length >= MORPH_MIN_PART && isHeadword.has(w.slice(p.length)));

  return (w: string) => {
    const parts = split(w);
    if (parts) return !parts.some((p) => names.has(p) && !isHeadword.has(p));
    return derived(w) || prefixed(w);
  };
}

/**
 * Maps an inflected form to its entry in the list, for every form that the corpus writes:
 * "branched" -> "branch", "jede" -> "jeder".
 *
 * It uses the merge's own `lemmaOf`, so a form opens the entry that its frequency was added to.
 * If a filter dropped that entry, the form opens another form of the same word that is still in
 * the list. docs/build-filters.md says why the map does not choose by rank.
 * @spec FORM-1, FORM-2, FORM-3
 */
function formsMap(
  formsOf: Map<string, string[]>,
  rankOf: Map<string, number>,
  lemmaOf: (w: string) => string,
  attested: Set<string>,
): Record<string, string> {
  // A dropped lemma's surviving representative: the form of its entry ranked highest.
  const chaseOf = new Map<string, string>();
  for (const [head, forms] of formsOf) {
    if (rankOf.has(head)) continue;
    let best: string | null = null, bestRank = Infinity;
    for (const f of forms) {
      const r = rankOf.get(f);
      if (r !== undefined && r < bestRank) { best = f; bestRank = r; }
    }
    if (best) chaseOf.set(head, best);
  }

  // Keyed on what the corpus writes, not on what the lemma list holds: the lists carry
  // productive morphology nobody types ("abinha", "aes"), which would double this for
  // nothing.
  const out: Record<string, string> = {};
  for (const form of attested) {
    if (rankOf.has(form)) continue; // findable already
    const lemma = lemmaOf(form);
    const target = rankOf.has(lemma) ? lemma : chaseOf.get(lemma);
    if (target !== undefined && target !== form) out[form] = target;
  }
  return out;
}

function buildLang(cfg: LangConfig) {
  const clean = makeClean(cfg);
  const lex = readLexicon(cfg.code);
  // Wiktionary writes the curly apostrophe, as in `aujourd’hui`, and `norm` the straight one.
  const wiktHeads = new Set(lex.heads.map((h) => h.replaceAll("’", "'")));

  // The lemma list as written, `lemma<TAB>form`, and every word it writes in either column.
  // The name filter and the numeral test consult it alone.
  const listPairs: [string, string][] = [];
  for (const line of readFileSync(input(cfg.lemmaFile), "utf8").split(/\r?\n/)) {
    const [lemma, form] = line.replace(/^﻿/, "").split("\t");
    if (lemma && form) listPairs.push([lemma, form]);
  }
  const listed = new Set(listPairs.flat().map((w) => w.trim().toLowerCase()));
  const corpus = cfg.casingFile
    ? corpusCasing(cfg.casingFile, cfg.determiners ?? new Set())
    : new Map<string, CorpusStat>();

  // --- The two frequency sources, per million, before any word is merged.
  const subsIn = readSubtitles(cfg.freq);
  const wordfreqIn = readWordfreq(cfg.code);

  // An apostrophe word stays whole where the lemma list holds it, or where the subtitles
  // write it often and it does not start with an elision. Anything else splits.
  const starts = new Map<string, number>();
  for (const source of [subsIn.pm, wordfreqIn]) {
    for (const w of source.keys()) {
      if (!w.includes("'")) continue;
      const left = w.split("'")[0]!;
      starts.set(left, (starts.get(left) ?? 0) + 1);
    }
  }
  const whole = new Set([...listed].filter((w) => w.includes("'")));
  for (const [w, f] of subsIn.pm) {
    if (w.includes("'") && f >= subsIn.floor && (starts.get(w.split("'")[0]!) ?? 0) < ELISION_MIN_STARTS) whole.add(w);
  }
  const subs = splitApostrophes(subsIn.pm, whole, true);
  // wordfreq strips the apostrophe off an elision (`l'homme` -> `l`, `homme`), so the
  // fragment arrives as a word. A word the subtitles write more often with an apostrophe is one.
  const wordfreq = new Map<string, number>();
  for (const [w, f] of splitApostrophes(wordfreqIn, whole, false)) {
    if ((subs.get(`${w}'`) ?? 0) > (subs.get(w) ?? 0)) continue;
    wordfreq.set(w, (wordfreq.get(w) ?? 0) + f);
  }
  // wordfreq case-folds, which turns ß into ss. Its frequency is split over the spellings
  // the subtitles and the casing corpus write, in proportion to how often they write them.
  if (cfg.code === "de") {
    let corpusTotal = 0;
    for (const s of corpus.values()) corpusTotal += s.tot;
    const seen = (w: string) => (subs.get(w) ?? 0) + ((corpus.get(w)?.tot ?? 0) * 1e6) / Math.max(corpusTotal, 1);
    for (const [w, f] of [...wordfreq]) {
      const at = [...w.matchAll(/ss/g)].map((m) => m.index!);
      if (!at.length) continue;
      const spellings = new Set<string>();
      for (let mask = 0; mask < 1 << at.length; mask++) {
        let s = w;
        for (let j = at.length - 1; j >= 0; j--) if (mask & (1 << j)) s = s.slice(0, at[j]) + "ß" + s.slice(at[j]! + 2);
        spellings.add(s);
      }
      const weights = [...spellings].map((s) => [s, seen(s)] as const);
      const total = weights.reduce((a, [, x]) => a + x, 0);
      if (total === 0) continue;
      wordfreq.delete(w);
      for (const [s, x] of weights) if (x > 0) wordfreq.set(s, (wordfreq.get(s) ?? 0) + (f * x) / total);
    }
  }

  // A spelling the language's dictionary does not write sums into the one it does, before
  // the merge: Swiss `strasse` would otherwise count for `Strass`, a rhinestone, whose
  // plural it also spells, and `Grossvater` would hold an entry beside `Großvater`.
  // @spec FILTER-15
  const respelt = cfg.respell && cfg.spellDict
    ? respellings(
        [...new Set([...subs.keys(), ...wordfreq.keys()])].filter((w) =>
          Math.max(subs.get(w) ?? 0, wordfreq.get(w) ?? 0) >= FLOOR_PM),
        cfg.respell,
        cfg.spellDict,
        (w) => (subs.get(w) ?? 0) + (wordfreq.get(w) ?? 0),
      )
    : new Map<string, string>();
  for (const source of [subs, wordfreq]) {
    for (const [from, to] of respelt) {
      const f = source.get(from);
      if (f === undefined) continue;
      source.delete(from);
      source.set(to, (source.get(to) ?? 0) + f);
    }
  }

  // Names and abbreviations keep their subtitle frequency. Otherwise Wikipedia would put places
  // and people in the first bands. Wiktionary says which words are names. Outside German, so do
  // the casing and the spell checker, if it accepts the word only with a capital.
  // @spec FILTER-11
  const proper = new Set([...lex.names, ...lex.abbrev, ...WEB_TOKENS]);
  if (cfg.code !== "de") {
    for (const [w, s] of corpus) if (s.tot >= NAME_MIN_OBS && s.cap / s.tot >= NAME_CAP_SHARE) proper.add(w);
    if (cfg.spellDict) {
      const ask = [...new Set([...subs.keys(), ...wordfreq.keys()])].filter((w) =>
        !listed.has(w) && !wiktHeads.has(w) && /^\p{L}+$/u.test(w) &&
        Math.max(subs.get(w) ?? 0, wordfreq.get(w) ?? 0) >= FLOOR_PM);
      const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
      const refused = hunspellRefuses([...ask, ...ask.map(cap)], cfg.spellDict);
      for (const w of ask) if (refused.has(w) && !refused.has(cap(w))) proper.add(w);
    }
  }
  const value = (w: string) => {
    if (proper.has(w)) {
      const f = subs.get(w) ?? 0;
      return f >= subsIn.floor ? f : 0;
    }
    // wordfreq splits a hyphenated word, so the subtitles alone know it.
    if (w.includes("-")) return subs.get(w) ?? 0;
    return ((subs.get(w) ?? 0) + (wordfreq.get(w) ?? 0)) / 2;
  };
  // Written text numbers its chapters and centuries: `xiv`, `xviii`. Italian `ci` and `vi` stay.
  const roman = (w: string) => w.length > 1 && ROMAN.test(w) && !listed.has(w) && !wiktHeads.has(w);
  const blended = new Map<string, number>();
  for (const w of new Set([...subs.keys(), ...wordfreq.keys()])) {
    const f = value(w);
    if (f >= FLOOR_PM && !roman(w)) blended.set(w, f);
  }

  // --- Wiktionary's inflections, where the lemma list has none, so `umgestellt` merges into
  // `umstellen` and `quédate` into `quedar`.
  // @spec FILTER-13
  const own = new Set(listPairs.map(([l]) => l.trim().toLowerCase()));
  const lemmasOf = new Map<string, Map<string, [string, string]>>();
  for (const [lemma, form] of lex.forms) {
    const lf = form.toLowerCase();
    let by = lemmasOf.get(lf);
    if (!by) lemmasOf.set(lf, (by = new Map()));
    by.set(lemma.toLowerCase(), [lemma, form]);
  }
  const pmOf = (w: string) => (subs.get(w) ?? 0) + (wordfreq.get(w) ?? 0);
  const wiktPairs: [string, string][] = [];
  for (const [lf, by] of lemmasOf) {
    // The lemma list wins wherever it has the form. A form Wiktionary also lists as a lemma
    // keeps its entry: `pues` is a form of the rare verb `puar`. A form with two lemmas is
    // left out, since nothing here can choose between them.
    if (listed.has(lf) || wiktHeads.has(lf) || by.size !== 1) continue;
    const [lemma, form] = [...by.values()][0]!;
    const ll = lemma.toLowerCase();
    // A lemma the lemma list files as a form stays a form: `peckings` would make
    // `pecking` a headword and split it from `peck`.
    if (listed.has(ll) && !own.has(ll)) continue;
    // A form far more frequent than its lemma is another word, unless it is spelt as the
    // lemma plus an ending, which a noun used mostly in the plural is: `Tumorzellen`.
    if (!lf.startsWith(ll) && pmOf(lf) > FORM_MAX_RATIO * Math.max(pmOf(ll), FLOOR_PM)) continue;
    wiktPairs.push([lemma, form]);
  }
  const pairs = [...listPairs, ...wiktPairs];

  // Lemma map: inflected form -> base lemma.
  const form2lemma = new Map<string, string>();
  // Forms filed under more than one lemma.
  const shared = new Set<string>();
  const isHeadword = new Set<string>();
  const byUse = cfg.lemmaByUse;
  const formsOf = new Map<string, string[]>();
  for (const [lemma, form] of pairs) {
    const l = clean(lemma), f = clean(form);
    if (!l || !f) continue;
    isHeadword.add(l);
    const rival = form2lemma.get(f);
    if (rival === undefined) form2lemma.set(f, l);
    else if (rival !== l) {
      shared.add(f);
      // The lemma's own spelling, before any merge: a merged rank would count the very
      // forms in question.
      // @spec FILTER-20
      if (byUse && pmOf(l) > pmOf(rival)) form2lemma.set(f, l);
    }
    const forms = formsOf.get(l);
    if (forms) forms.push(f);
    else formsOf.set(l, [f]);
  }

  // A headword that Wiktionary files only as a form -> the word it is a form of. A
  // participle's own forms lead on to the verb: `versuchte` is filed under `versucht` too.
  // @spec FILTER-23
  const folds = new Map<string, string>();
  if (cfg.foldForms && cfg.spellDict) {
    const basesOf = (w: string, seen = new Set<string>()): Set<string> => {
      const by = lemmasOf.get(w);
      if (wiktHeads.has(w) || !by || seen.has(w)) return new Set([w]);
      seen.add(w);
      return new Set([...by.keys()].flatMap((l) => [...basesOf(l, seen)]));
    };
    // `Bayern` is also the plural of `Bayer`.
    const names = new Set([...lex.names, ...lex.places]);
    for (const w of own) {
      if (wiktHeads.has(w) || names.has(w) || !lemmasOf.has(w)) continue;
      const all = basesOf(w);
      // `falsche` is filed under `falsch` and under the noun `Falscher`, which is the same word.
      const [base, rival] = [...all]
        .filter((b) => !["e", "er", "es"].some((end) => b.endsWith(end) && all.has(b.slice(0, -end.length))))
        .sort((a, b) => pmOf(b) - pmOf(a));
      if (base === undefined || base === w || !isHeadword.has(base)) continue;
      if (rival !== undefined && pmOf(base) < FOLD_MIN_RATIO * pmOf(rival)) continue;
      if (!w.startsWith(base) && pmOf(w) > FORM_MAX_RATIO * Math.max(pmOf(base), FLOOR_PM)) continue;
      folds.set(w, base);
    }
    // `letzt` is filed under `letzen` alone, a verb the spell checker does not know.
    const refused = spellRejects([...new Set(folds.values())], cfg.spellDict);
    for (const [w, base] of folds) if (refused.has(base)) folds.delete(w);
  }

  // Where a lone form's entry goes, or null. The form takes it, unless the headword is the
  // lemma Wiktionary files the form under, with its accents lost: the lemma list files pt
  // `juniores` under `junior` alone, and Wiktionary under `júnior`.
  // Any other lemma of Wiktionary's is no guide: it files fr `mare`, a pond, under `marer`.
  //
  // Wiktionary has to head the form, because the checker refuses many real singulars, such as es
  // `biocombustible`. No other headword may claim it, or the misspelt it `servizo` would give
  // `servizi` an entry beside `servizio`.
  const bare = (w: string) => w.normalize("NFD").replace(/\p{M}/gu, "");
  const loneTarget = (head: string, f: string) => {
    if (!wiktHeads.has(f) || shared.has(f)) return null;
    const by = lemmasOf.get(f);
    const other = by?.size === 1 ? [...by.keys()][0]! : undefined;
    return other !== undefined && other !== head && bare(other) === bare(head) ? other : f;
  };

  // Read before the merge rather than after it: the stem repair below needs the corpus
  // to say which spellings are words, and the merge needs the repair.
  const cased = cfg.casingFile ? buildCasing(pairs, corpus) : null;
  const repairs = cased && cfg.spellDict
    ? stemRepairs(formsOf, loneTarget, cased.corpus, cfg.spellDict)
    : new Map<string, string>();

  // The lemma list files some words under an old spelling: `blasse` under `blaß`. The entry
  // moves to the current spelling.
  // @spec FILTER-15
  const headRespelt = cfg.respell && cfg.spellDict
    ? respellings(isHeadword, cfg.respell, cfg.spellDict, (w) => (subs.get(w) ?? 0) + (wordfreq.get(w) ?? 0))
    : new Map<string, string>();

  // @spec FILTER-21
  const keepsOwn = new Set(byUse ? lex.invariable : []);

  // @spec FILTER-3, FILTER-8, FILTER-22
  // A word that heads its own entry keeps it. Otherwise the list's first lemma would take it. If the
  // headword is only a stem, the entry moves to the form that the corpus writes.
  const lemmaOf = (w: string) => {
    const filed = isHeadword.has(w) || keepsOwn.has(w) ? w : form2lemma.get(w) ?? w;
    const l = cfg.exceptions?.get(w) ?? folds.get(filed) ?? filed;
    const moved = repairs.get(l) ?? headRespelt.get(l) ?? l;
    // The forms of an exception follow it: `gedachten` is filed under `gedacht`.
    return cfg.exceptions?.get(moved) ?? moved;
  };

  // The verb a clitic form belongs to, or null when we can't name it — in which case
  // the form is dropped rather than kept, since "perguntares-me" is not a word either.
  const known = (s: string) => isHeadword.has(s) || form2lemma.has(s);
  const stemOf = (s: string) => {
    if (known(s)) return s;
    for (const [re, sub] of STEM_REPAIR) {
      const t = s.replace(re, sub);
      if (t !== s && known(t)) return t;
    }
    return null;
  };

  // Wiktionary heads a verb that always has its pronoun, such as `jactarse`, so that one stays.
  // @spec FILTER-25
  let joinedMerged = 0;
  if (cfg.joined) {
    const inUse = new Set([...blended.keys()].map(lemmaOf));
    for (const w of blended.keys()) {
      if (wiktHeads.has(w) || cfg.joined.except?.test(w) || cfg.exceptions?.has(w) || proper.has(w) || lemmaOf(w) !== w) continue;
      const verb = joinedVerb(w, cfg, (s) => (known(s) ? lemmaOf(s) : null));
      if (verb === null || !inUse.has(verb)) continue;
      folds.set(w, verb);
      joinedMerged++;
    }
  }

  // Sum frequency per lemma across all its inflections.
  const freq = new Map<string, number>();
  // Surface forms the corpus actually writes. A lemma list carries productive morphology
  // nobody types ("abinha", "aes"), which would double the redirect map for nothing.
  const attested = new Set<string>();
  let declitMerged = 0, declitDropped = 0;
  for (const [raw, wf] of blended) {
    const w = clean(raw);
    if (!w) continue;
    attested.add(w);
    const stem = /-(là|ci)$/.test(w) && wiktHeads.has(w) ? null : declitic(w, cfg);
    let base = w;
    if (stem !== null) {
      const s = stemOf(stem);
      if (s === null) { declitDropped++; continue; }
      base = s;
      declitMerged++;
    }
    // `mangelnde` is filed under `mangelnd`, which folds into another word. So `mangelnd` needs
    // a redirect even if the corpus never writes it.
    const filed = form2lemma.get(base);
    if (filed !== undefined && !isHeadword.has(base) && folds.has(filed)) attested.add(filed);
    const L = lemmaOf(base);
    freq.set(L, (freq.get(L) ?? 0) + wf);
  }

  // Frequency order (desc); alphabetical tie-break keeps the artifact deterministic.
  // Merging/ranking is done on lowercase lemmas; display casing is applied last so
  // lookups (which lowercase their input) still match.
  const rankedKeys = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([w]) => w);

  // Drop personal names (see `NAMES_FILE`). Only the lemma list can save a word here, because
  // Wiktionary also files many surnames as rare words (`granger`, `galloway`).
  // @spec FILTER-14
  const names = cased ? loadNames() : null;
  // A place spares itself too: the surname list holds `España`, `Francia` and `England`.
  const places = new Set(lex.places);
  const usedAsName = (w: string) => {
    const s = cased?.corpus.get(w);
    return !!s && s.tot >= NAME_MIN_OBS && s.cap / s.tot >= NAME_CAP_SHARE && s.det / s.tot < NAME_DET_SHARE;
  };
  const isName = (w: string) =>
    !!names && !listed.has(w) && !places.has(w) && names.has(w) && usedAsName(w);
  const namedKeys = rankedKeys.filter((w, i) => i < NAME_RANK_FLOOR || !isName(w));
  const dropped = rankedKeys.length - namedKeys.length;

  // Past the gate a word must be in a dictionary (see `dictGate`). Before it, the spell checker
  // decides (see `spellRejects`). The names are gone by now, so the gate counts the ranks a
  // learner sees.
  const gate = cfg.dictGate ?? Infinity;
  // The spell gate stops at `DICT_GATE` even if a language sets a later `dictGate`,
  // because past that rank the checker rejects too many real words.
  const spellGate = Math.min(gate, DICT_GATE);
  const misspelt = cfg.spellDict
    ? spellRejects(namedKeys.slice(0, spellGate), cfg.spellDict)
    : new Set<string>();
  // @spec FILTER-26
  if (cfg.spareUnless) {
    // `dolar` is only `dólar` without its accent, and `dólar` is more frequent.
    const seen = new Set<string>();
    const headed: string[] = [];
    for (const w of namedKeys.slice(0, spellGate)) {
      if (misspelt.has(w) && own.has(w) && wiktHeads.has(w) && !seen.has(bare(w))) headed.push(w);
      seen.add(bare(w));
    }
    for (const w of hunspellRefuses(headed, cfg.spareUnless)) misspelt.delete(w);
  }
  // @spec FILTER-10
  // Past the gate the lemma list is not the only judge: a word the language's own
  // word-formation accounts for is vocabulary whether or not anyone listed it.
  const vouch = makeVouchMorphology(cfg, isHeadword, known);
  // A Wiktionary headword also passes the gate, but only if the spell checker accepts it,
  // because the French edition alone holds words such as `bucaille` and `tarla`. The same holds
  // for a word that is known only through Wiktionary's inflected forms.
  // @spec FILTER-12
  const byWiktionary = (w: string) => !listed.has(w) && (known(w) || wiktHeads.has(w));
  const wiktOnly = namedKeys.filter((w, i) => i >= gate && !vouch(w) && byWiktionary(w));
  const wiktRefused = cfg.spellDict ? spellRejects(wiktOnly, cfg.spellDict) : new Set(wiktOnly);
  const kept = (w: string) => listed.has(w) || vouch(w) || (byWiktionary(w) && !wiktRefused.has(w));
  // @spec BAND-16
  const keptKeys = namedKeys.filter((w, i) => (i < gate ? !misspelt.has(w) : kept(w))).slice(0, LIST_END);
  const gated = namedKeys.filter((w, i) => i >= gate && !kept(w)).length;
  const vouched = namedKeys.filter((w, i) => i >= gate && !known(w) && vouch(w)).length;

  if (cased && cfg.spellDict) {
    // The checker takes any German infinitive as a noun too, and lacks some as a verb: "verbuddeln".
    const verb = (w: string) => cfg.code === "de" && own.has(w) && w.endsWith("n");
    const undecided = keptKeys.filter((w) =>
      !cased.casing.has(w) && !verb(w) && (corpus.get(w)?.tot ?? 0) < CASING_MIN_COUNT);
    const capital = (w: string) => w[0]!.toUpperCase() + w.slice(1);
    const refused = hunspellRefuses([...undecided, ...undecided.map(capital)], cfg.spellDict);
    for (const w of undecided) if (refused.has(w) && !refused.has(capital(w))) cased.casing.set(w, capital(w));
  }
  const ranked = cased ? keptKeys.map((w) => cased.casing.get(w) ?? w) : keptKeys;

  // The people among the ranked words. They keep their rank and a lookup finds them, but the page
  // does not list them, because a learner gains nothing from "Michael". A name that is also a word
  // needs the corpus to agree, and in German it always stays, because every noun has a capital.
  // The English edition judges a name that the language's own edition lacks, such as `Jack`.
  // @spec FILTER-27
  const given = new Set(lex.given), surnames = new Set(lex.surnames), filedNames = new Set(lex.names);
  const givenInEnglish = cfg.code === "en" ? given : new Set(readLexicon("en").given);
  const isPerson = (w: string) => {
    if (wiktHeads.has(w)) return cfg.code !== "de" && given.has(w) && usedAsName(w);
    if (filedNames.has(w)) return given.has(w) || surnames.has(w);
    return givenInEnglish.has(w) && usedAsName(w);
  };
  const people = ranked.filter((w) => isCapped(w) && isPerson(w.toLowerCase()));

  // Case-homographs among the ranked words: lowercase key -> both casings to translate.
  const variants: Record<string, string[]> = {};
  if (cased) for (const w of keptKeys) if (cased.variants.has(w)) variants[w] = cased.variants.get(w)!;

  const bandCount = (d: BandDef) =>
    Math.max(0, (d.max === null ? ranked.length : Math.min(d.max, ranked.length)) - d.min + 1);
  // @spec BAND-4
  // A band the list never reaches would render as an empty tab, so drop it.
  const reached = (defs: BandDef[]) => defs.filter((d) => bandCount(d) > 0);
  const freqBands = reached(FREQ_BANDS);
  const cefrBands = reached(CEFR_BANDS);

  const outPath = data(`wordbands.${cfg.code}.json`);
  writeFileSync(
    outPath,
    JSON.stringify({ lang: cfg.code, ranked, people, variants, freqBands, cefrBands }),
  );

  const rankOf = new Map(keptKeys.map((w, i) => [w, i + 1]));
  const forms = formsMap(formsOf, rankOf, lemmaOf, attested);
  const formsPath = data(`forms.${cfg.code}.json`);
  writeFileSync(formsPath, JSON.stringify(forms));

  // --- Report ---
  console.log(`\n[${cfg.code}] ranked ${ranked.length.toLocaleString()} lemmas -> ${outPath}`);
  console.log("  freq:", freqBands.map((d) => `${d.label}=${bandCount(d).toLocaleString()}`).join("  "));
  console.log("  CEFR:", cefrBands.map((d) => `${d.key}=${bandCount(d).toLocaleString()}`).join("  "));
  console.log(`  blend: ${blended.size.toLocaleString()} surface forms;`,
    `${proper.size.toLocaleString()} proper nouns and abbreviations on subtitle frequency`);
  console.log(`  wiktionary: ${wiktPairs.length.toLocaleString()} inflections added;`,
    `${(wiktOnly.length - wiktRefused.size).toLocaleString()} words vouched past the gate,`,
    `${wiktRefused.size.toLocaleString()} refused by the spell checker`);
  console.log("  spot-checks:", cfg.spotChecks.map((w) => `${w}→${(rankOf.get(w) ?? "—").toLocaleString()}`).join("  "));
  if (cased) {
    const capped = keptKeys.filter((w) => cased.casing.has(w)).length;
    const pct = ((capped / keptKeys.length) * 100).toFixed(0);
    const examples = keptKeys.filter((w) => cased.casing.has(w)).slice(0, 4).map((w) => cased.casing.get(w)!);
    console.log(`  casing: ${capped.toLocaleString()} capitalized (${pct}%)`, "e.g.", examples.join(" "));
    console.log(`  homographs: ${Object.keys(variants).length}`, "e.g.",
      Object.values(variants).slice(0, 3).map((v) => v.join("/")).join(" "));
    const sample = rankedKeys.filter((w, i) => i >= NAME_RANK_FLOOR && isName(w)).slice(0, 6);
    console.log(`  names dropped: ${dropped.toLocaleString()}`, "e.g.", sample.join(" "));
  }
  if (cfg.joined) console.log(`  joined pronouns: ${joinedMerged.toLocaleString()} forms merged into their verb`);
  if (cfg.clitics) {
    console.log(`  clitics: ${declitMerged.toLocaleString()} forms merged into their verb,`,
      `${declitDropped.toLocaleString()} dropped as unattributable`);
  }
  if (cfg.dictGate) {
    const sample = namedKeys.filter((w, i) => i >= cfg.dictGate! && !kept(w)).slice(0, 6);
    console.log(`  dict gate: ${gated.toLocaleString()} dropped past rank`,
      `${cfg.dictGate.toLocaleString()}`, "e.g.", sample.join(" "));
  }
  if (cfg.morphology) {
    const sample = namedKeys.filter((w, i) => i >= gate && !known(w) && vouch(w)).slice(0, 6);
    console.log(`  morphology: ${vouched.toLocaleString()} kept past the gate`, "e.g.", sample.join(" "));
  }
  if (respelt.size) {
    const top = [...respelt].sort((a, b) => (rankOf.get(a[1]) ?? Infinity) - (rankOf.get(b[1]) ?? Infinity)).slice(0, 8);
    console.log(`  respelt: ${respelt.size.toLocaleString()} spellings summed into the one the dictionary writes`,
      "e.g.", top.map(([a, b]) => `${a}→${b}`).join(" "));
    const heads = [...headRespelt].sort((a, b) => (rankOf.get(a[1]) ?? Infinity) - (rankOf.get(b[1]) ?? Infinity)).slice(0, 8);
    console.log(`  respelt headwords: ${headRespelt.size.toLocaleString()}`, "e.g.", heads.map(([a, b]) => `${a}→${b}`).join(" "));
  }
  if (folds.size) {
    const sample = [...folds].filter(([, b]) => rankOf.has(b)).slice(0, 6);
    console.log(`  folded headwords: ${folds.size.toLocaleString()}`, "e.g.", sample.map(([w, b]) => `${w}→${b}`).join(" "));
  }
  if (repairs.size) {
    const sample = [...repairs].filter(([h]) => rankOf.has(repairs.get(h)!)).slice(0, 6);
    console.log(`  stem repairs: ${repairs.size.toLocaleString()}`, "e.g.",
      sample.map(([h, f]) => `${h}→${f}`).join(" "));
  }
  if (cfg.spellDict) {
    const sample = namedKeys.filter((w, i) => i < spellGate && misspelt.has(w)).slice(0, 8);
    console.log(`  spell gate: ${misspelt.size.toLocaleString()} dropped below rank`,
      `${spellGate.toLocaleString()}`, "e.g.", sample.join(" "));
  }
  console.log(`  people not listed: ${people.length.toLocaleString()}`, "e.g.", people.slice(0, 8).join(" "));
  const chased = Object.entries(forms).filter(([f, t]) => lemmaOf(f) !== t).length;
  console.log(`  forms: ${Object.keys(forms).length.toLocaleString()} redirects ->`,
    `${formsPath} (${chased.toLocaleString()} chased past a dropped lemma)`, "e.g.",
    Object.entries(forms).slice(0, 4).map(([f, t]) => `${f}→${t}`).join(" "));
}

const only = process.argv[2];
if (only && !LANGS[only]) {
  console.error(`unknown language "${only}" (have: ${Object.keys(LANGS).join(", ")})`);
  process.exit(1);
}
for (const cfg of Object.values(LANGS)) {
  if (!only || only === cfg.code) buildLang(cfg);
}

// Printed here so that nobody has to remember to ask for it. A failure does not fail the build.
console.log("\nWhat changed since the last commit. Read it before you commit:");
const diff = spawnSync(process.execPath, [resolve(here, "../../../scripts/diff-lists.mjs"), ...(only ? [only] : Object.keys(LANGS))],
  { stdio: "inherit" });
if (diff.status !== 0) console.warn("The comparison did not run. The lists are built.");
