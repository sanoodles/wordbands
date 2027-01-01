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
| The firewall, and how long the data cache really keeps an answer | [`CLAUDE.md`](../CLAUDE.md#the-rate-limit-in-front-of-it) |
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
