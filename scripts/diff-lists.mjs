#!/usr/bin/env node
// Prints what a rebuild changed in the word lists, to be read before a commit. It compares the
// files in the checkout with those of a commit. The list builds run it when they finish.
//
//   node scripts/diff-lists.mjs [lang] [commit]   # every language, and HEAD, if omitted

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const ROOT = new URL("..", import.meta.url);
const LANGS = ["en", "es", "fr", "de", "pt", "it", "la"];
const args = process.argv.slice(2);
const only = args.filter((a) => LANGS.includes(a));
const REF = args.find((a) => !LANGS.includes(a)) ?? "HEAD";
const MAX_SHOWN = 60;
// A frequent word that the dictionary does not define is often a fault: "jour-là". Further down the
// list, too many of them are real words.
const UNDEFINED_TOP = 6000;
const SAMPLE = 20;

const now = (path) => JSON.parse(readFileSync(new URL(path, ROOT), "utf8"));
const before = (path) =>
  JSON.parse(execFileSync("git", ["show", `${REF}:${path}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }));

// An even spread, because the first ones alone would all be frequent words.
function print(title, items) {
  if (!items.length) return;
  const step = Math.max(1, items.length / MAX_SHOWN);
  const shown = Array.from({ length: Math.min(items.length, MAX_SHOWN) }, (_, i) => items[Math.floor(i * step)]);
  console.log(`  ${title}, ${items.length}: ${shown.join(", ")}`);
}

for (const code of only.length ? only : LANGS) {
  const list = `apps/web/data/wordbands.${code}.json`;
  const forms = `apps/web/data/forms.${code}.json`;
  const [a, b] = [before(list), now(list)];
  const [formsA, formsB] = [before(forms), now(forms)];
  const index = ({ ranked, cefrBands }) =>
    new Map(ranked.map((word, i) => [word.toLowerCase(), {
      word, rank: i + 1, band: cefrBands.find((d) => d.max === null || i < d.max)?.key,
    }]));
  const [was, is] = [index(a), index(b)];
  const both = [...is].filter(([key]) => was.has(key)).map(([key, e]) => [was.get(key), e]);

  console.log(code);
  print("entered", [...is].filter(([key]) => !was.has(key)).map(([, e]) => `${e.word} ${e.rank}`));
  print("left", [...was].filter(([key]) => !is.has(key)).map(([, e]) => `${e.word} ${e.rank}`));
  print("capitals changed", both.filter(([x, y]) => x.word !== y.word).map(([, y]) => y.word));
  print("band changed", both.filter(([x, y]) => x.band !== y.band).map(([x, y]) => `${y.word} ${x.band}>${y.band}`));
  print("form opens another word", Object.keys({ ...formsA, ...formsB })
    .filter((f) => formsA[f] !== formsB[f] && !is.has(f))
    .map((f) => `${f} ${formsA[f] ?? "-"}>${formsB[f] ?? "-"}`));
  // Random, because a sample at even steps hid the junk when the spell gate was measured.
  console.log(`  random sample: ${Array.from({ length: SAMPLE }, () =>
    b.ranked[Math.floor(Math.random() * b.ranked.length)]).join(", ")}`);
  if (code === "la") continue; // Its levels come from elsewhere.
  const { digest, levels } = now(`apps/web/data/defining.${code}.json`);
  if (digest !== createHash("sha256").update(b.ranked.join("\n")).digest("hex").slice(0, 16))
    console.log("  the defining levels are older than the list, so build them again");
  else print("frequent without a definition",
    b.ranked.slice(0, UNDEFINED_TOP).filter((w, i) => levels[i] === "-" && w === w.toLowerCase()));
}
