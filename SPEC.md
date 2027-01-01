# wordbands — spec

What this app must do.

CLAUDE.md is the other half: how to work here, where things live, and why a rule is the
rule it is. A statement lives in exactly one of the two files.

| Says | Belongs in |
| --- | --- |
| "must", "never", "always" — a fact about the running app | Here |
| "how", "why", "watch out" — a command, a rationale, a trap | CLAUDE.md |

## How this binds

Each rule carries an ID, and the test proving it names that ID. `pnpm spec:check` checks
both directions and fails on either. It also fails on a long sentence in a rule.

| Piece | Rule |
| --- | --- |
| ID | `AREA-n`. Stable for the life of the rule. Never renumbered, never reused after a rule is deleted |
| The link | An `@spec` comment: `// @spec GATE-1`, or several — `// @spec GATE-1, GATE-2` |
| A proof | A `*.test.ts` / `*.test.tsx` under `apps/web/src`, or a checker under `scripts/`. Only a proof satisfies a rule |
| A mark | The same comment on the code a rule governs, so opening the file tells you which rule binds it. It never counts as proof — code cannot witness itself |
| Unproven rule | An error. A rule nothing asserts is a wish |
| Unknown ID | An error, in a proof or a mark alike. One naming a rule this file does not define is a leftover |
| Long sentence | An error. No sentence in a rule runs past 25 words. A rule stated in several columns, like the decode table, is not measured |
| Where it runs | `pnpm spec:check`, `pr.yml`, and `.githooks/pre-push`. It parses text and needs no network |

`pnpm spec:list` prints every rule by area with its proofs and marks; `pnpm spec:files`
prints the reverse, a file at a time. Neither is stored — both are derived on the read, so
neither can go stale.

One test may prove several rules, and one rule may be proven in several places. A rule that
is a property of the edge, or of every route at once, has no single place to mark and
carries none. What the check will not do is judge whether the test is any good — it
verifies the claim exists, not that it bites.

## Areas

| Prefix | Covers | Proof runs |
| --- | --- | --- |
| `GATE` | What `/api/translate` agrees to forward to Google | PR |
| `ROUTE` | Route params: decoding, status codes, no 5xx | PR, and post-deploy for `ROUTE-1`–`ROUTE-6` |
| `BAND` | Band definitions, word lookup, levels, typeahead | PR |
| `FILTER` | What the committed artifacts must and must not contain | PR |
| `FORM` | Looking a word up by an inflected form, and the line that says it redirected | PR |
| `HEAD` | Response headers and the CSP | PR |
| `URL` | Deeplink state, history entries and the page title | PR |
| `CREDIT` | Which sources and works the page credits | PR |
| `ETYM` | The link to the looked-up word's etymology | PR |
| `WIKT` | Wiktionary's translations, beside Google's on the word card | PR |
| `FIG` | The defining figure: full screen, zoom and pan | PR |
| `CALL` | What the browser asks our server for | PR |
| `LANG` | The two language pickers, and the word a switch of source language leaves in the search box | PR |
| `SELECT` | The menus of the language pickers and of the band dropdown | PR |
| `LOAD` | How soon a phone shows the page | By hand, with `pnpm load:check`, and in PR for `LOAD-3` and `LOAD-4` |

Not covered yet, and deliberately: visual design, copy, component layout, the
accessibility contract (its proof is the transcript, which detects change rather than
badness), and the country/browser seeding rules.

## GATE — what /api/translate agrees to relay

Whatever reaches this route is forwarded to Google on our quota, so it must be a request
the word card could have made.

| ID | Rule |
| --- | --- |
| GATE-1 | A word param is 1 to 64 characters and holds no whitespace |
| GATE-2 | Hyphens and apostrophes are part of a word, not separators |
| GATE-3 | The source is one of the indexed languages, except Latin. The card never asks for a translation from Latin |
| GATE-4 | The target is two or three lowercase letters, and may be any language, not only the indexed ones |
| GATE-5 | A refused request answers 400, and Google is not called |
| GATE-6 | An upstream failure answers 502 |
| GATE-7 | Without `dict=1` the word is lowercased; with it the casing is kept |
| GATE-8 | An upstream failure is logged. Its 502 says what went wrong. If Google answered, the 502 gives Google's status, the content type, and the host and path that answered. If an error stopped the call, the 502 gives the error's name and code. Neither the log nor the 502 names the word |
| GATE-9 | When neither language is English, a lookup first asks Google through English. It asks Google for the plain translation only if that fails. That fails when English yields nothing to go through, or no sense of the word's part of speech |
| GATE-10 | Into Latin, a lookup answers only from Google's dictionary, never with the plain translation. Where the dictionary has nothing, the answer is empty |

## ROUTE — params, decoding and status

`ROUTE-1` to `ROUTE-6` are the deployed decode table. Vercel's edge decodes the path
before Next does, so a deployed param arrives decoded one more time than under `next
start`. The number of decodes is a property of where the code runs, not of the code, and
these rows state the deployed column. `scripts/check-deployed-decodes.mjs` reads them out
of this table rather than restating them, so reformatting it fails the check loudly rather
than quietly asserting nothing.

| ID | Request | `next start` | Vercel |
| --- | --- | --- | --- |
| ROUTE-1 | `/api/word/%` | 500 | 400 |
| ROUTE-2 | `/api/word/%25` | 404 | 404 |
| ROUTE-3 | `/api/word/%2525` | 404 | 404 |
| ROUTE-4 | `/api/word/%77ater` | 200 `water` | 200 `water` |
| ROUTE-5 | `/api/word/%2577ater` | 404 | 200 `water` |
| ROUTE-6 | `/api/word/%252577ater` | 404 | 404 |

| ID | Rule |
| --- | --- |
| ROUTE-7 | A handler takes its param as Next hands it over. No second decode |
| ROUTE-8 | A word lookup lowercases its param |
| ROUTE-9 | An unknown word, source language, view or band answers 404 |
| ROUTE-10 | No caller-controlled value produces a 5xx on any route |
| ROUTE-11 | `/api/suggest` clamps a limit above its cap and falls back to the default for one that is not a count |

## BAND — bands, levels and lookup

Bands are frequency-rank thresholds calibrated against CEFR-J. They are English-derived
and reused for every language.

The `defining` view is the exception: a defining level is a property of the word, measured
from how often a dictionary reaches for it when defining others, so its bands are sets
rather than rank windows. It needs a dictionary graph per language, built from that
language's own Wiktionary. How many levels a graph peels into is a property of that
dictionary, so each language has its own count.

| ID | Rule |
| --- | --- |
| BAND-1 | The CEFR bands top out at rank 1,000 / 3,000 / 6,000 / 12,000 / 25,000 / 50,000 for A1 / A2 / B1 / B2 / C1 / C2 |
| BAND-2 | Every language uses the same band definitions in the `freq` and `cefr` views |
| BAND-3 | Every rank in a language's list falls inside a band |
| BAND-4 | A band holding no words is not offered |
| BAND-5 | A word lookup keys on lowercase and answers in the corpus's display casing |
| BAND-6 | A case-homograph answers with both casings, most frequent first |
| BAND-7 | A translated term's level keys case-insensitively |
| BAND-8 | A phrase, or a word the language has no headword for, has no level |
| BAND-9 | Only the indexed languages carry levels |
| BAND-10 | Typeahead matches a lowercase prefix, answers in frequency order, honours its limit, and leads with an exact match |
| BAND-11 | Every language but Latin offers the `defining` view. Latin shows the `cefr` view in its place, and the pick returns with a language that offers it |
| BAND-12 | In the `defining` view every word falls in a band, the ones with no level in `none` |
| BAND-13 | The defining figure's data carries one level per ranked word |
| BAND-14 | In typeahead a letter typed without a diacritic also matches that letter with any diacritic, and a letter typed with one matches only itself. The exact match it leads with is exact in its diacritics too |
| BAND-15 | The `defining` view offers every level its language's dictionary peels into, D1 to Dn, and the figure draws one row per level. n is the language's own |
| BAND-16 | No list runs past rank 50,000, where C2 ends |
| BAND-17 | A word has a level when the definition of another listed word uses it. Its own entry need not define anything |
| BAND-18 | In German typeahead, `ae`, `oe`, `ue` and `ss` also match `ä`, `ö`, `ü` and `ß`. So does the first letter of a pair that ends the query. A typed `ß` matches only itself |
| BAND-19 | Typeahead and a word lookup read a typed `’` as `'`, the apostrophe the lists write |
| BAND-20 | In Italian typeahead, a vowel and an apostrophe also match that vowel with an accent: `perche'` matches `perché` |
| BAND-21 | In French typeahead, `oe` and `ae` also match `œ` and `æ`. So does the first letter of a pair that ends the query |
| BAND-22 | Latin's list ends at rank 12,000, where B2 ends |
| BAND-23 | In Latin, typeahead and a word lookup ignore length marks. They read `æ`, `œ` and `j` as `ae`, `oe` and `i`. A typed `u` also matches `v`, and a typed `v` matches only itself |

## FILTER — what the artifacts hold

The committed `data/wordbands.<code>.json` files are the build's output and the app's
only corpus. These rules are about their contents, so they hold whether or not anyone
re-runs the build.

| ID | Rule |
| --- | --- |
| FILTER-1 | No clitic surface form survives in Portuguese or French |
| FILTER-2 | Hyphenated vocabulary survives, because clitic segments are matched whole |
| FILTER-3 | A surface word that heads its own lemma entry keeps it rather than merging into another. `FILTER-22` and `FILTER-23` name what differs |
| FILTER-4 | However deep a list runs, its deepest word still falls in a band. A list offers the tail band if it runs past rank 50,000, and only then |
| FILTER-5 | A personal name that is also an ordinary word of the language survives |
| FILTER-6 | Display casing is measured mid-sentence, not ruled: German nouns and proper nouns are capitalized, weekdays and months are not |
| FILTER-7 | A word measured lowercase mid-sentence is stored lowercase, in every language |
| FILTER-8 | A lemma headword that is not a word of the language holds no entry; its frequency sits under the form that is written |
| FILTER-9 | Below the dictionary gate, a list holds no word its language's own spell checker rejects both lowercase and capitalized |
| FILTER-10 | Past the dictionary gate, German keeps a word its own compounding or derivation accounts for, and still drops what the corpus tail is made of |
| FILTER-11 | A word ranks by the mean of its frequency in the subtitles and its frequency in wordfreq. A proper noun, an abbreviation and a hyphenated word rank by their subtitle frequency alone |
| FILTER-12 | Past rank 25,000, the list can keep a word that the lemma list lacks. It keeps the word when the language's own Wiktionary holds it and the spell checker accepts it |
| FILTER-13 | The lemma list lacks some inflected forms. Such a form merges into the lemma that Wiktionary files it under, where Wiktionary names exactly one. A form that Wiktionary also files as a lemma keeps its own entry |
| FILTER-14 | Wiktionary filing a surname as an ordinary word does not save it from the name filter. A country or a continent is never dropped as a name. Nor is a place that Wiktionary never files as a person |
| FILTER-15 | A spelling the spell checker refuses holds no entry when the checker accepts it with a pair swapped. The pairs are German `ss` and `ß`, and French `oe` and `œ`. Its frequency sits under the accepted spelling. In German, that spelling must be written at least as often, or not at all |
| FILTER-16 | In Latin, a form counts for the word it belongs to. Where the corpus files it under the wrong word, the build corrects it. `solet` counts for `soleo`, not `solo` |
| FILTER-17 | Latin's list holds only words that the English Wiktionary defines. It writes them without length marks, ligatures or `j` |
| FILTER-18 | Latin's list holds places but no personal names. A word that shares its spelling with a name counts only its lowercase uses, if it is mostly capitalized |
| FILTER-19 | In Latin, a place gets no use that the corpus writes mostly in lowercase, or in two letters. `niger` is black before it is the river |
| FILTER-20 | In Spanish, French, Portuguese and Italian, the lemma list can file a form under several words. The form then counts for the word whose own spelling is written most. Italian `detto` counts for `dire`, not `dettare` |
| FILTER-21 | In those four languages, a preposition, a conjunction, an adverb or a numeral keeps its own entry. Wiktionary decides which words those are |
| FILTER-22 | The build names the words that the other rules file wrongly. Each goes to the word nearly every use means. French `soit` counts for `être`, and German `wegen` is not a form of `Weg` |
| FILTER-23 | In German, the lemma list heads some words that Wiktionary files only as forms. Such a word merges into its base word, so `gesagt` counts for `sagen`. It keeps its entry if Wiktionary names two base words of similar frequency, or if it is also a name |

## FORM — looking a word up by an inflected form

The build merges every inflection onto its lemma, so a form is not an entry of its own.
`data/forms.<code>.json` is the way back.

| ID | Rule |
| --- | --- |
| FORM-1 | An inflected form the corpus writes resolves to the indexed word it belongs to |
| FORM-2 | Every redirect names a word that is in the list, including where the lemma itself was dropped |
| FORM-3 | A word found as typed is never reported as a redirect |
| FORM-4 | `/api/word` resolves a form only after an exact lookup misses, and names the form it was asked for |
| FORM-5 | A redirected answer says which word it is showing and which form was asked for |
| FORM-6 | That sentence is announced when it appears, politely, from a region that was already there |
| FORM-7 | When a word is not an entry as typed, the stand-ins of `BAND-18`, `BAND-20`, `BAND-21` and `BAND-23` may stand for their letters. When that and a form both reach a word, the more frequent word answers |
| FORM-8 | An answer that is the typed word with its stand-ins replaced says so, and names the typed word and each replaced letter |

## HEAD — response headers

| ID | Rule |
| --- | --- |
| HEAD-1 | Every path carries the CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy` |
| HEAD-2 | The CSP names no host. Everything the page loads is same-origin |
| HEAD-3 | `default-src`, `object-src`, `frame-ancestors`, `base-uri` and `form-action` are all closed |
| HEAD-4 | Production carries neither `unsafe-eval` nor a websocket source |
| HEAD-5 | The framework is not named in a response header |
| HEAD-6 | Vercel's CDN may keep an API route's answer from committed data until the next deploy. That holds for a 404 as well. The CDN may also keep a translation Google gave. It may not keep a failed translation |
| HEAD-7 | A browser may keep the manifest and the icon for a day |
| HEAD-8 | The page may be kept at Vercel's CDN until the next deploy. The browser may not keep it |
| HEAD-9 | Two visitors share a kept page only where their theme, their country and their query agree |

## URL — deeplink state and history

| ID | Rule |
| --- | --- |
| URL-1 | The scenario is five params: `source`, `word`, `target`, `view`, `band` |
| URL-2 | `lang` and `tl` are read, never written |
| URL-3 | An unknown source language or view is dropped rather than honoured |
| URL-4 | `band` is written only when set. `source` and `view` are always written |
| URL-5 | On mount the URL wins over a stored pick, which wins over the seeded pair |
| URL-6 | The tab title is `wordbands: <word>`, capped at 40 characters, and `wordbands` with no word |
| URL-7 | A deeplink's word reaches the Open Graph and Twitter titles server-side, not only the tab |
| URL-8 | Every step that changes the URL adds a history entry, whether it changes the word, a language, the view or the band. A step that leaves the URL as it was adds none |
| URL-9 | Back and Forward restore all five params of the entry they land on, and add no entry of their own |
| URL-10 | Opening the page adds no entry. The first URL it writes replaces the one it was opened on |
| URL-11 | The word shown, and the URL written for it, is the last one asked for, whatever order the lookups answer in |
| URL-12 | A URL the page writes pairs its word with the language that word was found in |
| URL-13 | With no word in the URL, the page opens with the search field empty and focused. It looks no word up |

## CREDIT — what the page attributes

The credits sit in the Sources line beneath the browser, and follow the source language.
Wiktionary's translations follow the pair. In `CREDIT-1` to `CREDIT-6`, "every language" leaves out
Latin, which has sources of its own.

| ID | Rule |
| --- | --- |
| CREDIT-1 | Every language credits the Wiktionary its defining levels are computed from, under its license, and Wiktextract |
| CREDIT-2 | Every language cites the works its defining levels' method follows: Blondin Massé et al. (2008), Vincent-Lamarre et al. (2016), Seidman (1983), West & Endicott (1935) and the Longman Dictionary of Contemporary English (1978) |
| CREDIT-3 | Every language credits the Leipzig Corpora, since every language's casing is measured from them |
| CREDIT-4 | Every language credits the lemmatization list under its license, since every language's ranking is lemma-merged |
| CREDIT-5 | Where the word card can show Wiktionary's translations, the credits name both editions they come from. For a pair with English they say that the editions stand in where Google has nothing. Into Latin they say the same of the source edition alone, and credit LatinISE under its license. Elsewhere they name neither for translations |
| CREDIT-6 | Every language credits wordfreq, because every language's ranking uses it. The credit names wordfreq's license. It names the authors of SUBTLEX and says that SUBTLEX is freely available. It links Google Books Ngram |
| CREDIT-7 | Latin credits LatinISE for its frequencies. It credits the English Wiktionary and Wiktextract for its words and definitions. It names the license of both sources, and says that long definitions are shortened. It credits no source that it does not use |

## ETYM — the etymology link

The page links the looked-up word to where it comes from. Each language links to a
dictionary written in that language. Latin links to one written in English.

| ID | Rule |
| --- | --- |
| ETYM-1 | In every source language, the page links the looked-up word to its etymology in a dictionary |
| ETYM-2 | English links to Etymonline. German links to the DWDS entry, at its etymology. French links to the CNRTL's etymology. Spanish links to the RAE's dictionary. Italian links to the Nuovo De Mauro. Portuguese links to Priberam. Latin links to the Latin section of the English Wiktionary's page |
| ETYM-3 | The word is spelt the way its dictionary looks it up: lowercase for the RAE's, and lowercase without diacritics for the Nuovo De Mauro |
| ETYM-4 | The link is for the word the word card shows, in the dictionary of the language that word was found in. While a failed lookup's error shows, there is no link |

## WIKT — Wiktionary's translations

Google reaches a pair without English through English, so a word takes on the senses of
whichever English word it passes through. Each language's own Wiktionary translates into the
others directly. The card shows both sources, each named, and leaves the reader to weigh them.
Google's dictionary for a pair with English is direct, so there Wiktionary's line stands in
only when Google's has nothing.

| ID | Rule |
| --- | --- |
| WIKT-1 | Between Spanish, German, French, Italian and Portuguese, every direction shows Wiktionary's translations on a line of their own. That line sits beneath Google's line. If Google's line has nothing, Wiktionary's line sits above it. A pair of English and one of those five shows the line only as WIKT-6 says, and so does any pair into Latin. Any other pair never shows it |
| WIKT-2 | Each line ends with the name of its source. The name links to that source's page for the word. For Google's line, that page is in Google Translate. For Wiktionary's line, it is the word's entry in the source language's own Wiktionary |
| WIKT-3 | Wiktionary's line is left out when every term on it is already on Google's |
| WIKT-4 | Wiktionary's line holds at most four terms, each one word or two. Terms both editions give come first, then the more frequent in the target language. Into Latin, the terms keep the order of the edition's table. Italian's tables are alphabetical, so there the more frequent Latin term comes first |
| WIKT-5 | Wiktionary's translations are served from committed data, with no call out, so they show when Google fails |
| WIKT-6 | For a pair of English and Spanish, German, French, Italian or Portuguese, the card shows Wiktionary's line only if Google's line has nothing. This holds in either direction, and for any other language into Latin. The card asks for Wiktionary's line only then |
| WIKT-7 | Wiktionary's line into Latin holds only terms that occur at least 10 times in the LatinISE corpus. It writes them without length marks |
| WIKT-8 | For a Latin word, the card shows the English Wiktionary's definitions, in English, whatever the target. It asks for no translation. It ends with a link to the word's entry. For a target other than English, it also links to Google's page. A swap into English lands on the first definition's leading word. A swap into another language empties the field |
| WIKT-9 | Every word in Latin's list has a definition. The card shows at most three lines for a word, one per dictionary entry |

## FIG — the defining figure

The defining view draws every levelled word as one point. In the page the figure is one
static picture. Full screen, it zooms and pans, so one word in the crowd can be found.

| ID | Rule |
| --- | --- |
| FIG-1 | The figure opens full screen on every device, including in a browser with no element fullscreen |
| FIG-2 | Full screen, the figure zooms by wheel, pinch, keys and buttons, and pans by drag, keys and buttons |
| FIG-3 | The zoom runs from the whole figure to 1,024 times, and the view never pans past the figure's edges |
| FIG-4 | A pick lands on the word drawn under it at every zoom. A drag or a pinch picks nothing |
| FIG-5 | Zoomed, every level and band in view keeps its name in view, and the ranks along the bottom stay labelled |
| FIG-6 | In the page the figure neither zooms nor pans, so the wheel and a finger scroll the page across it |
| FIG-7 | Leaving the browser's own full screen leaves the figure's too |
| FIG-8 | Fully zoomed on a phone, no two points stand closer than 10mm |
| FIG-9 | The label naming a point stays between the figure's left and right edges, whatever its word, on a screen as narrow as 320px |
| FIG-10 | A pinch changes the zoom by the factor by which the gap between the fingers changes. If the gap doubles, the zoom doubles. This holds on a trackpad and on a touch screen |
| FIG-11 | The figure's vertical lines divide its ranks into the bands of the CEFR view, and the row beneath names each band. Rare is among them wherever a list reaches past C2 |
| FIG-12 | Each line between two bands falls between the last word of the one and the first word of the next, at every zoom |
| FIG-13 | In full screen, a point's word can show beside the point. That happens only if the view holds 300 points or fewer. A word shows only if it covers no other point, no other word and no button. The looked-up word is placed first, then the commonest words |
| FIG-14 | No frame of a zoom or a pan places words. While the view zooms the words are hidden, while it pans they move with their points, and once it stops they are placed again |
| FIG-15 | A pick on a point's word picks that point |

## CALL — what the browser asks our server for

Each request to an API route runs a function on the server, and `/api/translate` calls
Google as well.

| ID | Rule |
| --- | --- |
| CALL-1 | A switch of view or language asks only for bands the new view lists |
| CALL-2 | The card asks to translate only a word found in the language being studied. A swap or a switch of language asks for no translation of the word it leaves |
| CALL-3 | Moving through the word cloud with the keys looks a word up only once the focus has rested on it for 700 ms |

## LANG — the language pickers

The source picker offers the indexed languages. The target picker offers a list of
common languages, plus the browser's language and the current pick. Each option shows the
language's code, and its name in that language.

| ID | Rule |
| --- | --- |
| LANG-1 | Each language picker lists its languages in alphabetical order of their codes |
| LANG-2 | A switch of source language keeps the word the user typed in the search box, and looks it up in the new language. Where the new language lacks it, the box still holds it and the lookup's error says so |
| LANG-3 | In two cases the box is emptied instead, and nothing is looked up. One is that the user did not type the word. The other is that the language just left found the word and the new language lacks it |
| LANG-4 | The target picker offers Latin, under the name "Latina" |

## SELECT — the menus of the selects

| ID | Rule |
| --- | --- |
| SELECT-1 | On a touch screen, a tap on a row picks it. A finger that lands on a row and drags scrolls the menu, and picks nothing |
| SELECT-2 | For half a second after a finger lifts off a row, a click outside that menu does nothing. So a second touch cannot activate what the menu covered. A pick with a mouse holds nothing back |

## LOAD — how soon a phone shows the page

"A phone" here is 390×844 with a CPU 2× slower than this measure's machine, over good 4G: 40 ms
added to each request, 20 Mbps down and 5 Mbps up. Each rule holds for a page the CDN holds. A
repeat visit opens a new connection, with the files in the disk cache.

| ID | Rule |
| --- | --- |
| LOAD-1 | The first paint lands within 0.3 s, on a first visit and on a repeat visit |
| LOAD-2 | On a repeat visit the search field shows within 0.3 s |
| LOAD-3 | The HTML is in the theme the visitor picked, so a pick holds across a reload and paints with no flash |
| LOAD-4 | The search field is in the HTML. Text typed into it before the page is ready stays in the field and goes on as typing, and Enter looks it up |
