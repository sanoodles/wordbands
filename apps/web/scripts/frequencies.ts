// Reads the two frequency sources of every language except Latin. README.md lists the files.
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const input = (f: string) => resolve(here, "../data/inputs", f);

export interface FreqSource {
  file: string;
  /** "csv" = comma-separated with a header row, columns by name;
   *  "list" = whitespace-separated `word count`, no header, columns by index. */
  format: "csv" | "list";
  wordCol: string | number;
  freqCol: string | number;
  /**
   * Drop a form that occurs fewer times than this, before the merge. Omit it if the list's
   * column is not a count.
   */
  minCount?: number;
  /** The column is per million already, as SUBTLEX's SUBTLWF is. */
  perMillion?: boolean;
}

const wordfreqFile = (code: string) => `wordfreq-${code}.msgpack.gz`;

export const norm = (w: string) => w.normalize("NFC").replaceAll("’", "'").toLowerCase();

/** The subset of MessagePack that wordfreq's files use: arrays, maps, strings and small ints. */
function unpack(buf: Buffer): unknown {
  let i = 0;
  const str = (n: number) => {
    const s = buf.toString("utf8", i, i + n);
    i += n;
    return s;
  };
  const u16 = () => ((i += 2), buf.readUInt16BE(i - 2));
  const u32 = () => ((i += 4), buf.readUInt32BE(i - 4));
  const arr = (n: number): unknown[] => Array.from({ length: n }, () => next());
  const map = (n: number) => Object.fromEntries(Array.from({ length: n }, () => [next(), next()]));
  function next(): unknown {
    const b = buf[i++]!;
    if (b <= 0x7f) return b;
    if (b <= 0x8f) return map(b & 0x0f);
    if (b <= 0x9f) return arr(b & 0x0f);
    if (b <= 0xbf) return str(b & 0x1f);
    switch (b) {
      case 0xcc: return buf[i++]!;
      case 0xcd: return u16();
      case 0xce: return u32();
      case 0xd9: return str(buf[i++]!);
      case 0xda: return str(u16());
      case 0xdb: return str(u32());
      case 0xdc: return arr(u16());
      case 0xdd: return arr(u32());
      case 0xde: return map(u16());
    }
    throw new Error(`unexpected MessagePack byte 0x${b.toString(16)} at offset ${i - 1}`);
  }
  return next();
}

/**
 * wordfreq's large list, per million. Words share a bin of one hundredth of a Zipf unit:
 * bin `i` holds the words at 10^(-i/100) of all tokens.
 */
export function readWordfreq(code: string): Map<string, number> {
  const file = input(wordfreqFile(code));
  if (!existsSync(file)) throw new Error(`${wordfreqFile(code)} is missing from data/inputs/ (see README.md)`);
  const bins = unpack(gunzipSync(readFileSync(file))) as unknown[];
  const pm = new Map<string, number>();
  bins.forEach((words, i) => {
    if (i === 0) return; // the header, { format: "cB", version: 1 }
    for (const w of words as string[]) {
      const k = norm(w);
      pm.set(k, (pm.get(k) ?? 0) + 1e6 * 10 ** (-i / 100));
    }
  });
  return pm;
}

/** The subtitle list, per million, and its floor in the same unit. */
export function readSubtitles(freq: FreqSource): { pm: Map<string, number>; floor: number } {
  const lines = readFileSync(input(freq.file), "utf8").split(/\r?\n/);
  let wCol: number, fCol: number, start: number;
  if (freq.format === "csv") {
    const [header] = lines;
    // An empty input is a broken download, not a language with no words. Say so here
    // rather than letting indexOf return -1 and every row come out blank.
    if (header === undefined) throw new Error(`${freq.file} is empty`);
    const head = header.split(",");
    wCol = head.indexOf(freq.wordCol as string);
    fCol = head.indexOf(freq.freqCol as string);
    start = 1;
  } else {
    wCol = freq.wordCol as number;
    fCol = freq.freqCol as number;
    start = 0;
  }
  const raw = new Map<string, number>();
  let total = 0;
  for (const [i, line] of lines.entries()) {
    if (i < start) continue;
    const r = freq.format === "csv" ? line.split(",") : line.split(/\s+/);
    const w = r[wCol]?.trim();
    const f = Number(r[fCol]);
    if (!w || !(f > 0)) continue;
    const k = norm(w);
    raw.set(k, (raw.get(k) ?? 0) + f);
    total += f;
  }
  const scale = freq.perMillion ? 1 : 1e6 / total;
  const pm = new Map([...raw].map(([w, f]) => [w, f * scale]));
  return { pm, floor: (freq.minCount ?? 0) * scale };
}
