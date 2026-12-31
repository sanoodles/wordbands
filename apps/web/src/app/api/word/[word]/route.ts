import { getDefinitions, getWord, resolveMiss } from "@/lib/bands";
import { asListed, DEFAULT_SOURCE, isSourceLang, type SourceLang } from "@/lib/languages";
import { keptAtCdn } from "@/lib/cdn";
import type { WordBands } from "@/lib/types";

export const dynamic = "force-dynamic";

// @spec WIKT-8
async function withDefinitions(source: SourceLang, info: WordBands): Promise<WordBands> {
  const definitions = await getDefinitions(source, info.word);
  return definitions ? { ...info, definitions } : info;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ word: string }> },
) {
  // @spec ROUTE-7
  const { word } = await params;
  const source = new URL(req.url).searchParams.get("source") ?? DEFAULT_SOURCE;
  // @spec ROUTE-9
  if (!isSourceLang(source)) return new Response("unknown language", { status: 404, headers: keptAtCdn() });
  // @spec ROUTE-8, BAND-19, BAND-23
  const asked = asListed(word, source).toLowerCase();
  const info = getWord(source, asked);
  if (info) return Response.json(await withDefinitions(source, info), { headers: keptAtCdn() });
  // @spec FORM-4, FORM-7
  // Only on a miss: an inflected form, or a word typed with stand-ins such as `ss` for `ß`,
  // answers with the word it stands for, named as such.
  const found = await resolveMiss(source, asked);
  const resolved = found === null ? null : getWord(source, found.word);
  return resolved
    ? Response.json(
        { ...(await withDefinitions(source, resolved)), from: asked, ...(found!.respelt ? { respelt: true } : {}) },
        { headers: keptAtCdn() },
      )
    : new Response("not found", { status: 404, headers: keptAtCdn() });
}
