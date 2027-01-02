import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getWord, resolveForm, WIKTIONARY_PAIRS } from "@/lib/bands";
import { spellOut } from "@/lib/languages";
import formsEn from "../../data/forms.en.json";
import formsEs from "../../data/forms.es.json";
import formsFr from "../../data/forms.fr.json";
import formsDe from "../../data/forms.de.json";
import formsPt from "../../data/forms.pt.json";
import formsIt from "../../data/forms.it.json";
import formsLa from "../../data/forms.la.json";
import definitionsLa from "../../data/definitions.la.json";
import rankedLa from "../../data/wordbands.la.json";
import rankedPt from "../../data/wordbands.pt.json";
import rankedIt from "../../data/wordbands.it.json";
import rankedFr from "../../data/wordbands.fr.json";
import rankedEs from "../../data/wordbands.es.json";
import rankedDe from "../../data/wordbands.de.json";
import rankedEn from "../../data/wordbands.en.json";
import definingPt from "../../data/defining.pt.json";
import definingIt from "../../data/defining.it.json";
import definingFr from "../../data/defining.fr.json";
import definingEs from "../../data/defining.es.json";
import definingDe from "../../data/defining.de.json";
import definingEn from "../../data/defining.en.json";

// The committed data/wordbands.<code>.json files are the build's output and the app's
// only corpus, so these hold whether or not anyone re-runs the build. Nothing else looks
// at what the filters in scripts/build-bands.ts actually did.

const held = (lang: Parameters<typeof getWord>[0], word: string) => getWord(lang, word) !== null;
const cased = (lang: Parameters<typeof getWord>[0], word: string) => getWord(lang, word)?.word;

// pt and fr hyphenate pronouns onto verbs, so every verb x pronoun pair spells its own
// surface form. None of them is vocabulary.
// @spec FILTER-1
describe("clitics", () => {
  it("holds no clitic surface form in Portuguese", () => {
    for (const w of ["deixa-me", "fazê-lo", "contar-te-ia"]) expect(held("pt", w), w).toBe(false);
  });

  it("holds no clitic surface form in French", () => {
    for (const w of ["donne-moi", "a-t-il", "avez-vous", "dis-moi"]) expect(held("fr", w), w).toBe(false);
  });

  it("holds no French word with -là or -ci attached, unless Wiktionary heads it", () => {
    for (const w of ["jour-là", "fois-ci"]) expect(held("fr", w), w).toBe(false);
    for (const w of ["celui-là", "celui-ci"]) expect(held("fr", w), w).toBe(true);
  });
});

// Spanish and Italian write the pronoun onto the verb, with no hyphen.
// @spec FILTER-25
describe("joined pronouns", () => {
  it("opens the verb for each form that can take a pronoun", async () => {
    for (const [lang, form, verb] of [
      ["es", "matarlos", "matar"], ["es", "mirándome", "mirar"], ["es", "dejadme", "dejar"],
      ["es", "dilo", "decir"], ["es", "hazlo", "hacer"], ["es", "déjame", "dejar"],
      ["es", "vámonos", "irse"], ["es", "ayúdame", "ayudar"], ["es", "dímelo", "decir"], ["es", "devuélvemelo", "devolver"],
      ["it", "offrirti", "offrire"], ["it", "proporti", "proporre"], ["it", "guardandomi", "guardare"],
      ["it", "fermatevi", "fermare"], ["it", "lasciami", "lasciare"], ["it", "prendilo", "prendere"],
      ["it", "fammi", "fare"], ["it", "scusami", "scusare"], ["it", "togliti", "togliere"],
    ] as const) {
      expect(held(lang, form), form).toBe(false);
      expect(await resolveForm(lang, form), form).toBe(verb);
    }
  });

  it("keeps a verb that Wiktionary heads with its pronoun", () => {
    for (const w of ["jactarse", "irse"]) expect(held("es", w), w).toBe(true);
    expect(held("it", "accorgersi")).toBe(true);
  });

  it("keeps a word that only looks like a verb with a pronoun", () => {
    for (const w of ["pasarela", "bufete", "atacante"]) expect(held("es", w), w).toBe(true);
    for (const w of ["castrone", "negoziale", "menomale"]) expect(held("it", w), w).toBe(true);
  });
});

// Segments have to match whole: "guarda-chuva" ends in "chuva", not in "a".
// @spec FILTER-2
describe("hyphenated vocabulary", () => {
  it("keeps a compound whose last segment merely ends in a clitic", () => {
    expect(held("pt", "guarda-chuva")).toBe(true);
    expect(held("fr", "arc-en-ciel")).toBe(true);
  });

  it("keeps the hyphenated words that are not clitic forms at all", () => {
    for (const w of ["rendez-vous", "garde-à-vous", "peut-être", "celui-là", "là-bas"]) {
      expect(held("fr", w), w).toBe(true);
    }
  });
});

// The lemma lists are sorted by lemma. So without this rule, a form that two lemmas share goes
// to the first one in the alphabet, and a common word disappears.
// @spec FILTER-3
describe("own-entry", () => {
  it("keeps a word that heads its own lemma entry, alongside the lemma that claims it", () => {
    expect(held("it", "governo")).toBe(true);
    expect(held("it", "governare")).toBe(true);
    expect(held("fr", "tu")).toBe(true);
    expect(held("fr", "il")).toBe(true);
  });
});

// The lemma list is alphabetical, so its first lemma for a shared form is often a rare verb.
describe("which word a form belongs to", () => {
  // @spec FILTER-20
  it("files a form under the lemma that is written most", async () => {
    for (const [lang, form, lemma] of [
      ["it", "detto", "dire"], ["it", "dico", "dire"], ["it", "devi", "dovere"],
      ["es", "haciendo", "hacer"], ["es", "siento", "sentir"],
      ["pt", "pode", "poder"], ["fr", "ouvre", "ouvrir"],
    ] as const) expect(await resolveForm(lang, form), `${lang} ${form}`).toBe(lemma);
  });

  // @spec FILTER-21
  it("gives an invariable word its own entry", () => {
    for (const [lang, ...words] of [
      ["es", "para", "como", "entre", "cinco"], ["fr", "dans", "mais", "plus", "sous", "cela"],
      ["pt", "para", "como", "antes"], ["it", "ancora", "più", "prima", "durante"],
    ] as const) for (const w of words) expect(getWord(lang, w)?.cefr.key, `${lang} ${w}`).toBe("A1");
  });

  // Each is also filed as an invariable word, or under a more frequent lemma.
  // @spec FILTER-22
  it("keeps the exceptions with the word nearly every use means", async () => {
    for (const [lang, form, lemma] of [
      ["fr", "soit", "être"], ["it", "fa", "fare"], ["it", "delle", "della"], ["pt", "quer", "querer"],
      ["es", "he", "haber"], ["es", "sé", "saber"], ["es", "son", "ser"], ["es", "era", "ser"],
      ["es", "debe", "deber"], ["es", "debes", "deber"], ["es", "dije", "decir"], ["es", "ve", "ver"],
      ["es", "llama", "llamar"], ["es", "habla", "hablar"], ["es", "dolar", "dólar"],
      ["it", "visto", "vedere"], ["it", "saluti", "saluto"],
      ["fr", "tue", "tuer"], ["es", "suele", "soler"], ["pt", "correta", "correto"],
      ["it", "migliori", "migliore"], ["de", "dachte", "denken"], ["de", "gedachten", "denken"],
      ["de", "gehört", "gehören"],
    ] as const) expect(await resolveForm(lang, form), `${lang} ${form}`).toBe(lemma);
    for (const [lang, ...words] of [
      ["fr", "nous", "vous", "fils", "cours", "sens"], ["de", "wegen", "trotz", "Nähe", "falls"],
      ["en", "media", "data", "clothes", "thanks"], ["es", "gracias", "vacaciones", "nos", "sones", "ganas", "sobras", "vale"],
      ["pt", "ato", "correto", "equipe"], ["it", "incinta", "sci", "ipotesi"],
    ] as const) for (const w of words) expect(held(lang, w), `${lang} ${w}`).toBe(true);
    // Their declined forms would otherwise hold an entry under each.
    for (const w of ["gedacht", "gebracht"]) expect(held("de", w), w).toBe(false);
  });

  it("keeps rare verbs that shared a common word's spelling out of A1", () => {
    for (const [lang, ...words] of [
      ["es", "hacendar", "vengar", "arribar"], ["it", "dettare", "ancorare", "deviare"],
      ["pt", "podar", "filhar", "segar"], ["fr", "ouvrer"],
    ] as const) for (const w of words) expect(getWord(lang, w)?.cefr.key, `${lang} ${w}`).not.toBe("A1");
  });
});

// German's lemma list heads many inflected forms, which would each hold an entry of their own.
// @spec FILTER-23
describe("German forms that the lemma list heads", () => {
  it("merges one into the word Wiktionary files it under", async () => {
    for (const [form, lemma] of [
      ["gesagt", "sagen"], ["gerettet", "retten"], ["kleinere", "klein"],
      // Through the participle, past the noun Dummer, and past the rare verb triefen.
      ["versuchte", "versuchen"], ["dumme", "dumm"], ["hübsche", "hübsch"], ["getroffen", "treffen"],
    ] as const) {
      expect(held("de", form), form).toBe(false);
      expect(await resolveForm("de", form), form).toBe(lemma);
    }
  });

  // The sources write only `mangelnde` and its like, so the headword came from its forms.
  it("redirects a headword that the sources never write", async () => {
    expect(await resolveForm("de", "mangelnd")).toBe("mangeln");
  });

  it("keeps a word that Wiktionary heads too", () => {
    for (const w of ["interessiert", "verletzt", "Haus"]) expect(held("de", w), w).toBe(true);
  });

  // Wiktionary files Tim under the verb timen, and innere under Inneres, which the list lacks.
  it("keeps a name, a word far more common than its base, and a form without one clear base", () => {
    for (const w of ["Bayern", "Tim", "besuchte", "andere", "innere"]) expect(held("de", w), w).toBe(true);
  });

  it("keeps a word whose only base the spell checker refuses", () => {
    expect(held("de", "letzt")).toBe(true);
  });
});

// A word is dropped as a name only when the gazetteer, the lemma list, mid-sentence
// casing and the determiner test all agree. These are what the last two tests spare.
// @spec FILTER-5
describe("personal names", () => {
  it("keeps a surname that is also an ordinary German noun", () => {
    for (const w of ["Koch", "Berg", "Kuss", "Fass", "Geduld"]) expect(cased("de", w), w).toBe(w);
  });
});

// @spec FILTER-27
describe("names left out of the bands", () => {
  const people = (data: { people: string[] }) => new Set(data.people);
  it("marks given names and surnames", () => {
    for (const [data, ...names] of [
      [rankedEn, "Michael", "Jack", "Beethoven"], [rankedEs, "Pablo", "Ana"], [rankedFr, "Robert", "Céline"],
      [rankedDe, "Peter", "Jack", "Honecker"], [rankedPt, "Francisco", "John"], [rankedIt, "Sara", "Marco"],
    ] as const) for (const n of names) expect(people(data).has(n), `${data.lang} ${n}`).toBe(true);
  });

  it("leaves places, months, nationalities, and names that are words", () => {
    for (const [data, ...words] of [
      [rankedEn, "London", "April", "Monday", "Russian", "Knight", "Prince", "Bishop", "Lake"],
      [rankedEs, "Londres", "Francia", "Guerrero", "Valle"], [rankedFr, "Londres", "Moscou"],
      [rankedDe, "Montag", "August", "Mark", "Koch", "Berlin", "Schmuck"], [rankedPt, "Lisboa", "França"],
      [rankedIt, "Roma", "Francia"],
    ] as const) for (const w of words) {
      expect(data.ranked, `${data.lang} ${w}`).toContain(w);
      expect(people(data).has(w), `${data.lang} ${w}`).toBe(false);
    }
  });
});

// Measured, not ruled: no per-language list of what is a proper noun is involved.
// @spec FILTER-6
describe("display casing", () => {
  it("capitalizes German nouns and proper nouns anywhere", () => {
    expect(cased("de", "wasser")).toBe("Wasser");
    expect(cased("es", "dios")).toBe("Dios");
    expect(cased("pt", "lisboa")).toBe("Lisboa");
  });

  // The sentences hardly hold these, and the lemma list gives them no capital.
  it("takes a rare word's capital from the spell checker", () => {
    for (const w of ["Schlichtheit", "Leberkäse", "Konsonant"]) expect(cased("de", w), w).toBe(w);
    expect(cased("pt", "checoslováquia")).toBe("Checoslováquia");
  });

  it("leaves a rare German verb lowercase, though the checker takes it only as a noun", () => {
    for (const w of ["verbuddeln", "verknittern"]) expect(cased("de", w), w).toBe(w);
  });

  it("leaves weekdays and months lowercase, which is where a rule would get it wrong", () => {
    expect(cased("es", "lunes")).toBe("lunes");
    expect(cased("es", "enero")).toBe("enero");
    expect(cased("es", "español")).toBe("español");
    expect(cased("it", "lunedì")).toBe("lunedì");
    expect(cased("it", "gennaio")).toBe("gennaio");
  });
});

// The lemma list files some German words under a stem that is not a word, such as "jed" for
// "jeder".
// @spec FILTER-8
describe("truncated lemma stems", () => {
  it("holds the word that is written, not the stem that heads its lemma entry", () => {
    for (const [stem, word] of [
      ["jed", "jeder"], ["beid", "beiden"], ["mehrer", "mehrere"],
      ["jeglich", "jegliche"], ["etlich", "etliche"], ["wochenend", "Wochenende"],
    ]) {
      expect(held("de", stem!), stem).toBe(false);
      expect(held("de", word!), word).toBe(true);
    }
  });

  // The lemma list files `aujourd'hui` alone, under `aujourd'huie`, which the spell gate
  // drops. Wiktionary heads the form, and writes it `aujourd’hui`.
  it("holds a lone form that is a word of its own, where its headword is not a word", () => {
    for (const [lang, headword, word] of [
      ["fr", "aujourd'huie", "aujourd'hui"], ["it", "mutanda", "mutande"], ["en", "measle", "measles"],
    ] as const) {
      expect(held(lang, headword), headword).toBe(false);
      expect(held(lang, word), word).toBe(true);
    }
    expect(getWord("fr", "aujourd'hui")?.cefr.key).toBe("A1");
  });

  // The lemma list files `juniores` under `junior` alone. Wiktionary files it under `júnior`,
  // and so does the plain spelling of a word the list already holds.
  it("gives a lone form to the accented headword its own headword lost its accent from", () => {
    expect(held("pt", "juniores")).toBe(false);
    expect(held("pt", "júnior")).toBe(true);
  });

  // Wiktionary files `mare`, a pond, as a form of the verb `marer` too.
  it("keeps a lone form whose other Wiktionary lemma is another word", () => {
    expect(held("fr", "mare")).toBe(true);
    expect(getWord("fr", "mare")!.rank).toBeLessThan(6000);
  });

  // `cookies` is also filed under `cookie`, and `servizi` under `servizio`.
  it("leaves a lone form to the other headword it is filed under", () => {
    expect(held("en", "cookies")).toBe(false);
    expect(held("it", "servizi")).toBe(false);
  });

  // The spell checker lacks the singular, and Wiktionary does not head the plural.
  it("leaves a lone form alone where Wiktionary does not head it", () => {
    expect(held("es", "biocombustible")).toBe(true);
    expect(held("es", "biocombustibles")).toBe(false);
  });
});

// Before the gate, the words to drop are foreign words, names and words without their accents.
// @spec FILTER-9
describe("spell gate", () => {
  it("holds no untranslated English, no name the gazetteer spared, and no misspelling", () => {
    for (const [lang, ...words] of [
      ["de", "the", "you", "dad", "mom", "night", "up", "squad", "scouts",
        "elizabeth", "janet", "beverly", "mccarthy"],
      ["en", "didn", "doesn", "isn", "wouldn", "hasn", "tellin", "sookie"],
      ["es", "the", "hey", "john", "aqui", "asi", "estan", "habia"],
      ["fr", "the", "you", "ok", "plait", "ecoutez", "batman", "etais"],
      ["pt", "the", "mr", "nao", "charlie", "familia", "capitao"],
      ["it", "the", "wow", "john", "piu", "citta", "perche", "realta"],
    ] as const) for (const w of words) expect(held(lang, w), `${lang} ${w}`).toBe(false);
  });

  // @spec FILTER-26
  it("keeps a Spanish word that the checker lacks and both dictionaries head", () => {
    for (const w of ["dislexia", "pescadería", "champiñón"]) expect(held("es", w), w).toBe(true);
    // An English word, one that Wiktionary alone heads, one that the lemma list alone heads, and
    // one without its accent.
    for (const w of ["country", "talvez", "fallir", "dolar"]) expect(held("es", w), w).toBe(false);
  });

  it("keeps the ordinary vocabulary sitting at the same ranks", () => {
    for (const [lang, ...words] of [
      ["de", "Wasser", "Regierung", "Dach", "denken", "Brot", "Liebe"],
      ["en", "water", "government", "sneak", "medication"],
      ["es", "agua", "casa", "ciudad", "sofá"],
      ["fr", "eau", "maison", "ouais", "gouvernement"],
      ["pt", "água", "exatamente", "diretor", "espetáculo"],
      ["it", "acqua", "città", "perché", "realtà"],
    ] as const) for (const w of words) expect(held(lang, w), `${lang} ${w}`).toBe(true);
  });

  // One orthography is not the whole language: the checker is asked both lists at once,
  // or it would drop one country's spellings wholesale.
  it("keeps both orthographies where the language has two", () => {
    for (const w of ["honour", "favourite", "realise", "colour", "honor", "favorite",
      "realize", "color"]) expect(held("en", w), w).toBe(true);
    for (const w of ["autocarro", "comboio", "telemóvel", "ônibus", "trem",
      "celular"]) expect(held("pt", w), w).toBe(true);
  });

  // The list keys a word in lowercase, and the dictionary capitalizes German nouns.
  // Refusing a word only when both casings are refused is what keeps them.
  it("keeps a word the checker takes in only one casing", () => {
    for (const w of ["Regierung", "Gletscher", "Klempner", "Zahnbürste", "Schwiegermutter"]) {
      expect(held("de", w), w).toBe(true);
    }
  });
});

// German writes compounds as one word, so no list holds them all, such as "Gletscherspalte".
// @spec FILTER-10
describe("morphology past the gate", () => {
  it("keeps a compound or derivation the lemma list does not hold", () => {
    for (const w of ["Vergabe", "Blutspritzer", "Zulassungsstelle", "Vorbereitungszeit",
      "Appetitlosigkeit", "Beurlaubung", "Projektleitung"]) expect(held("de", w), w).toBe(true);
  });

  it("still drops what the deep tail is actually made of", () => {
    for (const w of ["ryûji", "rrr", "lslam", "blabla", "connaughton", "gosheven"]) {
      expect(held("de", w), w).toBe(false);
    }
  });
});

// Subtitles hardly hold the words of written text. A name keeps its subtitle rank, or Wikipedia
// would put places in the first bands.
// @spec FILTER-11
describe("written text", () => {
  it("ranks a word of written text in C1 or C2", () => {
    for (const [lang, ...words] of [
      ["en", "proliferate", "calumny"],
      ["es", "farragoso", "consustancial"],
      ["fr", "immixtion", "achopper"],
      ["de", "anstandslos"],
      ["pt", "consecução", "gáudio"],
      ["it", "apodittico", "espungere"],
    ] as const) for (const w of words) expect(getWord(lang, w)?.cefr.key, `${lang} ${w}`).toMatch(/^C[12]$/);
  });

  it("keeps a place at the rank dialogue gives it", () => {
    // Averaged with wordfreq, these two stood at 1,655 and 523.
    expect(getWord("es", "barcelona")!.rank).toBeGreaterThan(6000);
    expect(getWord("it", "milano")!.rank).toBeGreaterThan(3000);
  });

  it("keeps a hyphenated word, which wordfreq splits", () => {
    expect(held("fr", "vice-versa")).toBe(true);
  });
});

// The lemma list lacks many words of written text, so a Wiktionary headword also passes the
// gate. The spell checker has to accept it too, because the French edition holds many obscure
// words.
// @spec FILTER-12
describe("Wiktionary's vouch past the gate", () => {
  it("keeps a word the lemma list lacks where Wiktionary and the spell checker agree", () => {
    for (const [lang, ...words] of [
      ["fr", "phytoplancton", "métacognition", "horodatage"],
      ["it", "endometriosi", "covarianza", "eutrofizzazione"],
      ["en", "fatuous", "disconcertingly", "belligerency"],
    ] as const) for (const w of words) expect(held(lang, w), `${lang} ${w}`).toBe(true);
  });

  it("drops one the spell checker refuses, though Wiktionary lists its plural", () => {
    for (const w of ["bucaille", "tarla", "misson"]) expect(held("fr", w), w).toBe(false);
  });
});

// The lemma list lacks most forms written text uses. Wiktionary has them, and files some
// words as forms of rare homographs too: `pues` under the verb `puar`.
// @spec FILTER-13
describe("Wiktionary's inflections", () => {
  it("merges a form the lemma list lacks into the lemma Wiktionary files it under", async () => {
    for (const [lang, form, lemma] of [
      ["de", "komm", "kommen"],
      ["de", "musst", "müssen"],
      ["es", "quédate", "quedarse"],
    ] as const) {
      expect(held(lang, form), form).toBe(false);
      expect(await resolveForm(lang, form), form).toBe(lemma);
    }
  });

  it("keeps a form that Wiktionary also files as a lemma", () => {
    for (const w of ["pues", "jamás", "ojalá"]) expect(held("es", w), w).toBe(true);
  });
});

// Wiktionary files many surnames as rare words, which would spare them from the name
// filter, and the name list holds countries as surnames.
// @spec FILTER-14
describe("names and places", () => {
  it("drops a name the lemma list lacks, though Wiktionary files it as a word", () => {
    for (const w of ["granger", "galloway"]) expect(held("en", w), w).toBe(false);
  });

  it("keeps a country the name list also holds as a surname", () => {
    for (const [lang, ...words] of [
      ["en", "england", "france", "india"],
      ["es", "españa", "francia", "italia"],
      ["it", "italia", "inghilterra"],
    ] as const) for (const w of words) expect(held(lang, w), `${lang} ${w}`).toBe(true);
  });
});

// The merge folds every inflection onto its lemma, so "branched" is not an entry of
// its own. It has to open "branch".
// @spec FORM-1
describe("inflected forms", () => {
  it("resolves a form to the word it was merged into", async () => {
    for (const [lang, form, base] of [
      ["en", "branched", "branch"], ["en", "went", "go"], ["en", "mice", "mouse"],
      ["de", "häuser", "haus"], ["de", "ging", "gehen"],
      ["fr", "maisons", "maison"], ["es", "casas", "casa"], ["pt", "falamos", "falar"],
    ] as const) {
      expect(await resolveForm(lang, form), form).toBe(base);
    }
  });

  it("chases a lemma the build dropped down to the form that survived", async () => {
    // The lemma list files these under "jed", which FILTER-8 removes, so they have to open
    // "jeder".
    for (const f of ["jede", "jeden", "jedes", "jedem"]) {
      expect(await resolveForm("de", f), f).toBe("jeder");
    }
  });

  it("does not answer for a word that is already an entry", async () => {
    for (const [lang, w] of [["en", "branch"], ["de", "wasser"], ["es", "casa"]] as const) {
      expect(await resolveForm(lang, w), w).toBe(null);
    }
  });
});

// A redirect that names a word the build dropped is worse than no redirect: the card
// would open on nothing. This is the whole map, not a sample.
// @spec FORM-2
describe("redirect targets", () => {
  it("names a word that is in the list, in every language", () => {
    for (const [lang, map] of [
      ["en", formsEn], ["es", formsEs], ["fr", formsFr],
      ["de", formsDe], ["pt", formsPt], ["it", formsIt], ["la", formsLa],
    ] as const) {
      const dangling = Object.entries(map).filter(([, base]) => getWord(lang, base) === null);
      expect(dangling.slice(0, 5), lang).toEqual([]);
    }
  });
});

// Built by scripts/build-latin.ts, from sources no other language uses.
describe("Latin", () => {
  // LatinISE files `solet` under `solo`, `sedis` under `sedum` and `fato` under `fatus`.
  // @spec FILTER-16
  it("files a form under the word it belongs to", async () => {
    for (const [form, base] of [
      ["est", "sum"], ["tulit", "fero"], ["solet", "soleo"], ["sedis", "sedes"],
      ["quem", "qui"], ["fatis", "fatum"], ["intelligo", "intellego"], ["pueri", "puer"],
      ["dicta", "dico"], ["vobis", "vos"], ["cui", "qui"], ["fratris", "frater"],
    ] as const) expect(await resolveForm("la", form), form).toBe(base);
    // Words LatinISE counts as forms of an adjective or a pronoun.
    for (const w of ["vero", "fere", "quis", "qui", "saepe", "a", "ac", "forum", "fatum"]) expect(held("la", w), w).toBe(true);
    // A plural or an accusative is no word of its own.
    for (const w of ["locum", "auxilia", "folia"]) expect(held("la", w), w).toBe(false);
    // The enclitic is no form of anything.
    expect(await resolveForm("la", "ue")).toBe(null);
  });

  // The sum of the uses is not in the artifact, so this reads what the cut leaves out:
  // enclitics that LatinISE writes apart, and forms.
  // @spec FILTER-17
  it("holds words of the dictionary and no fragments", () => {
    for (const w of ["que", "ve", "amavit", "xviii"]) expect(held("la", w), w).toBe(false);
    expect(rankedLa.ranked.filter((w) => !/^[A-Za-z]+$/.test(w) || /j/i.test(w))).toEqual([]);
    expect(rankedLa.ranked.filter((w) => w.length === 1).sort()).toEqual(["a", "e", "o"]);
  });

  // `titus` is a pigeon, and `gallus` a rooster. `Marcus` is only a name.
  // @spec FILTER-18
  it("holds places but no personal names, and counts a word a name shares by its own uses", () => {
    for (const w of ["Roma", "Italia"]) expect(cased("la", w), w).toBe(w);
    for (const w of ["cicero", "caesar", "titus", "pompeius", "fabius"]) expect(held("la", w), w).toBe(false);
    expect(getWord("la", "gallus")!.rank).toBeGreaterThan(3000);
    expect(getWord("la", "dominus")!.cefr.key).toBe("A1");
  });

  // `arva` is fields, `niger` is black, and `Ci.` is short for Cicero.
  // @spec FILTER-19
  it("gives a place no use that belongs to another word", () => {
    for (const w of ["niger", "carina", "gaza"]) expect(cased("la", w), w).toBe(w);
    expect(definitionsLa.niger[0]![1]).toMatch(/black/);
    for (const w of ["arva", "antonium", "orestis"]) expect(held("la", w), w).toBe(false);
    expect(getWord("la", "cius")?.rank ?? Infinity).toBeGreaterThan(6000);
  });

  // @spec WIKT-9
  it("says what a word means, not which form it is", () => {
    const text = (w: keyof typeof definitionsLa) => definitionsLa[w].map((d) => d.join(": "));
    expect(text("maior")[0]).toBe("adjective: greater, larger; older");
    expect(text("factus")).toContainEqual(expect.stringMatching(/^participle: done, made/));
    const grammar = /\b(nominative|accusative|ablative)\b.*\b(singular|plural)$|degree of/;
    expect(Object.entries(definitionsLa).filter(([, d]) => d.some(([, t]) => grammar.test(t!) && !/ of /.test(t!)))).toEqual([]);
  });

  // @spec WIKT-8, WIKT-9
  it("defines every word, in at most three short lines", () => {
    const lines = new Map(Object.entries(definitionsLa));
    expect(lines.size).toBe(rankedLa.ranked.length);
    for (const w of rankedLa.ranked) {
      const own = lines.get(w.toLowerCase()) ?? [];
      expect(own.length, w).toBeGreaterThan(0);
      expect(own.length, w).toBeLessThanOrEqual(3);
      for (const [pos, text] of own) {
        expect(pos, w).toBeTruthy();
        expect(text, w).toBeTruthy();
        expect(text!.length, w).toBeLessThanOrEqual(200);
      }
    }
  });
});

// The levels are one character per word of the ranking, in order. So a changed ranking would
// give words the wrong levels without any error. The file therefore holds a digest of its
// ranking. To rebuild it, run pipeline/emit_artifact.py in the defining-vocabulary repo.
describe("defining levels", () => {
  it("is keyed to the ranking it was built against", () => {
    for (const [ranked, defining] of [
      [rankedPt, definingPt], [rankedIt, definingIt],
      [rankedFr, definingFr], [rankedEs, definingEs],
      [rankedDe, definingDe], [rankedEn, definingEn],
    ] as const) {
      const digest = createHash("sha256").update(ranked.ranked.join("\n")).digest("hex").slice(0, 16);
      expect(defining.digest, defining.lang).toBe(digest);
      expect(defining.count, defining.lang).toBe(ranked.ranked.length);
      expect(defining.levels, defining.lang).toHaveLength(ranked.ranked.length);
    }
  });
});

// Built by scripts/build-wiktionary.ts from both languages' own editions, so no direction
// between two other languages passes through English.
describe("Wiktionary's translations", () => {
  const ARTIFACTS = WIKTIONARY_PAIRS.map((pair) => {
    const a = JSON.parse(readFileSync(new URL(`../../data/wiktionary.${pair}.json`, import.meta.url), "utf8")) as {
      source: Parameters<typeof getWord>[0];
      target: string;
      terms: Record<string, string[]>;
      titles: Record<string, string | null>;
    };
    expect(`${a.source}-${a.target}`).toBe(pair);
    return { source: a.source, target: a.target, terms: new Map(Object.entries(a.terms)), titles: a.titles };
  });
  const direction = (source: string, target: string) =>
    ARTIFACTS.find((a) => a.source === source && a.target === target)!.terms;

  // @spec WIKT-4
  it("holds at most four terms a word, each one word or two", () => {
    const TERM = /^[^\s\d()[\]/,;]+(?: [^\s\d()[\]/,;]+)?$/;
    const bad: string[] = [];
    for (const { source, target, terms } of ARTIFACTS)
      for (const [word, list] of terms) {
        const distinct = new Set(list.map((t) => t.toLowerCase())).size;
        if (!list.length || list.length > 4 || distinct !== list.length) bad.push(`${source}-${target} ${word}: ${list}`);
        for (const t of list) if (!TERM.test(t)) bad.push(`${source}-${target} ${word}: "${t}"`);
      }
    expect(bad).toEqual([]);
  });

  // @spec WIKT-4
  it("leads with what both editions give, then with the more frequent word", () => {
    const es = direction("es", "de");
    // Nickerchen is in both editions; Mittagsschlaf ranks above Siesta in German.
    expect(es.get("siesta")).toEqual(["Nickerchen", "Mittagsschlaf", "Siesta"]);
    expect(es.get("terrible")!.indexOf("schrecklich")).toBeLessThan(es.get("terrible")!.indexOf("mordsmäßig"));
  });

  it("keys only words the source list holds", () => {
    const bad: string[] = [];
    for (const { source, target, terms, titles } of ARTIFACTS) {
      for (const word of terms.keys()) if (!held(source, word)) bad.push(`${source}-${target} ${word}`);
      for (const word of Object.keys(titles)) if (!terms.has(word)) bad.push(`${source}-${target} title ${word}`);
    }
    expect(bad).toEqual([]);
  });

  it("names a page only where Wiktionary titles it unlike the list displays it", () => {
    const bad: string[] = [];
    for (const { source, target, titles } of ARTIFACTS)
      for (const [word, title] of Object.entries(titles))
        if (title === cased(source, word)) bad.push(`${source}-${target} ${word}`);
    expect(bad).toEqual([]);
  });

  // The words a pivot through English gets wrong, because the English word means more.
  it("translates without passing through English", () => {
    const es = direction("es", "de");
    expect(es.get("letra")).toContain("Buchstabe");
    expect(es.get("letra")).not.toContain("Brief");
    expect(es.get("criar")).toContain("aufziehen");
    expect(es.get("criar")).not.toContain("erhöhen");
    expect(es.get("tiempo")).toContain("Wetter");
    const de = direction("de", "es");
    expect(de.get("buchstabe")).toEqual(["letra"]);
  });

  // English keeps most of its tables under a sense, where the other five keep none.
  it("reads the tables the English edition files under each sense", () => {
    expect(direction("en", "es").get("water")).toContain("agua");
    expect(direction("en", "de").get("dog")).toContain("Hund");
    expect(direction("en", "fr").get("eat")).toContain("manger");
  });

  it("leaves out the dialects and dropped words the English edition files under a language", () => {
    // Alemannic net, nit, nüt and nöt, and Bavarian ned, are filed under German.
    expect(direction("en", "de").get("not")).toEqual(["nicht"]);
  });

  // @spec WIKT-7
  it("holds no Latin that the corpus hardly attests", () => {
    // `Odera` is the river, `ordinatrum` a misspelling, and `autocinetum` a coinage for the car.
    expect(direction("de", "la").get("oder")).not.toContain("Odera");
    expect(direction("es", "la").has("ordenador")).toBe(false);
    expect(direction("es", "la").has("coche")).toBe(false);
  });

  // @spec WIKT-7
  it("writes Latin without length marks, and a word once", () => {
    const marked = ARTIFACTS.filter((a) => a.target === "la").flatMap((a) =>
      [...a.terms.values()].flat().filter((t) => /[\u0304\u0306]/.test(t.normalize("NFD"))),
    );
    expect(marked).toEqual([]);
    // The table writes both `homo` and `homō`.
    expect(direction("en", "la").get("man")).toEqual(["vir", "mas", "homo"]);
  });

  // @spec WIKT-4
  it("leads into Latin with the table's first term, and from Italian with the more frequent", () => {
    // `dies` is the more frequent, and `acies` the first in the Italian table.
    expect(direction("en", "la").get("time")![0]).toBe("tempus");
    expect(direction("it", "la").get("esercito")![0]).toBe("exercitus");
  });

  it("takes no Latin from the entry of a name spelled like the word", () => {
    // `Nava` is the river Nahe.
    expect(direction("de", "la").get("nahe") ?? []).not.toContain("Nava");
  });
});

// The list decides which accented vowels end an Italian word, so it is what the table answers to.
// @spec BAND-20
describe("Italian stand-ins", () => {
  it("cover every accented vowel an Italian word in the list ends on", () => {
    const missing = rankedIt.ranked.filter((w) => {
      const last = w.at(-1)!;
      return last.normalize("NFD") !== last && spellOut("it", w) === w;
    });
    expect(missing).toEqual([]);
  });
});

// Folding takes off a mark, so only a letter Unicode does not split needs a stand-in.
// @spec BAND-21
describe("French stand-ins", () => {
  it("cover every letter of the French list that Unicode does not split", () => {
    const unsplit = new Set(rankedFr.ranked.flatMap((w) => [...w.toLowerCase()]
      .filter((ch) => ch > "\u007f" && /\p{L}/u.test(ch) && ch.normalize("NFD") === ch)));
    expect([...unsplit].filter((ch) => spellOut("fr", ch) === ch)).toEqual([]);
    expect(unsplit.size).toBeGreaterThan(0);
  });
});

// German writes `ss` for `ß` in Switzerland and wrote `ß` for `ss` before 1996. The list
// holds each word once, in the spelling the dictionary writes.
// @spec FILTER-15
describe("spellings of another orthography", () => {
  it("holds a word once, in the spelling the dictionary writes", () => {
    for (const [other, word] of [
      ["grossvater", "großvater"], ["schiesserei", "schießerei"],
      ["bewußt", "bewusst"], ["genuß", "genuss"], ["blaß", "blass"],
    ]) {
      expect(held("de", other!), other).toBe(false);
      expect(held("de", word!), word).toBe(true);
    }
  });

  // Swiss `grosse` and `strasse` counted for `Gros` and `Strass`, whose forms they spell too.
  it("adds a respelt form's counts to its own word, not to the word it also spells", () => {
    expect(getWord("de", "gros")!.rank).toBeGreaterThan(10000);
    expect(getWord("de", "strass")?.rank ?? Infinity).toBeGreaterThan(30000);
    expect(getWord("de", "groß")!.rank).toBeLessThan(100);
  });

  // `Busse` is the plural of `Bus` and `Buße` a word of its own, and the checker takes both.
  it("leaves a spelling the checker accepts as it is", async () => {
    expect(await resolveForm("de", "busse")).toBe("bus");
    expect(held("de", "buße")).toBe(true);
    expect(held("de", "masse")).toBe(true);
  });

  // No keyboard has `œ`, so the subtitles write `coeur` beside `cœur`.
  it("holds a French word once, with its ligature", () => {
    // `belle-soeur` is written more often than `belle-sœur`, which would hold it back in German.
    for (const [other, word] of [["coeur", "cœur"], ["oeil", "œil"], ["soeur", "sœur"], ["belle-soeur", "belle-sœur"]]) {
      expect(held("fr", other!), other).toBe(false);
      expect(held("fr", word!), word).toBe(true);
    }
    expect(getWord("fr", "cœur")!.rank).toBeLessThan(400);
    // Its counts are the other spelling's too: the gate would drop `belle-soeur` alone.
    expect(getWord("fr", "belle-sœur")!.rank).toBeLessThan(8000);
  });

  // `moelle` and `coexister` are written with `oe`, and the checker refuses `mœlle`.
  it("leaves a French word written with oe as it is", () => {
    for (const w of ["moelle", "coexister"]) expect(held("fr", w), w).toBe(true);
  });

  // French writes `caecum` and `supernovae`, though its checker takes only `æ`.
  it("leaves French ae alone", () => {
    expect(held("fr", "caecum")).toBe(true);
  });

  // Switzerland writes no `ß`, so a word only Swiss sources use is never written with it.
  it("moves a spelling into one nobody writes", () => {
    expect(held("de", "ostpreußisch")).toBe(true);
    expect(held("de", "ostpreussisch")).toBe(false);
    // Austrian `dreigeschoßige` goes the other way, into `dreigeschossige`.
    expect(getWord("de", "dreigeschossig")!.rank).toBeLessThan(46000);
  });

  // The subtitles write the name `Russ` more often than `Ruß`, soot.
  it("moves a spelling only into one written at least as often", () => {
    expect(getWord("de", "ruß")!.rank).toBeGreaterThan(15000);
  });
});
