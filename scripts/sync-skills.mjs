#!/usr/bin/env node
// Syncs the vendored skills under .claude/skills/ with their upstreams in SOURCES.
//
// Which skills are vendored is read off the disk, not listed here: any directory in
// .claude/skills/ that an upstream also has is synced from it. Vendoring a new one is a
// `cp`, and un-vendoring one is an `rm`, with no edit to this file either way.

import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { readdir, readFile, writeFile, mkdir, rm, rmdir } from "node:fs/promises";

const SOURCES = [
  { repo: "vercel/next.js", ref: "canary", dir: "skills" },
  { repo: "Frontify/fondue", ref: "main", dir: "packages/sdk/skills" },
];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = join(ROOT, ".claude", "skills");

const check = process.argv.includes("--check");

const headers = {
  accept: "application/vnd.github+json",
  "user-agent": "wordbands-skills-sync",
  ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

// One download at a time, half a second apart: CLAUDE.md's rule for calling a third party.
const PAUSE_MS = 500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A weekly cron must not fail on a transient upstream 5xx. The two statuses worth
// failing fast on are a 4xx, which will not fix itself, and a rate limit, where backoff
// cannot clear a budget that refills hourly and retrying spends the next window too.
async function fetchRetry(url, init, tries = 3) {
  let last;
  for (let attempt = 1; attempt <= tries; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      last = err;
      res = null;
    }

    if (res?.ok) return res;

    if (res) {
      if (res.headers.get("x-ratelimit-remaining") === "0") {
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
        const mins = Math.max(1, Math.ceil((reset - Date.now()) / 60000));
        throw new Error(
          `GitHub API rate limit reached; it resets in ${mins} min. ` +
            `Unauthenticated requests are capped at 60/hour per IP — set GITHUB_TOKEN to raise it.`,
        );
      }
      last = new Error(`${url} -> ${res.status} ${res.statusText}`);
      if (res.status < 500) throw last;
    }

    if (attempt < tries) await sleep(60_000 * attempt);
  }
  throw last;
}

async function upstreamTree({ repo, ref, dir }) {
  const url = `https://api.github.com/repos/${repo}/git/trees/${ref}:${dir}?recursive=1`;
  const res = await fetchRetry(url, { headers });
  const { tree, truncated } = await res.json();
  await sleep(PAUSE_MS);
  if (truncated) throw new Error(`${repo}@${ref}/${dir}: upstream tree came back truncated`);
  return tree;
}

async function upstreamFile({ repo, ref, dir }, path) {
  const url = `https://raw.githubusercontent.com/${repo}/${ref}/${dir}/${path}`;
  const res = await fetchRetry(url, { headers: { "user-agent": headers["user-agent"] } });
  const text = await res.text();
  await sleep(PAUSE_MS);
  return text;
}

async function walk(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(full.slice(base.length + 1));
  }
  return out;
}

// Leaving empty directories behind would make the next run's deletion list lie.
async function pruneEmpty(dir, stopAt) {
  for (let at = dir; at !== stopAt; at = dirname(at)) {
    try {
      await rmdir(at);
    } catch {
      return;
    }
  }
}

// An expected failure — a rate limit, upstream down — is a message, not a stack trace.
// Both hooks: a rejected top-level await reaches one or the other depending on how Node
// is configured to treat unhandled rejections.
const die = (err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
};
process.on("uncaughtException", die);
process.on("unhandledRejection", die);

async function syncSkill(source, tree, skill) {
  const dir = join(SKILLS, skill);
  const want = tree.filter((e) => e.type === "blob" && e.path.startsWith(`${skill}/`)).map((e) => e.path);
  const have = await walk(dir);

  for (const path of want) {
    const rel = path.slice(skill.length + 1);
    const dest = join(dir, rel);
    const next = await upstreamFile(source, path);
    const current = have.includes(rel) ? await readFile(dest, "utf8") : null;
    if (current === next) continue;
    changes.push({ skill, rel, kind: current === null ? "added" : "changed" });
    if (check) continue;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, next);
  }

  for (const rel of have) {
    if (want.includes(`${skill}/${rel}`)) continue;
    changes.push({ skill, rel, kind: "deleted" });
    if (check) continue;
    const dest = join(dir, rel);
    await rm(dest);
    await pruneEmpty(dirname(dest), dir);
  }
}

const localSkills = (await readdir(SKILLS, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

const changes = [];
const claimed = new Map();

for (const source of SOURCES) {
  const name = `${source.repo}@${source.ref}/${source.dir}`;
  const tree = await upstreamTree(source);
  const upstreamSkills = tree
    .filter((e) => e.type === "tree" && !e.path.includes("/") && !e.path.startsWith("."))
    .map((e) => e.path);

  const vendored = localSkills.filter((skill) => upstreamSkills.includes(skill));
  const unvendored = upstreamSkills.filter((skill) => !localSkills.includes(skill));

  // An upstream that moved its skills would otherwise pass as up to date.
  if (vendored.length === 0) throw new Error(`${name}: no directory in ${SKILLS} matches a skill upstream`);
  for (const skill of vendored) {
    if (claimed.has(skill)) throw new Error(`${skill} is a skill in both ${claimed.get(skill)} and ${name}`);
    claimed.set(skill, name);
  }

  for (const skill of vendored) await syncSkill(source, tree, skill);

  console.log(`vendored from ${name}: ${vendored.join(", ")}`);
  if (unvendored.length > 0) console.log(`  not vendored: ${unvendored.join(", ")}`);
}

if (changes.length === 0) {
  console.log("up to date");
} else {
  if (check) console.log("drift found; nothing written");
  for (const { skill, rel, kind } of changes) console.log(`  ${kind.padEnd(7)} ${skill}/${rel}`);
}

if (check && changes.length > 0) process.exit(1);
