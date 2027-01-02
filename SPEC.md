# wordbands — spec

This file states what the app must do. `CLAUDE.md` and `docs/` cover how to work on the app, and why a
rule is what it is. Each statement goes in only one place:

| The statement | Goes in |
| --- | --- |
| It is a fact about the running app. It says "must", "never" or "always" | `SPEC.md` |
| It is a command, a reason or a warning for whoever works on the code | `CLAUDE.md` if most tasks need it, and otherwise a file in `docs/` |

## How a rule is checked

Each rule has an ID, and the test that proves the rule names that ID. `pnpm spec:check` reads both
sides. It runs in `pr.yml` and in `.githooks/pre-push`, and it needs no network.

| Term | Meaning |
| --- | --- |
| ID | An area and a number, such as `GATE-1`. An ID never changes. The ID of a deleted rule is never used again |
| Annotation | A comment that names one or more rules: `// @spec GATE-1`, or `// @spec GATE-1, GATE-2` |
| Proof | An annotation in a test under `apps/web/src`, or in a script under `scripts/`. Every rule needs at least one |
| Mark | An annotation on the code that a rule governs. It tells whoever opens that code which rule applies. It proves nothing, because code cannot prove itself |

`pnpm spec:check` fails in three cases:

| Case | Detail |
| --- | --- |
| A rule has no proof | A mark does not count |
| An annotation names an ID that this file does not define | This holds for a proof and for a mark |
| A sentence in a rule has more than 25 words | The check skips a rule written in several columns, like those of the decode table |

One test may prove several rules, and several tests may prove one rule. A rule about every route, or
about Vercel's servers, has no single place in the code to mark, so it has no mark. The check only
finds that a proof exists. It cannot tell whether the test is good.

| Command | Prints |
| --- | --- |
| `pnpm spec:list` | Every rule by area, with its proofs and its marks |
| `pnpm spec:files` | Every file, with the rules it proves or marks |

## Areas

| Prefix | What its rules cover | When the proof runs |
| --- | --- | --- |
| `GATE` | Which requests `/api/translate` forwards to Google, and what it answers | PR |
| `ROUTE` | Route params: decoding, status codes, no 5xx | PR. After a deploy and weekly for `ROUTE-1` to `ROUTE-6` |
| `BAND` | Band definitions, word lookup, levels, typeahead | PR |
| `FILTER` | What the committed artifacts must and must not contain | PR |
| `FORM` | Looking a word up by an inflected form, and the line that names the form | PR |
| `HEAD` | Response headers and the CSP | PR |
| `URL` | Deeplink state, history entries and the page title | PR |
| `CREDIT` | Which sources and works the page credits | PR |
| `ETYM` | The link to the looked-up word's etymology | PR |
| `WIKT` | Wiktionary's translations and definitions on the word card | PR |
| `FIG` | The figure of the defining view: full screen, zoom, labels and picks | PR |
| `CALL` | What the browser asks our server for | PR |
| `LANG` | The two language pickers, and what a switch of source language does to the search box | PR |
| `SELECT` | The menus of the language pickers and of the band dropdown | PR |
| `LOAD` | How soon a phone shows the page | By hand, with `pnpm load:check`. PR for `LOAD-3` and `LOAD-4` |

"PR" means that the proof runs on every pull request and on every push to `main`.

These parts of the app have no rules here, on purpose:

| Part | Note |
| --- | --- |
| Visual design, wording and component layout | |
| Accessibility | `pnpm a11y:check` reports what changed in what a screen reader says. It cannot tell whether the change is good |
| The languages that a first visit opens with | `apps/web/src/lib/geo.ts` chooses them from the country and the browser |

## GATE — what /api/translate agrees to relay

This route answers by calling Google, and Google limits how many calls we make. So the route accepts
only a request that the word card could have made.

| ID | Rule |
| --- | --- |
| GATE-1 | A word param is 1 to 64 characters and holds no whitespace |
| GATE-2 | A hyphen or an apostrophe is part of a word. It does not split the word in two |
| GATE-3 | The source is one of the indexed languages, except Latin. The card never asks for a translation from Latin |
| GATE-4 | The target is a code of two or three lowercase letters. It may be a language that we do not index |
| GATE-5 | A refused request answers 400, and Google is not called |
| GATE-6 | If the call to Google fails, the route answers 502 |
| GATE-7 | With `dict=1`, the route keeps the word's capitals. Without it, the route makes the word lowercase |
| GATE-8 | A failed call to Google is logged, and the 502 says what went wrong. If Google answered, the 502 gives Google's status, the content type, and the host and path that answered. If an error stopped the call, the 502 gives the error's name and code. Neither the log nor the 502 names the word |
| GATE-9 | When neither language is English, a dictionary lookup first goes through English. The route looks up the English word, and then that word's translations. It asks Google for a plain translation only if this finds nothing. It finds nothing if no English word is a confident match. It also finds nothing if the English word has no translation with the same part of speech |
| GATE-10 | Into Latin, a lookup answers only from Google's dictionary, and never with the plain translation. If the dictionary has nothing, the answer is empty |

## ROUTE — params, decoding and status

`ROUTE-1` to `ROUTE-6` say how a percent-encoded word is decoded. Vercel's servers decode the path
once, and then Next decodes it again. Under `next start`, only Next decodes it. So one request can
get two different answers, and the table has a column for each.

The rules are the Vercel column. `scripts/check-deployed-decodes.mjs` reads the rows from this table
and compares them with the deployed site. It fails if it cannot read the table, so keep its columns.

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
| ROUTE-7 | A handler uses its param as Next passes it, and does not decode it again |
| ROUTE-8 | A word lookup makes its param lowercase |
| ROUTE-9 | An unknown word, source language, view or band answers 404 |
| ROUTE-10 | No value that a caller sends makes any route answer with a 5xx status |
| ROUTE-11 | `/api/suggest` returns at most 50 words, even if the limit in the request is higher. If that limit is not a number, it uses the default |

## BAND — bands, levels and lookup

In the `freq` and `cefr` views, a band is a range of frequency ranks. The CEFR ranges from A1 to B2
were set from an English word list, and C1 and C2 continue them. Every language uses the same ones.

In the `defining` view, a band is a set of words with the same defining level. The level says how
much a dictionary needs the word to define other words. It is computed from the language's own
Wiktionary. The number of levels depends on that dictionary, so each language has its own.

| ID | Rule |
| --- | --- |
| BAND-1 | The CEFR bands A1, A2, B1, B2, C1 and C2 end at ranks 1,000, 3,000, 6,000, 12,000, 25,000 and 50,000 |
| BAND-2 | Every language uses the same band definitions in the `freq` and `cefr` views |
| BAND-3 | Every rank in a language's list is inside a band |
| BAND-4 | A band with no words is not offered |
| BAND-5 | A word lookup ignores capitals. It answers with the capitals that the list stores |
| BAND-6 | If a word is in use with a capital and without one, a lookup answers with both spellings. The more frequent one comes first |
| BAND-7 | Finding the level of a translated term ignores capitals |
| BAND-8 | A phrase has no level, and neither does a word that the language's list lacks |
| BAND-9 | Only a word of an indexed language has a level |
| BAND-10 | Typeahead offers the words that start with the typed letters, and ignores capitals. An exact match comes first, and the rest are in order of frequency. It offers no more words than the limit asks for |
| BAND-11 | Every language but Latin offers the `defining` view. If that view is picked, Latin shows the `cefr` view instead. A switch to another language then shows the `defining` view again |
| BAND-12 | In the `defining` view, every word is in a band. `BAND-24` holds the exception. The words with no level are in the band `none` |
| BAND-13 | The data of the defining figure has one entry per word of the list, which is the word's level or says that it has none |
| BAND-14 | In typeahead, a letter typed without a diacritic also matches that letter with any diacritic. A letter typed with a diacritic matches only itself. The exact match that comes first has the same diacritics as the typed word |
| BAND-15 | The `defining` view offers every level of its language's dictionary, from D1 to the last. The figure draws one row per level. Each language has its own number of levels |
| BAND-16 | No list goes past rank 50,000, where C2 ends |
| BAND-17 | A word has a level if the definition of another listed word uses it. This holds even if the word's own entry defines nothing |
| BAND-18 | In German typeahead, `ae`, `oe`, `ue` and `ss` also match `ä`, `ö`, `ü` and `ß`. If the typed text ends with the first letter of such a pair, that letter matches too. A typed `ß` matches only itself |
| BAND-19 | Typeahead and a word lookup read a typed `’` as `'`, which is the apostrophe in the lists |
| BAND-20 | In Italian typeahead, a vowel and an apostrophe also match that vowel with an accent: `perche'` matches `perché` |
| BAND-21 | In French typeahead, `oe` and `ae` also match `œ` and `æ`. If the typed text ends with the first letter of such a pair, that letter matches too |
| BAND-22 | Latin's list ends at rank 12,000, where B2 ends |
| BAND-23 | In Latin, typeahead and a word lookup ignore length marks. They read `æ`, `œ` and `j` as `ae`, `oe` and `i`. A typed `u` also matches `v`, and a typed `v` matches only itself |
| BAND-24 | No band lists or counts a name that `FILTER-27` marks, such as `Michael`. The name keeps its rank. Typeahead, a lookup and the defining figure still hold it |

## FILTER — what the artifacts hold

The build writes one `data/wordbands.<code>.json` file per language, and they are the app's only word
lists. These rules are about what the committed files hold. So they apply even if nobody runs the
build again. `docs/build-filters.md` explains the terms, and why each filter exists.

The "dictionary gate" is rank 25,000. Different filters apply on each side of it.

| ID | Rule |
| --- | --- |
| FILTER-1 | The Portuguese and French lists hold no verb with a pronoun attached by a hyphen, such as `deixa-me`. Nor does the French list hold `-là` or `-ci` on a word, such as `jour-là`, unless Wiktionary heads it |
| FILTER-2 | Other hyphenated words stay, such as `guarda-chuva` and `rendez-vous` |
| FILTER-3 | A word that the lemma list gives an entry of its own keeps that entry. It does not merge into another word. `FILTER-22` and `FILTER-23` hold the exceptions |
| FILTER-4 | The last word of every list is in a band. The band `rare` is offered only if a list goes past rank 50,000 |
| FILTER-5 | A personal name that is also an ordinary word of the language stays in the list |
| FILTER-6 | A word has a capital if it mostly has one in the middle of a sentence. So German nouns and all proper nouns have one. Spanish and Italian weekdays and months do not. A word too rare to tell has one if the spell checker demands it, except a German verb |
| FILTER-7 | A word that is mostly lowercase in the middle of a sentence is stored in lowercase, in every language |
| FILTER-8 | The lemma list files some forms under a base word that is not a word. Such a base word has no entry. Its frequency counts for a form that people write |
| FILTER-9 | Before the dictionary gate, a list holds no word that the spell checker refuses both with a capital and without one. `FILTER-26` holds the exception |
| FILTER-10 | Past the dictionary gate, German keeps a word that its rules for compounds, prefixes and suffixes can build from known words. It still drops names, noises and misspellings |
| FILTER-11 | A word ranks by the mean of two frequencies, one in the subtitles and one in wordfreq. A proper noun, an abbreviation and a hyphenated word rank by the subtitles alone |
| FILTER-12 | Past the dictionary gate, a list can keep a word that the lemma list lacks. It keeps the word if the language's own Wiktionary holds it and the spell checker accepts it |
| FILTER-13 | The lemma list lacks some inflected forms. Such a form merges into the base word that Wiktionary gives, if Wiktionary gives only one. A form that Wiktionary also files as a base word keeps its own entry |
| FILTER-14 | The name filter drops a surname even if Wiktionary also files it as an ordinary word. It never drops a country or a continent. It never drops another place, unless Wiktionary also files that name as a person |
| FILTER-15 | Some spellings are refused by the spell checker, but accepted with a pair of letters swapped. Such a spelling has no entry, and its frequency counts for the accepted one. The pairs are German `ss` and `ß`, and French `oe` and `œ`. In German, the accepted spelling must be written at least as often as the refused one, or never |
| FILTER-16 | In Latin, a form counts for the word it belongs to. If the corpus files the form under the wrong word, the build corrects it. `solet` counts for `soleo`, not `solo` |
| FILTER-17 | Latin's list holds only words that the English Wiktionary defines. It writes them without length marks, ligatures or `j` |
| FILTER-18 | Latin's list holds places but no personal names. Some words share their spelling with a name. If such a word is mostly capitalized, only its lowercase uses count |
| FILTER-19 | In Latin, some forms do not count for a place. One is a form that the corpus writes mostly in lowercase. The other is a form of two letters. So `niger` is the word for black, and not only the river |
| FILTER-20 | In Spanish, French, Portuguese and Italian, the lemma list can file a form under several base words. The form then counts for the base word whose own spelling is written most. Italian `detto` counts for `dire`, not `dettare` |
| FILTER-21 | In those four languages, a preposition, a conjunction, an adverb or a numeral keeps its own entry. Wiktionary decides which words those are |
| FILTER-22 | The build has a list of forms that the other rules file wrongly. Each of them counts for the word that nearly every use means, or keeps its own entry. French `soit` counts for `être`, and German `wegen` is not a form of `Weg` |
| FILTER-23 | In German, the lemma list gives an entry to some words that Wiktionary files only as forms. Such a word merges into its base word, so `gesagt` counts for `sagen`. It keeps its entry if Wiktionary gives two base words of similar frequency, or if it is also a name |
| FILTER-24 | In English, Spanish, French, German and Portuguese, nearly every common form opens the base word that people gave it in a treebank. Pronouns and articles are not checked |
| FILTER-25 | In Spanish and Italian, a verb with a pronoun written onto it counts for the verb, such as `matarlos` for `matar`. It keeps its entry if Wiktionary heads it, such as `jactarse` |
| FILTER-26 | In Spanish, a word that the spell checker refuses stays if the lemma list and Wiktionary both head it, such as `dislexia`. It does not stay if it is also an English word, or a more frequent word without its accent |
| FILTER-27 | The build marks a name if Wiktionary files it first as a person. So places, months and nationalities are mostly not marked. A surname that is also an ordinary word is not marked either, and neither is a German name that is also a noun |

## FORM — looking a word up by an inflected form

The build merges inflected forms into their base word, so most forms have no entry of their own.
`data/forms.<code>.json` holds the base word of each form.

| ID | Rule |
| --- | --- |
| FORM-1 | An inflected form that the sources write leads to the listed word it belongs to |
| FORM-2 | Every form leads to a word that is in the list, even if the list dropped the form's own base word |
| FORM-3 | If the list holds the word as typed, the answer does not say that it came from a form |
| FORM-4 | `/api/word` looks for a form only if the list does not hold the word as typed. Its answer then names the form that was asked for |
| FORM-5 | When a form leads to another word, the page names the word it shows and the form that was typed |
| FORM-6 | A screen reader announces that sentence when it appears, without interrupting. The element that holds the sentence is in the page before the sentence is |
| FORM-7 | If the list lacks the word as typed, the letter pairs of `BAND-18`, `BAND-20`, `BAND-21` and `BAND-23` may stand for their letters. If this leads to one word and the form list leads to another, the more frequent word answers |
| FORM-8 | If the answer differs from the typed word only by such letters, the page says so. It names the typed word and each letter that was replaced |

## HEAD — response headers

| ID | Rule |
| --- | --- |
| HEAD-1 | Every path sends these headers: `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy` |
| HEAD-2 | The Content Security Policy (CSP) names no host, because everything the page loads comes from our own site |
| HEAD-3 | In the CSP, `default-src`, `base-uri` and `form-action` allow only our own site. `object-src` and `frame-ancestors` allow nothing |
| HEAD-4 | In production, the CSP allows neither `unsafe-eval` nor a websocket |
| HEAD-5 | No response header names the framework |
| HEAD-6 | Vercel's CDN may keep the answer of an API route that reads committed data, until the next deploy. This includes a 404. The CDN may also keep a translation from Google, but never a failed one |
| HEAD-7 | A browser may keep the manifest and the icon for a day |
| HEAD-8 | Vercel's CDN may keep the page until the next deploy. The browser may not keep it |
| HEAD-9 | Two visitors get the same kept page only if their theme, their country and their query are the same |

## URL — deeplink state and history

| ID | Rule |
| --- | --- |
| URL-1 | The URL holds five params: `source`, `word`, `target`, `view` and `band` |
| URL-2 | The page reads the older params `lang` and `tl`, and never writes them |
| URL-3 | The page ignores a source language or a view that it does not know |
| URL-4 | The page always writes `source` and `view`. It writes `band` only if a band is set |
| URL-5 | When the page opens, the languages in the URL come first. Without them, the languages that the visitor picked before apply. Without those, the country and the browser choose |
| URL-6 | The tab title is `wordbands: <word>`, and the word is cut at 40 characters. With no word, the title is `wordbands` |
| URL-7 | The server puts the word of a link in the Open Graph and Twitter titles, and not only in the tab title |
| URL-8 | Every step that changes the URL adds a history entry. The step may change the word, a language, the view or the band. A step that does not change the URL adds none |
| URL-9 | Back and Forward restore all five params of the entry they reach, and add no entry |
| URL-10 | Opening the page adds no history entry. The first URL that the page writes replaces the one it was opened with |
| URL-11 | The page and its URL show the last word that was asked for, even if an earlier lookup answers later |
| URL-12 | When the page writes a word in the URL, it writes the language in which that word was found |
| URL-13 | With no word in the URL, the page opens with the search field empty and focused. It looks no word up |

## CREDIT — what the page attributes

The credits are in the Sources text under the word list. They change with the source language. The
credit for Wiktionary's translations depends on the target language too. In `CREDIT-1` to
`CREDIT-6`, "every language" does not include Latin, which has sources of its own.

| ID | Rule |
| --- | --- |
| CREDIT-1 | Every language credits the Wiktionary that its defining levels are computed from, with its license. It also credits Wiktextract |
| CREDIT-2 | Every language cites the works behind the method of its defining levels. They are Blondin Massé et al. (2008), Vincent-Lamarre et al. (2016), Seidman (1983), West & Endicott (1935) and the Longman Dictionary of Contemporary English (1978) |
| CREDIT-3 | Every language credits the Leipzig Corpora, because its capitals are measured from them |
| CREDIT-4 | Every language credits the lemmatization list with its license, because its ranking uses that list |
| CREDIT-5 | If the word card can show Wiktionary's translations, the credits name both editions they come from. For a pair with English, the credits say that the editions are used only if Google has nothing. Into Latin, they say this of the source edition alone, and they credit LatinISE with its license. For any other pair, the credits name no edition for translations |
| CREDIT-6 | Every language credits wordfreq, because every language's ranking uses it. The credit names wordfreq's license. It names the authors of SUBTLEX and says that SUBTLEX is freely available. It links Google Books Ngram |
| CREDIT-7 | Latin credits LatinISE for its frequencies. It credits the English Wiktionary and Wiktextract for its words and definitions. It names the license of both sources, and says that long definitions are shortened. It credits no source that it does not use |

## ETYM — the etymology link

The page links the looked-up word to an entry about its origin. The dictionary is in the word's own
language, except for Latin, where it is in English.

| ID | Rule |
| --- | --- |
| ETYM-1 | In every source language, the page links the looked-up word to its etymology in a dictionary |
| ETYM-2 | English links to Etymonline. German links to the DWDS entry, at its etymology. French links to the CNRTL's etymology. Spanish links to the RAE's dictionary. Italian links to the Nuovo De Mauro. Portuguese links to Priberam. Latin links to the Latin section of the English Wiktionary's page |
| ETYM-3 | The link spells the word as its dictionary needs. The RAE's dictionary needs lowercase. The Nuovo De Mauro needs lowercase without diacritics |
| ETYM-4 | The link is for the word on the word card, in a dictionary of the language that word was found in. While the error of a failed lookup shows, there is no link |

## WIKT — Wiktionary's translations

When neither language is English, Google translates through English. The result can then include
senses of the English word that the original word does not have. Each language's own Wiktionary
translates directly into the others. So the card shows both sources by name, and the reader can
compare them.

When one language is English, Google's dictionary is direct. So Wiktionary's line shows only if
Google's line has nothing.

| ID | Rule |
| --- | --- |
| WIKT-1 | Between Spanish, German, French, Italian and Portuguese, the card shows Wiktionary's translations on a line of their own. That line is below Google's line. If Google's line has nothing, Wiktionary's line is above it. `WIKT-6` covers a pair of English and one of those five, and any pair into Latin. No other pair shows the line |
| WIKT-2 | Each line ends with the name of its source. The name links to that source's page for the word. For Google's line, that page is in Google Translate. For Wiktionary's line, it is the word's entry in the source language's own Wiktionary |
| WIKT-3 | Wiktionary's line does not show if Google's line already has every term on it |
| WIKT-4 | Wiktionary's line has at most four terms, each of one or two words. The terms that both editions give come first. The others follow by their frequency in the target language. Into Latin, the terms keep the order of the edition's table. Italian's tables are alphabetical, so there the more frequent Latin term comes first |
| WIKT-5 | Wiktionary's translations come from committed data, and our server calls nobody for them. So they show even if Google fails |
| WIKT-6 | Between English and Spanish, German, French, Italian or Portuguese, the card shows Wiktionary's line only if Google's line has nothing. This holds in both directions. It also holds for any pair into Latin. The card asks for Wiktionary's line only in that case |
| WIKT-7 | Wiktionary's line into Latin holds only terms that occur at least 10 times in the LatinISE corpus. It writes them without length marks |
| WIKT-8 | For a Latin word, the card shows the English Wiktionary's definitions, in English, whatever the target is. The card asks for no translation. It ends with a link to the word's entry. If the target is not English, it also links to Google's page. A swap into English opens the leading word of the first definition. A swap into another language empties the search field |
| WIKT-9 | Every word in Latin's list has a definition. The card shows at most three lines for a word, and each line is one dictionary entry |

## FIG — the defining figure

The figure of the defining view draws one point for each word that has a level. In the page, it is a
still picture. In full screen, it zooms and pans, so a reader can find one word among thousands.

| ID | Rule |
| --- | --- |
| FIG-1 | The figure opens in full screen on every device, even if the browser cannot show an element in full screen |
| FIG-2 | In full screen, the wheel, a pinch, the keys and the buttons zoom the figure. A drag, the keys and the buttons pan it |
| FIG-3 | The zoom goes from the whole figure to 1,024 times. The view never pans past the edges of the figure |
| FIG-4 | At every zoom, a pick opens the word whose point is there. A drag or a pinch picks nothing |
| FIG-5 | While the figure is zoomed, every level and every band in view shows its name. The ranks along the bottom keep their labels |
| FIG-6 | In the page, the figure neither zooms nor pans, so the wheel and a finger scroll the page over it |
| FIG-7 | Leaving the browser's full screen also closes the figure's full screen |
| FIG-8 | At full zoom on a phone, any two points are at least 10mm apart |
| FIG-9 | The label of a point stays between the left and right edges of the figure. This holds for every word, on a screen as narrow as 320px |
| FIG-10 | A pinch zooms by the same factor as the gap between the fingers changes. If the gap doubles, the zoom doubles. This holds on a trackpad and on a touch screen |
| FIG-11 | The vertical lines of the figure divide the ranks into the bands of the CEFR view. The row below names each band. It includes Rare only if the list goes past C2 |
| FIG-12 | At every zoom, the line between two bands is after the last word of one and before the first word of the next |
| FIG-13 | In full screen, words can show beside their points, but only if the view holds 300 points or fewer. A word shows only if it covers no other point, no other word and no button. The looked-up word is placed first, and then the most frequent words |
| FIG-14 | The page never places words while the view moves. During a zoom, the words are hidden. During a pan, they move with their points. When the view stops, the page places them again |
| FIG-15 | A pick on the word beside a point picks that point |

## CALL — what the browser asks our server for

Each request to an API route runs a function on the server, and `/api/translate` calls
Google as well.

| ID | Rule |
| --- | --- |
| CALL-1 | After a switch of view or language, the page asks only for bands that the new view has |
| CALL-2 | The card asks for a translation only of a word that was found in the source language. A swap or a switch of language does not ask for a translation of the old word |
| CALL-3 | When the keys move through the word list, the page looks a word up only after the focus stays on it for 700 ms |

## LANG — the language pickers

The source picker offers the indexed languages. The target picker offers a list of
common languages, plus the browser's language and the current pick. Each option shows the
language's code, and its name in that language.

| ID | Rule |
| --- | --- |
| LANG-1 | Each language picker lists its languages by code, in alphabetical order |
| LANG-2 | After a switch of source language, the search box keeps the word that the user typed. The page looks it up in the new language. If the new language lacks it, the word stays in the box and an error says so |
| LANG-3 | In two cases, a switch of source language empties the box and looks nothing up. In the first, the user did not type the word. In the second, the old language found the typed word and the new language lacks it |
| LANG-4 | The target picker offers Latin, under the name "Latina" |

## SELECT — the menus of the selects

| ID | Rule |
| --- | --- |
| SELECT-1 | On a touch screen, a tap on a row picks it. A finger that drags from a row scrolls the menu and picks nothing |
| SELECT-2 | After a finger lifts off a row, a click outside that menu does nothing for half a second. So a second touch cannot activate something that the menu covered. After a pick with a mouse, clicks work at once |

## LOAD — how soon a phone shows the page

These rules hold for a page that Vercel's CDN already has. They use these terms:

| Term | Meaning |
| --- | --- |
| Phone | A simulated phone: a 390×844 screen, and a processor at half the speed of the computer that runs the check |
| Its network | Good 4G: 40 ms added to each request, 20 Mbps down and 5 Mbps up |
| Repeat visit | A visit that opens a new connection, with the files already in the browser's disk cache |

| ID | Rule |
| --- | --- |
| LOAD-1 | On a phone, the page first paints within 0.3 s, on a first visit and on a repeat visit |
| LOAD-2 | On a phone, the search field shows within 0.3 s on a repeat visit |
| LOAD-3 | The HTML already has the theme that the visitor picked. So the theme stays after a reload, and no other theme shows first |
| LOAD-4 | The search field is in the HTML, so a visitor can type before the page is ready. The typed text then stays, the page treats it as typed, and Enter looks it up |
