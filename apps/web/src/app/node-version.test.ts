// Vercel reads no version file, so the Node major it builds and runs on is repeated in this
// package's `engines`. CI reads .node-version itself. Apart, the two would test one Node
// and ship another, and nothing else would notice. The root package repeats it for `pnpm install`.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("Node version", () => {
  it.each([
    ["this package, for Vercel", "../../package.json"],
    ["the root package", "../../../../package.json"],
  ])("is the major .node-version names, in %s", (_, path) => {
    const pinned = read("../../../../.node-version").trim();
    const { engines } = JSON.parse(read(path));
    expect(engines.node).toBe(`${pinned}.x`);
  });
});
