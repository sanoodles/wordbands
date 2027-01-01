// Builds `data/lemma-reference.json`: the base word that people gave each common form in a
// treebank. `lemma-accuracy.test.ts` checks the lists against it. Only a new treebank release
// calls for another run, because the reference must not depend on the lists that it judges.
//
//   tsx scripts/build-lemma-reference.ts
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { norm, readWordfreq } from "./frequencies";

const data = (f: string) => resolve(dirname(fileURLToPath(import.meta.url)), "../data", f);

// docs/build-filters.md says why Italian and Latin are missing.
const TREEBANKS = {
  en: ["UD_English-EWT", "CC BY-SA 4.0"],
  es: ["UD_Spanish-AnCora", "CC BY 4.0"],
  fr: ["UD_French-GSD", "CC BY-SA 4.0"],
  de: ["UD_German-GSD", "CC BY-SA 4.0"],
  pt: ["UD_Portuguese-Bosque", "CC BY-SA 4.0"],
} as const;
const FORMS = 1000;
// With fewer uses, one annotator's slip could decide. With a lower share, the form belongs to
// several words, and no single entry is right.
const MIN_USES = 10;
const MIN_SHARE = 0.8;
// Treebanks file pronouns and articles by conventions of their own: `la` under `el`.
const SKIP_POS = new Set(["PROPN", "PUNCT", "SYM", "X", "PRON", "DET"]);

const reference = Object.entries(TREEBANKS).map(([code, [name, license]]) => {
  const uses = new Map<string, string[]>();
  for (const part of ["train", "dev", "test"]) {
    let joinedTo = 0;
    for (const line of readFileSync(data(`inputs/ud-${code}-${part}.conllu`), "utf8").split("\n")) {
      if (!line) joinedTo = 0;
      if (!/^\d+[-\t]/.test(line)) continue;
      const [id, form, lemma, pos] = line.split("\t") as [string, string, string, string];
      // `3-4 won't` stands for the next two lines, `wo` and `n't`, which nobody types.
      if (id.includes("-")) joinedTo = Number(id.split("-")[1]);
      else if (Number(id) <= joinedTo) continue;
      const f = norm(form);
      if (!/^\p{L}{2,}$/u.test(f)) continue;
      if (!uses.has(f)) uses.set(f, []);
      uses.get(f)!.push(id.includes("-") || SKIP_POS.has(pos) ? "" : norm(lemma));
    }
  }
  const frequency = readWordfreq(code);
  const forms = [...uses].flatMap(([form, lemmas]) => {
    const top = [...lemmas].sort()[Math.floor(lemmas.length / 2)]!; // a majority holds the middle
    const share = lemmas.filter((l) => l === top).length / lemmas.length;
    return top && lemmas.length >= MIN_USES && share >= MIN_SHARE ? [[form, top] as const] : [];
  });
  forms.sort(([a], [b]) => (frequency.get(b) ?? 0) - (frequency.get(a) ?? 0) || (a < b ? -1 : 1));
  const source = `https://github.com/UniversalDependencies/${name} r2.19, ${license}, reduced to common forms`;
  return [code, { source, forms: Object.fromEntries(forms.slice(0, FORMS)) }];
});
writeFileSync(data("lemma-reference.json"), `${JSON.stringify(Object.fromEntries(reference), null, 1)}\n`);
