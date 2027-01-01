// A year is the longest Vercel's CDN keeps anything; a deploy empties it sooner.
const A_YEAR = 31536000;

/**
 * Lets Vercel's CDN keep an answer. A deploy empties the CDN, and the browser never gets this
 * header. With `Cache-Control`, a browser could keep an old deploy's answer and give it to a
 * newer page that reads another shape.
 * @spec HEAD-6
 */
export function keptAtCdn(seconds = A_YEAR): Record<string, string> {
  return { "Vercel-CDN-Cache-Control": `max-age=${seconds}` };
}
