# Where a translation comes from

The word card shows what a word means in the target language, which the reader picks. Two sources
translate the word:

| Source | How it reaches the card |
| --- | --- |
| Google Translate | The browser asks our server, and the server asks Google. Several caches on the way can answer first |
| Wiktionary | The browser asks our server, which reads a committed file |

On the server, the function `gtx()` gets each answer from Google. It looks in a cache first. If neither
language is English, the server calls `gtx()` once to get to English and once to leave it.

The diagram shows a source language other than Latin. ["From Latin"](#from-latin) covers Latin.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 300
    nodeSpacing: 40
    rankSpacing: 44
    subGraphTitleMargin:
      top: 0
      bottom: 14
---
flowchart TD
  ask["In the browser, the word card asks for the translation of ‹word› from ‹source› into ‹target›.<br/>It asks only when the target language differs from the source language."]
  memo["The card first looks in glossCache, a memory inside the browser tab.<br/>That memory holds the answers this tab has already received, for words that have one casing.<br/>If the answer is there, the card shows it at once, and the server is not asked."]
  req["Otherwise the browser sends GET /api/translate/‹word› with source, target and dict=1 to the server.<br/>It sends one request for each casing of a word, such as Essen and essen.<br/>At Vercel's edge, the firewall refuses an address after 100 requests in a minute, with a 403."]
  cdn["At Vercel's edge, the CDN looks for an answer to the same URL from the same deployment.<br/>If it has one, it sends that answer, and the server is not asked.<br/>A deploy empties it, and it may drop an answer sooner."]
  hop["On the server, the route's gate refuses a request that the card could not have made, with a 400.<br/>Otherwise the route looks the word up."]
  ask --> memo
  memo -- "The answer is not in the browser tab's memory." --> req
  req -- "The firewall lets the request through." --> cdn
  cdn -- "The CDN does not have the answer." --> hop

  subgraph gtx ["Server: gtx(), in order"]
    s1["Step 1: The server looks in Next's data cache, which Vercel keeps for the server.<br/>The cache may keep an answer for 180 days, which is revalidate.<br/>In practice Vercel drops most entries within an hour."]
    s2["Step 2: The server asks Google at translate.googleapis.com.<br/>It asks for the translation, dt=t, and for the dictionary block, dt=bd."]
    s1 -- "The data cache does not have the answer." --> s2
  end

  hop -- "Neither language is English." --> pivot["The server translates through English.<br/>gtx(word, source, en) looks the word up in English.<br/>pivotTerm takes the best English sense, if it scores at least MIN_PIVOT_SCORE.<br/>gtx(term, en, target) looks that English word up.<br/>alignGroup keeps the group with the source word's part of speech.<br/>Both calls take steps 1 and 2 below."]
  hop -- "One language is English." --> s1
  pivot -- "The route through English found nothing, and the target is not Latin." --> s1
  pivot -- "The route through English found nothing, and the target is Latin." --> resp
  pivot -- "The route through English found a group." --> resp
  gtx -- "The server uses the first answer it finds." --> groups
  groups["The server reads the dictionary groups of gtx(word, source, target) with parseSenseGroups, and its plain translation.<br/>When the target is Latin, it leaves the plain translation out.<br/>It drops a sense if its score is too low next to the group's best. MIN_RELATIVE_SCORE sets the limit."]
  groups --> resp["The server answers the browser with the translation, the senses, the groups and their levels.<br/>The answer lets the CDN keep it for 180 days. A 502 does not."]

  subgraph card ["Browser: what the card shows"]
    line1["Line 1: The card shows Google's line.<br/>It shows one line for each casing or each part of speech.<br/>If Google's dictionary has nothing, it shows the plain translation."]
    line2["Line 2: The card shows Wiktionary's line.<br/>The browser asks the server's /api/wiktionary route, which reads data/wiktionary.‹source›-‹target›.json.<br/>Between two of es, de, fr, it and pt, the card shows this line if it adds a term. It is below Google's line.<br/>If Google's line is empty, it is above.<br/>Between English and one of them, and into Latin, the browser asks only if Google's line is empty."]
    line3["The link: The card always links to the word's page in Google Translate, in a new tab.<br/>If neither line translates the word, the link is a large button."]
    line1 --> line2
    line2 --> line3
  end

  resp --> line1
  s2 -- "Google refused, or the call failed. The server answers the browser with a 502." --> line1
```

## The settings and functions in the diagram

| Name | File | Where it is used | What it is | What it decides |
| --- | --- | --- | --- | --- |
| `glossCache` | [`WordCard.tsx`](../apps/web/src/components/WordCard.tsx) | In the browser | It holds the answers this tab has received, for words with one casing. | It decides whether the browser asks the server again. |
| `dict` | The query string | The browser sends it, and the server reads it. | The card always sends `dict=1`. | It makes the server ask Google for the dictionary block, `dt=bd`, and keep the word's casing. |
| `revalidate` | [`route.ts`](../apps/web/src/app/api/translate/%5Bword%5D/route.ts) | On the server | It is 180 days. | It decides how long the data cache and the CDN may reuse an answer. In practice Vercel drops most entries of the data cache within an hour, and a deploy empties the CDN. |
| `keptAtCdn` | [`cdn.ts`](../apps/web/src/lib/cdn.ts) | On the server, read at the edge | It writes `Vercel-CDN-Cache-Control`. | It lets the CDN answer the same URL again without asking the server. |
| `needsPivot` | [`translate.ts`](../apps/web/src/lib/translate.ts) | On the server | It is true when neither language is `en`. | It decides whether the server translates through English first. The server then asks for the plain translation only if that finds nothing. |
| `MIN_RELATIVE_SCORE` | [`translate.ts`](../apps/web/src/lib/translate.ts) | On the server | It is 0.01 of the best score in the group. | It decides which senses a group keeps. |
| `MIN_PIVOT_SCORE` | [`translate.ts`](../apps/web/src/lib/translate.ts) | On the server | It is 0.05. | It decides how sure the English word must be before the server translates through it. |
| `WIKTIONARY_LANGS` | [`languages.ts`](../apps/web/src/lib/languages.ts) | In the browser | It lists es, de, fr, it and pt. | `hasWiktionary` makes the browser ask for Wiktionary's line between two of them, beside Google's. `hasWiktionaryFallback` makes it ask between English and one of them, and into Latin, but only if Google's line is empty. |
| The firewall rule | Vercel's dashboard | At Vercel's edge, before the server | It allows 100 requests a minute from one address. | It decides which requests never reach the server. |

## From Latin

The card never asks for a translation of a Latin word. It shows the English Wiktionary's
definitions, which arrive with the word from `/api/word`. A sample of 24 common Latin words, sent
to Google on 2026-12-31, shows why:

| Word | Meaning | Google's leading term |
| --- | --- | --- |
| `saepe` | often | fence |
| `puer` | boy | servant |
| `quaero` | to seek | miss |
| `mos` | custom | customer, in the plain translation |

For any target other than English, Google goes through these English words. So the same errors would
appear there.

## Into Latin

The card never shows Google's plain translation into Latin. It shows Google's dictionary. If that has
nothing, it shows Wiktionary's line. If that has nothing too, it shows "no translation" and the large
button. A random sample of 80 English, Spanish and German words, read by hand
on 2026-12-31, shows why:

| Google's answer came from | Words | Quality |
| --- | --- | --- |
| The dictionary | 49 | The leading term was right for about 45 |
| The plain translation | 31 | At least 13 were wrong. "text" and "print" came back unchanged, and "sandwich" came back with a stray quotation mark |

`dictionaryOnly` in [`translate.ts`](../apps/web/src/lib/translate.ts) tells the server when to leave the plain translation out.

## The rules

[`SPEC.md`](../SPEC.md) states what each step must do. Its `GATE` rules cover what the server
passes on to Google. Its `WIKT` rules cover Wiktionary's line.
