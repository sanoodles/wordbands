# How the page loads on a phone

The page has a budget of 0.3 seconds on a phone. `SPEC.md` holds the rules, under `LOAD`. This document
explains what the budget covers, in which order the page loads, and how to measure it.

## What the budget covers

| Moment | First visit | Repeat visit |
| --- | --- | --- |
| The first paint | Within 0.3 s | Within 0.3 s |
| The search field shows | No budget | Within 0.3 s |

The search field is in the HTML, so it shows at the first paint on either visit. It offers suggestions
only after the browser has run the page's JavaScript. That is about 600 ms into a repeat visit on a
simulated phone. Text typed before then stays in the field. Enter works too, because the field is in a
plain form.

The word chips, which are the words of the picked band, have no budget. If a link names a word, the
chips need a second round trip to the API, after the lookup of that word.

These terms apply:

| Term | Meaning |
| --- | --- |
| Phone | A simulated phone: a 390×844 screen, and a processor at half the speed of the computer that runs the check |
| Its network | Good 4G: 40 ms added to each request, 20 Mbps down and 5 Mbps up |
| Repeat visit | A visit that opens a new connection, with the files already in the browser's disk cache |
| Hit and miss | On a hit, Vercel's CDN has the page and sends it. On a miss, a function in the region `iad1` renders it, which takes longer. The budget holds only for a hit |

## The order in which the page loads

| Step | Where it happens | What to know |
| --- | --- | --- |
| Pick the path | Vercel's router | It reads the theme cookies and the country, and rewrites `/` to `/home/<theme>/<country>`. No function runs |
| Answer with the HTML | Vercel's CDN, or a function in `iad1` on a miss | A hit needs the same path and the same query |
| First paint | The browser | The stylesheets and the search field are in the HTML, so no file blocks the paint |
| Download the scripts | The browser, from the CDN | All of them are named in the HTML, so they download at the same time |
| Mount the Workspace | The browser | The first client render replaces what the server sent, without moving the field |
| Look up the word that a link names | The browser, then `/api/word` and `/api/bands` | The CDN keeps both answers. Without a word, the browser asks only `/api/bands` |
| Show the word chips | The browser, then `/api/band` | With a word, this call waits until the word's band is known. Without one, it asks for the first band |

## What takes time before the first paint

These round numbers come from a trace of the deployed page on the simulated phone, in headless Brave
without a GPU. The first row and the last are moments, and the others are durations:

| | First visit | Repeat visit |
| --- | --- | --- |
| The HTML has arrived | At about 200 ms | At about 200 ms |
| Parse the HTML | About 30 ms | About 30 ms |
| Work out the styles | About 30 ms | About 30 ms |
| Lay the page out | About 50 ms | About 60 ms |
| The first paint | At about 300 ms | At 300–400 ms |

The scripts run after the first paint, so they do not delay it. Two things decide when it happens: the
connection, which nothing in this repo controls, and the browser's work on the first frame. On the Linux
machine that measured this, the long list of fonts took about 20 ms of the layout. An iPhone looks fonts
up in another way, so that figure does not apply there.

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
