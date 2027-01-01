import { getBandSummary } from "@/lib/bands";
import { DEFAULT_SOURCE, hasDefining, isSourceLang } from "@/lib/languages";
import { keptAtCdn } from "@/lib/cdn";
import { isView } from "@/lib/types";

export const dynamic = "force-dynamic";

// @spec ROUTE-9
export async function GET(
  req: Request,
  { params }: { params: Promise<{ view: string }> },
) {
  const { view } = await params;
  if (!isView(view)) return new Response("unknown view", { status: 404, headers: keptAtCdn() });
  const source = new URL(req.url).searchParams.get("source") ?? DEFAULT_SOURCE;
  if (!isSourceLang(source)) return new Response("unknown language", { status: 404, headers: keptAtCdn() });
  // @spec BAND-11
  if (view === "defining" && !hasDefining(source)) return new Response("unknown view", { status: 404, headers: keptAtCdn() });
  return Response.json(getBandSummary(source, view), { headers: keptAtCdn() });
}
