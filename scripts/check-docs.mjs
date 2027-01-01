#!/usr/bin/env node
// Checks that what the docs name still exists: files, symbols, commands, API routes, rules and
// links. The docs point at the code instead of repeating it, so a dead pointer is a lost fact.
//
// It reads text in backticks and the labels of Mermaid diagrams. It cannot tell a symbol from an
// ordinary word, so it checks only names like `getWord` and `MIN_SCORE`, not `source`.
//
//   node scripts/check-docs.mjs

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

// Names that belong to something outside the repo. An entry that no doc uses fails the check.
const EXTERNAL = {
  "the browser's or a library's": [
    "finalResponseHeadersStart", "responseStart", "triggerRef", "patch-fetch.js",
  ],
  "GitHub's": ["pull_request_review", "pull_request_target"],
  "Next's, which writes the files itself": [
    "experimental.agentUpgrade", "apps/web/AGENTS.md", "root-params.d.ts",
    "./.next-build/types/routes.d.ts",
  ],
  "an upstream download's": [
    "_full.txt", "<code>_full.txt", "<code>_50k.txt", "large_<code>.msgpack.gz", "<base>.dic",
    "<base>.aff", "latin14.txt", "kaikki.org-dictionary-Latin.jsonl.gz", "deu_news_2022_1M",
    "es_AR", "es_CO", "es_MX",
  ],
  "the accessibility probes', which are only on the maintainer's machine": [
    "p2-focus.mjs", "p3-states.mjs", "p6-skip.mjs", "p8-anchor.mjs", "readability.py",
    "accentRing", "borderVsPage", "ringContrast", "ringSelfContrast",
  ],
  "a file the docs say must not exist": ["app/layout.tsx"],
};
const external = new Set(Object.values(EXTERNAL).flat());

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26,
}).split("\n").filter((f) => f && existsSync(join(ROOT, f)));
const docs = files.filter((f) => f.endsWith(".md") && !f.startsWith(".claude/"));

// `<code>` in a doc and `${code}` in the code both stand for any value.
const blank = (s) => s.replace(/\$\{[^}]*\}|<[^>]*>|‹[^›]*›/g, "<>");
// Whole-line comments are dropped, because a comment can name what is gone.
const SELF = "scripts/check-docs.mjs";
const code = files
  .filter((f) => f !== SELF && !f.startsWith(".claude/") && !/\/data\/|pnpm-lock|fondue\.css$/.test(f))
  .filter((f) => /\.(tsx?|mjs|css|ya?ml|json)$|^\.githooks\//.test(f))
  .map((f) => read(f).replace(/^\s*(\/\/|\/?\*|#).*$/gm, ""))
  .join("\n");
const names = new Set(code.match(/[A-Za-z_$][\w$]*/g));
const codeBlank = blank(code);

const scripts = new Set(
  ["package.json", "apps/web/package.json"].flatMap((f) => Object.keys(JSON.parse(read(f)).scripts)),
);
const PNPM_OWN = new Set(["install", "approve-builds"]);
const rules = new Set([...read("SPEC.md").matchAll(/^\|\s*`?([A-Z]+-\d+)`?\s*\|/gm)].map((m) => m[1]));
const areas = new Set([...rules].map((r) => r.split("-")[0]));

const FILE = /^[\w.\/\[\]<>@-]+\.(tsx?|m?js|css|ya?ml|json|md|txt|py|svg|csv|dic|aff|gz)$/;
const SYMBOL = /^(?:[a-z$][\w$]*[A-Z_][\w$]*|[A-Z][A-Z\d]*_[A-Z\d_]+|[A-Z][a-z\d]+(?:[A-Z][a-z\d]*)+)$/;

function fileExists(name) {
  const want = blank(name).replace(/^\.\//, "");
  const pattern = (s) =>
    s.split("<>").map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\w<>-]+");
  const re = new RegExp(`(^|/)${pattern(want)}$`);
  // The build's inputs are not committed, but the code that reads them names them.
  const inCode = new RegExp(`(?<![\\w.-])${pattern(want.split("/").pop())}(?![\\w-])`);
  return files.some((f) => re.test(f)) || inCode.test(codeBlank);
}

const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/ /g, "-");
const anchors = (f) => new Set([...read(f).matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1])));

const dead = [];
const used = new Set();
let count = 0;
for (const doc of docs) {
  const say = (line, what) => dead.push(`${doc}:${line}  ${what}`);
  let fence = null;
  for (const [i, line] of read(doc).split("\n").entries()) {
    const n = i + 1;
    const mark = /^\s*```(\w*)/.exec(line);
    if (mark) { fence = fence === null ? mark[1] : null; continue; }

    for (const m of line.matchAll(/\bpnpm (?:--filter \S+ )?([a-z][\w:-]*)/g)) {
      // In prose, "pnpm" is also just a word.
      const quoted = fence !== null || line.slice(0, m.index).split("`").length % 2 === 0;
      if (!quoted) continue;
      count++;
      if (!scripts.has(m[1]) && !PNPM_OWN.has(m[1])) say(n, `no command \`pnpm ${m[1]}\``);
    }
    for (const [, route] of line.matchAll(/(?<![\w.])\/api\/([a-z][\w-]*)/g)) {
      count++;
      if (!files.some((f) => f.startsWith(`apps/web/src/app/api/${route}/`))) say(n, `no route /api/${route}`);
    }
    if (fence !== null && fence !== "mermaid") continue;

    for (const [, to] of fence ? [] : line.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(to)) continue;
      count++;
      const [path, hash] = decodeURIComponent(to).split("#");
      const target = path ? normalize(join(dirname(doc), path)) : doc;
      if (!existsSync(join(ROOT, target))) say(n, `no file ${to}`);
      else if (hash && !anchors(target).has(hash)) say(n, `no heading #${hash} in ${target}`);
    }

    const spans = fence
      ? (line.match(/"[^"]*"/g)?.join(" ").match(/[\w$.\/‹›-]+/g) ?? []).map((s) => s.replace(/\.$/, ""))
      : [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const span of spans) {
      if (external.has(span)) { used.add(span); continue; }
      if (/^[A-Z]+-\d+$/.test(span)) {
        if (!areas.has(span.split("-")[0])) continue;
        count++;
        if (!rules.has(span)) say(n, `no rule ${span}`);
      } else if (FILE.test(span) || (fence && FILE.test(blank(span)))) {
        count++;
        if (!fileExists(span)) say(n, `no file ${span}`);
      } else {
        // `a.b` and `f()` name two symbols and one.
        for (const s of span.replace(/\(\)$/, "").split(".")) {
          if (!SYMBOL.test(s) || !/^[\w$.]+(\(\))?$/.test(span)) continue;
          count++;
          if (!names.has(s)) say(n, `no symbol ${s}`);
        }
      }
    }
  }
}

// Fail if the docs' format changed. Otherwise the script would check nothing and pass.
if (count < 100) {
  console.error(`docs: found only ${count} names in ${docs.length} files`);
  process.exit(1);
}
console.log(`docs: ${count} names in ${docs.length} files`);

const unused = [...external].filter((e) => !used.has(e));
if (dead.length) console.error(`\nNothing in the repo has these names:\n  ${dead.join("\n  ")}`);
if (unused.length) console.error(`\nNo doc uses these entries of EXTERNAL: ${unused.join(", ")}`);
if (dead.length || unused.length) {
  console.error("\nCorrect the doc, or add the name to EXTERNAL if it belongs to something else.");
  process.exit(1);
}
