import { getDefiningPoints } from "@/lib/bands";
import { DEFAULT_SOURCE, hasDefining, isSourceLang } from "@/lib/languages";
import { keptAtCdn } from "@/lib/cdn";

export const dynamic = "force-dynamic";

// @spec ROUTE-9, BAND-13
export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get("source") ?? DEFAULT_SOURCE;
  if (!isSourceLang(source)) return new Response("unknown language", { status: 404, headers: keptAtCdn() });
  // @spec BAND-11
  if (!hasDefining(source)) return new Response("unknown view", { status: 404, headers: keptAtCdn() });
  return Response.json(getDefiningPoints(source), { headers: keptAtCdn() });
}
