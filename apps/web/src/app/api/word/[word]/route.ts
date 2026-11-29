import { getWord, resolveMiss } from "@/lib/bands";
import { asListed, DEFAULT_SOURCE, isSourceLang } from "@/lib/languages";
import { keptAtCdn } from "@/lib/cdn";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ word: string }> },
) {
  // @spec ROUTE-7
  const { word } = await params;
  const source = new URL(req.url).searchParams.get("source") ?? DEFAULT_SOURCE;
  // @spec ROUTE-9
  if (!isSourceLang(source)) return new Response("unknown language", { status: 404, headers: keptAtCdn() });
  // @spec ROUTE-8, BAND-19
  const asked = asListed(word).toLowerCase();
  const info = getWord(source, asked);
  if (info) return Response.json(info, { headers: keptAtCdn() });
  // @spec FORM-4, FORM-7
  // Only on a miss: an inflected form, or a word typed with stand-ins such as `ss` for `ß`,
  // answers with the word it stands for, named as such.
  const found = await resolveMiss(source, asked);
  const resolved = found === null ? null : getWord(source, found.word);
  return resolved
    ? Response.json(
        { ...resolved, from: asked, ...(found!.respelt ? { respelt: true } : {}) },
        { headers: keptAtCdn() },
      )
    : new Response("not found", { status: 404, headers: keptAtCdn() });
}
