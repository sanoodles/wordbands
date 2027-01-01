#!/usr/bin/env node
// Checks that a deployment decodes route params as the table in SPEC.md says.
//
// Vercel decodes the path once before Next does, so a param is decoded once more there than
// under `next start`. The tests cannot see this, because they call the handlers directly.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// The production alias, not a deployment's own URL: Deployment Protection answers those
// with a 302 to a Vercel login, which would read here as every row having changed at once.
const TARGET = process.argv[2] ?? process.env.WORDBANDS_URL ?? "https://wordbands.vercel.app";

// The script reads the rows from SPEC.md, so the table and the check cannot differ. It uses the
// Vercel column. If a row answers 200, it checks the word too, because %2577ater has to open
// "water".
// @spec ROUTE-1, ROUTE-2, ROUTE-3, ROUTE-4, ROUTE-5, ROUTE-6
const DOC = join(dirname(fileURLToPath(import.meta.url)), "..", "SPEC.md");
const SECTION = "ROUTE";

function readRows() {
  const doc = readFileSync(DOC, "utf8");
  const from = doc.indexOf(`## ${SECTION} `);
  if (from < 0) throw new Error(`no "## ${SECTION}" section`);

  const rows = [];
  for (const line of doc.slice(from).split("\n")) {
    // The section ends at the next heading; the table is the only one in it.
    if (rows.length && !line.startsWith("|")) break;
    const cells = line.split("|").slice(1, -1).map((c) => c.replaceAll("`", "").replaceAll("*", "").trim());
    if (cells.length !== 4) continue;

    const id = /^(ROUTE-\d+)$/.exec(cells[0])?.[1];
    const param = cells[1].startsWith("/api/word/") ? cells[1].slice("/api/word/".length) : null;
    const [, status, word] = /^(\d{3})(?:\s+(\S+))?$/.exec(cells[3]) ?? [];
    if (!id || param === null || !status) continue;
    rows.push(word === undefined ? { id, param, status: Number(status) } : { id, param, status: Number(status), word });
  }
  // Fail if the table's format changed. Otherwise the script would check nothing and pass.
  if (rows.length < 2) throw new Error(`parsed ${rows.length} rows from the ${SECTION} table`);
  return rows;
}

let ROWS;
try {
  ROWS = readRows();
} catch (err) {
  // Reading the table is half the check. A reformatted one must say so in a line, not
  // arrive as a stack trace over a green-looking exit.
  console.error(`cannot read the decode table: ${err.message}`);
  console.error(`Expected an | ID | Request | ... | Vercel | table under "## ${SECTION}" in SPEC.md.`);
  process.exit(1);
}

// Not curl: it refuses to send the bare `%` row at all. Node's URL leaves a path exactly
// as written, which is the whole point of these rows.
async function probe({ id, param, status, word }) {
  const res = await fetch(`${TARGET}/api/word/${param}?source=en`, { redirect: "manual" });
  const got = { status: res.status };
  if (res.status === 200) got.word = await res.json().then((b) => b.word, () => undefined);

  const want = word === undefined ? { status } : { status, word };
  const ok = Object.keys(want).every((k) => got[k] === want[k]);
  return { id, param, want, got, ok };
}

const show = ({ status, word }) => (word === undefined ? `${status}` : `${status} ${word}`);

let results;
try {
  results = await Promise.all(ROWS.map(probe));
} catch (err) {
  // A check that could not check is not a pass.
  console.error(`unreachable: ${TARGET}`);
  console.error(err.message);
  process.exit(1);
}

for (const { id, param, want, got, ok } of results) {
  const line = ` ${id.padEnd(9)} /api/word/${param}`.padEnd(38);
  console.log(`${ok ? "  ok" : "FAIL"}${line} ${show(got)}${ok ? "" : `   want ${show(want)}`}`);
}

const bad = results.filter((r) => !r.ok);
if (bad.length === 0) {
  console.log(`\nroute-param decoding on ${TARGET} matches SPEC.md`);
} else {
  console.error(`\n${bad.length} of ${results.length} rows changed on ${TARGET}: ${bad.map((r) => r.id).join(", ")}.`);
  console.error(`Re-measure both columns and update the table under "## ${SECTION}" in SPEC.md.`);
  process.exit(1);
}
