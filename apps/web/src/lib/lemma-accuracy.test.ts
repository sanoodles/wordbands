import { expect, it } from "vitest";
import { getWord, resolveMiss } from "@/lib/bands";
import reference from "../../data/lemma-reference.json";

// Opens the most frequent forms of a language, and compares each entry with the base word that
// people gave the form. Some differences are only conventions, so a floor is a guard against a
// loss, and not a target. `pnpm lemmas:report` prints the differences, most frequent first.
const FLOORS = { en: 96, es: 97, fr: 95, de: 93.5, pt: 95 };

// @spec FILTER-24
it.each(Object.keys(FLOORS) as (keyof typeof FLOORS)[])("opens the right word for common forms in %s", async (lang) => {
  const forms = Object.entries<string>(reference[lang].forms);
  const wrong: string[] = [];
  for (const [form, lemma] of forms) {
    const opened = getWord(lang, form)?.word ?? (await resolveMiss(lang, form))?.word ?? "nothing";
    if (opened.toLowerCase() !== lemma) wrong.push(`${form} opens ${opened}, not ${lemma}`);
  }
  const share = 100 * (1 - wrong.length / forms.length);
  if (process.env.LEMMA_REPORT) console.log(`${lang}: ${share.toFixed(1)}% of ${forms.length}\n${wrong.join("\n")}`);
  expect(share, wrong.join("\n")).toBeGreaterThanOrEqual(FLOORS[lang]);
});
