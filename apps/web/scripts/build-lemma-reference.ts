// Builds `data/lemma-reference.<code>.json`: common forms, the lemma that people gave each one in
// a treebank, and how often each is written. `lemma-accuracy.test.ts` scores the lists against it.
//
//   tsx scripts/build-lemma-reference.ts
//
// Only a new treebank release or a new frequency source calls for another run. A rebuild of the
// word lists does not, because the reference must not depend on what it judges.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { norm, readSubtitles, readWordfreq } from "./frequencies";

const data = (f: string) => resolve(dirname(fileURLToPath(import.meta.url)), "../data", f);

// A form with fewer uses in the treebank may have its lemma from one annotator's slip.
const MIN_USES = 10;
// Below this share, the form belongs to several words, and no single entry is the right answer.
const MIN_SHARE = 0.8;
const WORD = /^\p{L}+$/u;
const SKIP_POS = new Set(["PROPN", "PUNCT", "SYM", "X"]);

const code = "es";
const uses = new Map<string, Map<string, number>>();
const count = (form: string, lemma: string) => {
  const lemmas = uses.get(form) ?? uses.set(form, new Map()).get(form)!;
  lemmas.set(lemma, (lemmas.get(lemma) ?? 0) + 1);
};

for (const part of ["train", "dev", "test"]) {
  for (const line of readFileSync(data(`inputs/ud-${code}-${part}.conllu`), "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [id, form, lemma, pos] = line.split("\t") as [string, string, string, string];
    // `3-4 del` stands for the two words after it. It has no lemma, so these uses count against
    // the form: `al` is hardly ever a word of its own.
    if (id.includes("-")) count(norm(form), "");
    else if (!SKIP_POS.has(pos)) count(norm(form), norm(lemma));
  }
}

const { pm: subtitles } = readSubtitles({
  file: `freq-${code}.txt`, format: "list", wordCol: 0, freqCol: 1,
});
const wordfreq = readWordfreq(code);

const forms: [form: string, lemma: string, perMillion: number][] = [];
let ambiguous = 0;
for (const [form, lemmas] of uses) {
  const total = [...lemmas.values()].reduce((a, b) => a + b, 0);
  if (total < MIN_USES || !WORD.test(form)) continue;
  const [lemma, top] = [...lemmas].reduce((a, b) => (b[1] > a[1] ? b : a));
  if (lemma === "") continue;
  if (top / total < MIN_SHARE) {
    ambiguous++;
    continue;
  }
  const perMillion = ((subtitles.get(form) ?? 0) + (wordfreq.get(form) ?? 0)) / 2;
  forms.push([form, lemma, Number(perMillion.toFixed(2))]);
}
forms.sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1));

const out = data(`lemma-reference.${code}.json`);
const head = {
  lang: code,
  source: "UD_Spanish-AnCora r2.19, https://github.com/UniversalDependencies/UD_Spanish-AnCora",
  license: "CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
  changes: "Counted by form. Only common forms with one clear lemma are kept, with a frequency added.",
};
// One form a line, so that a diff shows which ones a new release changed.
writeFileSync(out, `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "forms": [\n${
  forms.map((f) => `    ${JSON.stringify(f)}`).join(",\n")}\n  ]\n}\n`);
console.log(`${forms.length} forms -> ${out}; ${ambiguous} left out, because they belong to several words`);
