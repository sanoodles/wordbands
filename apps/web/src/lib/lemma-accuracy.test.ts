import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getWord, resolveMiss } from "@/lib/bands";
import reference from "../../data/lemma-reference.es.json";

// Scores which entry a common form opens against the lemma that people gave it in a treebank.
// The score is computed here and stored nowhere, so it cannot go stale.
// docs/build-filters.md, "Lemma accuracy", says how to read it. `pnpm lemmas:report` prints it.

const pairs = (s: string) => s.trim().split(/\s+/);

/**
 * `form>entry` pairs where the treebank differs and our entry is still right. Each one hides a
 * form from the score, so add one only if a reader who types the form is well served.
 */
const ACCEPTED: Record<string, string[]> = {
  "the treebank files every pronoun under `yo`, `tú` or `él`, and every article under `el`": pairs(`
    la>la lo>lo se>se le>le mí>mí les>les ellos>ellos los>los las>la me>me nos>nos
  `),
  "the treebank files a short form and its long form under one lemma, and not always the long one": pairs(`
    tan>tan buen>bueno buenos>bueno buenas>bueno primer>primer tercer>tercer mala>malo malos>malo
  `),
  "our lists file a feminine noun under the masculine": pairs(`
    hija>hijo niña>niño secretaria>secretario presidenta>presidente vicepresidenta>vicepresidente
    productora>productor diputada>diputado campeona>campeón operadora>operador consejera>consejero
    esposa>esposo hermana>hermano directora>director viuda>viudo
  `),
  // Not if the participle is an entry too: `privados` belongs to `privado`, not to `privar`.
  "our lists file a participle under its verb": pairs(`
    dispuesto>disponer preocupado>preocupar armado>armar dirigida>dirigir formada>formar
    abiertas>abrir determinados>determinar prevista>prever acompañado>acompañar dedicada>dedicar
    creada>crear presentada>presentar integrado>integrar integrada>integrar marcada>marcar
    vinculado>vincular celebrada>celebrar celebradas>celebrar abierta>abrir ocupada>ocupar
    basado>basar publicada>publicar satisfecho>satisfacer celebrado>celebrar denominado>denominar
    registrados>registrar
  `),
  "the form is also an interjection, which the verb's entry would hide": pairs("vale>vale"),
  "a Roman numeral, or a Latin or Catalan word, is not in the Spanish list": pairs(`
    i>- ii>- xx>- v>- nou>- president>- baix>-
  `),
};

// A little under the scores of the day they were set, so that a rebuild may move a few rare forms.
// Raise them after a fix. Lower one only for a loss that was read and accepted.
const FLOORS = { uses: 99.5, forms: 98.3, heldBackForms: 95.0 };

interface Row {
  form: string;
  lemma: string;
  perMillion: number;
  opened: string;
}

// The same path as a lookup: the list first, then the forms map.
const openedBy = async (form: string) =>
  (getWord("es", form)?.word ?? (await resolveMiss("es", form))?.word ?? "-").toLowerCase();

// One at a time: the forms map is cached only once it is built, so lookups started together would
// each build a copy, and thousands of copies fill the memory.
const rows: Row[] = [];
for (const [form, lemma, perMillion] of reference.forms as [string, string, number][]) {
  rows.push({ form, lemma, perMillion, opened: await openedBy(form) });
}

// A fifth of the forms, chosen by hash so that a new release moves none of the others. Nobody
// sees which of them are wrong, because an exception written for one would spoil the sample.
const isHeldBack = (form: string) => createHash("sha256").update(form).digest()[0]! % 5 === 0;
const heldBack = rows.filter((r) => isHeldBack(r.form));
const shown = rows.filter((r) => !isHeldBack(r.form));

const accepted = new Set(Object.values(ACCEPTED).flat());
const agrees = (r: Row) => r.opened === r.lemma;
const isRight = (r: Row) => agrees(r) || accepted.has(`${r.form}>${r.opened}`);

const share = (of: Row[], ok: (r: Row) => boolean, weight: (r: Row) => number) => {
  const sum = (rs: Row[]) => rs.reduce((a, r) => a + weight(r), 0);
  return (100 * sum(of.filter(ok))) / sum(of);
};
const byUse = (r: Row) => r.perMillion;
const byForm = () => 1;

const scores = {
  uses: share(shown, isRight, byUse),
  forms: share(shown, isRight, byForm),
  heldBackForms: share(heldBack, agrees, byForm),
};
const wrong = shown.filter((r) => !isRight(r)); // the reference is sorted by frequency
const list = (rs: Row[]) =>
  rs.map((r) => `${r.form} opens ${r.opened}, not ${r.lemma} (${r.perMillion} per million)`).join("\n");

if (process.env.LEMMA_REPORT) {
  const pct = (n: number) => `${n.toFixed(1)}%`;
  console.log([
    `Spanish, ${rows.length} forms`,
    `${pct(scores.uses)} of uses and ${pct(scores.forms)} of forms open the right entry`,
    `${accepted.size} differences from the treebank are accepted`,
    `Without them: ${pct(share(shown, agrees, byForm))} of forms, and ${pct(scores.heldBackForms)} of the ${heldBack.length} held back`,
    `\n${wrong.length} wrong, most frequent first:`,
    list(wrong),
  ].join("\n"));
}

// @spec FILTER-24
describe("lemma accuracy in Spanish", () => {
  it.each(["uses", "forms"] as const)("keeps the share of %s above its floor", (key) => {
    expect(scores[key], list(wrong.slice(0, 30))).toBeGreaterThanOrEqual(FLOORS[key]);
  });

  it("keeps the held-back forms above their floor", () => {
    expect(scores.heldBackForms).toBeGreaterThanOrEqual(FLOORS.heldBackForms);
  });

  // Otherwise a pair would outlive its reason, and then hide the same error when it came back.
  it("accepts no difference that is gone", () => {
    const found = new Set(shown.filter((r) => !agrees(r)).map((r) => `${r.form}>${r.opened}`));
    expect([...accepted].filter((p) => !found.has(p))).toEqual([]);
  });
});
