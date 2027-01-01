# How fast the page must load on a phone

`SPEC.md` holds the page's budget on a phone, and what "phone" means there, under `LOAD`. This document
explains what the budget covers, and how to measure it.

## What the budget covers

The search field is in the HTML, so it shows at the first paint, on a first visit and on a repeat visit.
It has a budget only on a repeat visit. It offers suggestions only after the browser has run the page's
JavaScript. That is about 600 ms into a repeat visit on a simulated phone. Text typed before then stays
in the field. Enter works too, because the field is in a plain form.

The word chips, which are the words of the picked band, have no budget. If a link names a word, the
chips need a second round trip to the API, after the lookup of that word.

The budget holds only for a hit, which is a page that Vercel's CDN has and sends. On a miss, a function
in one region renders the page, which takes longer.

## Measure it

| Command | What it does |
| --- | --- |
| `pnpm load:check [url]` | Makes five first visits and five repeat visits on a simulated phone. It exits 1 if a median is over budget |
| `pnpm probe <path> [step …]` | Reads anything else on the page |

`load:check` restarts the browser between the two visits. So a repeat visit has the disk cache, but no
open connection and no memory cache. A reload in the same session would have all three, and the result
would be too fast. The check counts only the visits that the CDN answered, because the budget holds only
for those. It replaces the answers of `/api/translate`, so it never reaches Google.

A deploy empties the CDN, so run the check twice after one. The first run fills the CDN, and the second
run gives the result.

Keep these four points in mind when you read the numbers:

| Point | Detail |
| --- | --- |
| Chrome's `responseStart` can read too early | It can mark an interim response, before the real one. `finalResponseHeadersStart` marks the real one |
| The phone is simulated | The check runs in a headless Chromium browser on a computer. Nobody has measured an iPhone |
| A field in the DOM is not yet on screen | The search field enters the DOM before the first paint, so `load:check` takes the later of those two moments |
| All figures come from one place | The computer that measured them reaches Vercel's servers in Frankfurt. A reader who is further from Vercel's nearest servers waits longer |
