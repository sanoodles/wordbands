# Where a translation comes from

The word card shows what a word means in the target language, which the reader picks. Two sources
translate the word:

| Source | How it reaches the card |
| --- | --- |
| Google Translate | The browser asks our server, and the server asks Google. Several caches on the way can answer first |
| Wiktionary | The browser asks our server, which reads a committed file |

If neither language is English, the server first translates the word into English, and then the English
word into the target. Google has a dictionary only for pairs with English.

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
  ask["Browser: the word card needs a translation.<br/>It asks only if the target differs from the source."]
  memo["Browser: glossCache, the answers that this tab already has"]
  edge["Vercel's edge: the firewall, and then the CDN"]
  gate["Server: the route refuses a request that the card could not have made"]
  ask --> memo
  memo -- "Not there" --> edge
  edge -- "The CDN has no answer" --> gate

  gate -- "Neither language is English" --> pivot["Server: translate through English.<br/>pivotTerm picks the English word.<br/>alignGroup keeps its translations with the same part of speech."]
  gate -- "One language is English" --> direct["Server: translate directly.<br/>parseSenseGroups reads the dictionary.<br/>parseGtx reads the plain translation."]
  pivot -- "Nothing found, and the target is not Latin" --> direct

  subgraph gtx ["Server: gtx(), for each answer that these two steps need"]
    s1["Next's data cache"] -- "Not there" --> s2["Google"]
  end
  pivot <--> gtx
  direct <--> gtx

  pivot -- "Otherwise" --> card
  direct --> card
  card["Browser: Google's line.<br/>If Google failed or has nothing, the line says so."]
  card --> wikt["Browser: Wiktionary's line, for the pairs that have one.<br/>The server reads it from data/wiktionary.‹source›-‹target›.json."]
```

| To see | Read |
| --- | --- |
| Which pairs go through English, and how Google's answer is read | [`translate.ts`](../apps/web/src/lib/translate.ts) |
| The order of the calls, and how long an answer may be kept | [`route.ts`](../apps/web/src/app/api/translate/%5Bword%5D/route.ts) |
| Which pairs have Wiktionary's line | `hasWiktionary` and `hasWiktionaryFallback` in [`languages.ts`](../apps/web/src/lib/languages.ts) |
| What the card shows | [`WordCard.tsx`](../apps/web/src/components/WordCard.tsx) |
| The firewall, and how long the data cache really keeps an answer | ["The rate limit in front of it"](#the-rate-limit-in-front-of-it) and ["The data cache"](#the-data-cache) |
| What each step must do | The `GATE` and `WIKT` rules in [`SPEC.md`](../SPEC.md) |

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

The card never shows Google's plain translation into Latin (`GATE-10`). A random sample of 80 English,
Spanish and German words, read by hand on 2026-12-31, shows why:

| Google's answer came from | Words | Quality |
| --- | --- | --- |
| The dictionary | 49 | The leading term was right for about 45 |
| The plain translation | 31 | At least 13 were wrong. "text" and "print" came back unchanged, and "sandwich" came back with a stray quotation mark |

## What the route agrees to relay

`/api/translate/[word]` is the one route that answers by calling someone else, on our quota. So it
refuses a request that the word card could not have made (`GATE-1` to `GATE-5`). Otherwise anyone could
use it as a general translation API. Google limits calls by IP address, and all our calls share ours,
so a flood of such requests would block real lookups.

A refusal answers 400, and not the 404 that the other routes use for an unknown language. Those routes
looked, and have no such word list. This one refuses to forward the request.

## The rate limit in front of it

The gate is the second line of defence. The first is a Vercel firewall rule, which lives only in the
dashboard.

| Setting | Value |
| --- | --- |
| Where | `https://vercel.com/sanoodles-dev/wordbands/settings/firewall` |
| Matches | Path starts with `/api/translate` |
| Keyed by | IP |
| Limit | 100 requests per 60s, then deny |

A blocked request answers **403, not 429**: Vercel's rate-limit action is a deny, and a
deny is a 403. It carries `x-vercel-mitigated: deny`, a plain-text `Forbidden` body and
`server: Vercel`. No route here returns 403, so that header is what identifies the block
as the edge rather than the app. The window clears itself.

Exercising it costs nothing upstream, because the gate refuses a 200-character word
before calling Google. Expect 100 × `400` and then `403`:

```sh
W=$(python3 -c 'print("a"*200)')
for i in $(seq 1 130); do
  curl -s -o /dev/null -w '%{http_code}\n' \
    "https://wordbands.vercel.app/api/translate/$W?source=en&target=es"
done | sort | uniq -c
```

This loop is the one burst that ["Calling a third party"](../CLAUDE.md#calling-a-third-party) allows. It has to cross 100 requests a
minute to test the limit, and none of its requests reaches Google.

## When Google refuses our server

`GATE-8` is the rule. Google refuses Vercel's egress in spells of twenty minutes or more, while
the same calls from a local machine succeed. What Google answers decides what can be done about
it, so the route says it.

| Where | Reads |
| --- | --- |
| The 502's body | The command below |
| Vercel's runtime logs, filtered on `[translate]` | The same reason, with the pair. Hobby keeps about an hour |

A word looked up in the last few hours can come back 200 from the data cache, refusal or not.
So the command asks for a new one each time. The gate takes any string without whitespace:

```sh
curl -s "https://wordbands.vercel.app/api/translate/probe$RANDOM?source=de&target=ja"
```

| Reading | Points to |
| --- | --- |
| `429` from `translate.googleapis.com/translate_a/single` | A rate limit on the `gtx` endpoint for our IP. Another endpoint might still answer. Untested |
| A path on `www.google.com/sorry` | Google's abuse check, reached by a redirect. Another Google endpoint is unlikely to help |
| A `TypeError` and a code | The call got no answer at all, such as a reset connection |

Neither names the word. It is what the reader typed, and the pair is enough, because a
refusal is per IP rather than per word.

## The data cache

Next's fetch cache keeps each answer of Google. `revalidate` in the route is only how long an entry
counts as fresh.

Measured on production in October 2026: nearly every entry was still there after 15 minutes,
under a third after 50 minutes, and none after 40 hours. So the cache spares a repeat lookup
within the hour, and rarely for longer.

**Nothing may rely on it.** Vercel promises no retention: its docs call the cache ephemeral,
and say another project's writes can evict our entries. No rule, check or design may depend on an
entry being there, and why it drops one is not worth chasing.

Next keeps only an answer with status 200 (`patch-fetch.js`), so a failed lookup is asked again.

| To read the cache | How |
| --- | --- |
| Vercel's own count | The Runtime Cache page: hit rate, reads, writes, size and evictions, for 12 hours. It is the one view that reads the cache without changing it: `https://vercel.com/sanoodles-dev/wordbands/observability/runtime-cache` |
| One lookup at a time | Vercel's request log gives each request's time on the server, as `functionEvents[0].durationMs` in the API `vercel logs --debug` names. A cache read takes 10–15 ms, a Google round trip 41 ms or more. Hobby keeps about an hour of it |
| While Google refuses us | A cached word still answers 200 and an uncached one 502, so no timing is needed |

| Measured and rejected | Why not |
| --- | --- |
| Keeping the most frequent words in the data cache with a scheduled pass | Nothing lasts a day there, so a schedule keeps nothing |
| Committing Google's answers for the most frequent words | Filling the A1 and A2 words of the ten directions with English takes about 85 hours of calls, and no place runs that unattended. Google refuses GitHub's runners, a Vercel function cannot write into its own deployment, and a fill must not keep a developer's machine busy |

## English is Google's hub

Google has a scored dictionary only for pairs with English. What it returns for the others:

| Pair | What Google returns |
| --- | --- |
| es→de, de→es | A list without scores that often lacks the main sense: "agua" gives Gänsewein, Urin and Neigung, and no "Wasser" |
| Any other pair without English | No dictionary |

The plain translation of a single word is weak there. It gets the number wrong (es→de "mujer" →
"Frauen"), the case wrong ("feliz" → "Glücklich") or the sense wrong ("noche" → "Abend"). So the route
goes through English first (`GATE-9`). It makes its calls one after the other, and a word needs at most
three.

## Wiktionary's translations

`WIKT-1` to `WIKT-7` are the rules.

Google's plain es→de answer goes through English as well, on both endpoints that a server can call
(`gtx`, and `dict-chrome-ex`). So every translation between two of the other five languages can take the
wrong sense of an English word:

| Spanish | Through | German from Google | Right German |
| --- | --- | --- | --- |
| `letra` | letter | Brief, a mailed letter | Buchstabe |
| `siesta` | nap, also the pile of cloth | Flor and Strich, beside Nickerchen | Siesta |
| `criar` | raise | erhöhen, which raises a price | aufziehen |

Each language's own Wiktionary lists translations into the others, by sense, with no English between.

Measured on 2026-10-09:

| Question | Answer |
| --- | --- |
| Can Wiktionary replace Google? | No. On 32 random Spanish words from A1 to B2, into German, it was better on 4, worse on 6 and equal on 22. The lists were judged without an order or a cap. Wiktionary is better if the English word means two things. It is worse on short lists and on another entry's table: `moretón` → Prellung alone, `global` → pauschal, `alta` → Entlassung, the noun for a hospital discharge |
| Can it filter Google's list instead? | No. Dropping a term whose German entry lists other Spanish words removed 13 wrong terms and 14 right ones. It kept every error whose German word has no Spanish table, so `alta` showed only "high" |
| Can an edition's entries for the other language's words serve? | No. The German edition defines 2,765 Spanish words in German: 32% of A1, 9% of B1 |
| So | Show both, each named. The target is the reader's own language, so the reader can judge its words, and a second list beside the first makes a stray sense visible |

`build-wiktionary.ts` prints how much of each band a direction covers. The French edition is the richest,
and the Italian and Portuguese ones the thinnest.

Wiktionary has a route of its own, because a part of `/api/translate` would go down with Google's 502.

| Known cost | Detail |
| --- | --- |
| The inverted half brings odd terms | `controlar` → annehmen, `amigo` → angenehm, `libro` → Blättermagen. The list beside it is what lets a reader see past them |
| A form the merge keeps as an entry has no table | German `gemacht` and Spanish `dime`. Following Wiktionary's form-of links would fill the line, but it would then show `machen`'s translations under `gemacht` without saying so |
| A case-homograph gets one line | `essen` and `Essen` share the lowercase key, so the line holds `comer` and `comida` together, beside Google's line per casing |

To add a language:

| Step | Do |
| --- | --- |
| 1 | Put its extract in `data/inputs/` |
| 2 | Add it to `LANGS` in `build-wiktionary.ts` and to `WIKTIONARY_LANGS` in `languages.ts` |
| 3 | Add its directions to `WIKTIONARY` in `bands.ts`, English's included. `bands.test.ts` fails if this and `WIKTIONARY_LANGS` disagree |
| 4 | Run `build:wiktionary` |

### English, when Google has nothing

`WIKT-6` is the rule. Google's dictionary for a pair with English is direct and scored, so its line comes
first. Sometimes it is empty, mostly while
[Google refuses our server](#when-google-refuses-our-server).

On 120 random A1 and B1 words, Wiktionary's leading term was wrong once, and weaker than the best choice
about seven times.

### Wiktionary into Latin

`GATE-10`, `WIKT-6` and `WIKT-7` are the rules. ["Into Latin"](#into-latin) holds what Google's two
answers were measured at.

| Detail | Why |
| --- | --- |
| The source edition alone | Wiktextract has no extractor for the Latin Wiktionary, so there is nothing to read backwards |
| Verbs come in two forms, a known cost | English tables write `rogo`, and French and German ones mostly `rogare` |
