// An <abbr> with no title carries no expansion: the element alone says only "this is an
// abbreviation" (WCAG 3.1.4). The prop is easy to pass to a wrapper and never put on the
// element, which happened here once. No linter rule covers it, so this reads the source.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../", import.meta.url));

/** The lines of every `<abbr>` in a TSX source that has no `title` attribute of its own. */
function untitledAbbrs(source: string): number[] {
  const file = ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === "abbr") {
      // A spread may or may not carry a title, so only the attribute itself counts.
      const titled = node.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText(file) === "title");
      if (!titled) lines.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

/** `path:line` for every untitled `<abbr>` in the given sources. */
const offenders = (sources: (readonly [string, string])[]): string[] =>
  sources.flatMap(([path, source]) => untitledAbbrs(source).map((line) => `${path}:${line}`));

const tsxFiles = (): string[] =>
  readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((p) => p.endsWith(".tsx"));

describe("<abbr> titles", () => {
  it("flags an <abbr> whose title is missing, or might arrive only through a spread", () => {
    const source = [
      "export const A = () => <abbr>WCAG</abbr>;",
      'export const B = () => <abbr title="Web Content Accessibility Guidelines">WCAG</abbr>;',
      "export const C = (p: { title: string }) => <abbr {...p}>WCAG</abbr>;",
      "export const D = () => <p>A <abbr />, then <span title=\"x\">a span</span>.</p>;",
      "export const E = () => <Abbr>a component, not the element</Abbr>;",
    ].join("\n");
    expect(offenders([["fixture.tsx", source]])).toEqual(["fixture.tsx:1", "fixture.tsx:3", "fixture.tsx:4"]);
  });

  it("finds none in the app's components", () => {
    const sources = tsxFiles().map((path) => [path, readFileSync(SRC + path, "utf8")] as const);
    expect(sources.map(([path]) => path)).toContain("components/Workspace.tsx");
    expect(sources.every(([, source]) => source.length > 0)).toBe(true);
    expect(offenders(sources), "<abbr> needs a title: without one it holds no expansion").toEqual([]);
  });
});
