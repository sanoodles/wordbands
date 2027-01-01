# wordbands — agent notes

pnpm workspace with one app. `apps/web` is the Next.js site and the hosted API.
It is a vocabulary learning tool. Every word gets a frequency band and a CEFR band, so a
learner can see the level of a word and browse the vocabulary in order.

## The spec

`SPEC.md` is what this app must do. This file is how to work on it.

| The statement | Goes in |
| --- | --- |
| It is a fact about the running app. It says "must", "never" or "always" | `SPEC.md`, under an ID |
| It is a command, a reason or a warning for whoever works on the code | Here |

Every rule there carries an ID, and an `@spec` comment names it. `SPEC.md` says how a proof
and a mark differ.

| Command | Does |
| --- | --- |
| `pnpm spec:check` | Fail on a rule nothing proves, on an annotation naming a rule that no longer exists, and on a rule sentence over 25 words |
| `pnpm spec:list` | Every rule by area, with its proofs and its marks |
| `pnpm spec:files` | The reverse: a file at a time, the rules it carries |

If this file needs to mention a rule, it names the ID and says why the rule is what it is. The
statement itself stays in `SPEC.md`.

## What the docs may say

This holds for this file, `README.md` and `docs/`. The test is one question: if the code changed,
could the sentence become wrong without anyone noticing?

| The sentence | Do |
| --- | --- |
| Says what the code does, or repeats a value from it | Leave it out. Name the file or the symbol instead, and never a line number |
| Says why, or what was measured and rejected | Keep it. If it concerns one place in the code, put it in a comment there |
| Is about something outside the repo, such as Google or Vercel's dashboard | Keep it, with a date if it can change |
| Shows how several files work together | Keep it short, and without values |

`pnpm docs:check` fails if a doc names a file, symbol, command, API route, rule or heading that does
not exist. It cannot tell whether a sentence is true. It skips a symbol that looks like an ordinary
word, such as `bands`.

## Calling a third party

**Read every outside source slowly.** This holds for build scripts, for probes and for
one-off measurements alike. A refusal costs far more than a slow run: Google limits calls by
address, keeps refusing for a long time once it starts, and Vercel's address is shared with
other customers.

| Rule | Detail |
| --- | --- |
| One call at a time | Never several at once to the same host |
| No deadline for a cache | Data fetched to spare later calls is built eventually, at a pace far below any limit, over days if need be |
| A pause after each call | A probe or a one-off measurement pauses half a second or more after each call. A script names its pace in a constant |
| Stop at the first refusal | A refusal means the pace was too fast. Slow it down, and wait an hour or more before the next run. Only a call that got no answer at all is tried again |
| Keep what was fetched | A script saves as it goes and resumes, so stopping costs a wait, not the work |
| Probes count too | A measurement that calls our own routes calls Google through them, so it keeps the same pace |

What Google took from one machine sets the pace:

| Pace | Result |
| --- | --- |
| About 45 calls a second | Refused after about 5,000 calls, and for more than half an hour after |
| One call every 0.6 seconds | Refused after about 1,500 calls |
| One call every ten seconds | None of 5,000 calls refused |

Google refuses GitHub's runners after one call, even at ten seconds a call. So a fetch from
Google cannot run on them.

**Nor may it block the development loop or take the site down.** A fetch runs on its own,
and its result arrives as data someone commits.

| Rule | Detail |
| --- | --- |
| Out of the loop | Nothing in `pnpm dev`, the pre-push hook, `pr.yml` or the Vercel build calls a third party or waits on data fetched from one. Tests stub the network |
| Its own command or schedule | A fetch runs as its own command, like `pnpm skills:sync`, or as a scheduled workflow, like `skills-freshness.yml`. A fetch that takes hours runs on a server, so that it keeps no developer's machine busy |
| Lag is allowed | Fetched data may trail what it describes, and no check fails on the lag. A script reports it instead, like `pnpm skills:check` |
| A failure degrades a feature, never the page | Google failing leaves the card with Wiktionary's line or a link to Google Translate. A scheduled job failing leaves the site as it was |

## Source and target

The `source` is the language being studied. The `target` is the language that a word is translated
into. Use these two names everywhere, in this order: in symbols, the URL, storage keys and our own API
params. Do not use `lang`, `sl` or `tl`. Google's own params in `gtxUrl` are the one exception.

`source` never means the frequency corpus. That is `corpus`.

`SourceLang` in `src/lib/languages.ts` lists the indexed languages. In this file "the six" means those
languages without Latin, which [Latin as a source](#latin-as-a-source) covers.

## Where things live

Paths in this section are relative to `apps/web/`. `src/lib/` holds the logic, `scripts/` the builds,
and `data/` what the builds read and write. Nobody edits these by hand:

| Path | Made by |
| --- | --- |
| `src/app/fondue.css` | `pnpm --filter @wordbands/web build:fondue-css` |
| `data/defining.<code>.json` | The defining-vocabulary repo |
| `node_modules/next/dist/docs/` | Next.js, as the guides for the installed version. That version is newer than a model's training data, so read the relevant guide before using a Next API |
| `AGENTS.md` | `next dev`, as an upgrade reminder from `experimental.agentUpgrade`. `agentRules` does not stop it. Delete the file, and never commit it |

## URL state (deeplinks)

`src/lib/scenario.ts` reads and writes the query string. `Workspace` owns every value in it, so that a
link and the browser's history hold the whole page. `URL-1` to `URL-13` are the rules. The comments in
`Workspace.tsx` give the reason for each step.

## Which languages a first-time visitor lands on

`src/lib/geo.ts` chooses them: the source from the client's country, and the target from the browser.
`URL-5` says what comes before that choice.

| Detail | Why |
| --- | --- |
| The country rides in the HTML | A request for it would answer after the first lookup had already gone out under the wrong language |
| Off Vercel the page opens on English | Vercel sets the header that names the country, so it is absent there |

## What a switch of source language keeps

`LANG-2` and `LANG-3` are the rules. A learner often types a word and only then sees that
the source language is wrong.

| Detail | Why |
| --- | --- |
| Only a word the user typed is kept | A link, a chip and a swap put words in the field that nobody typed for the new language. Kept, they land on whatever the new list holds under that spelling: `water` is Italian for a toilet, and `agua` redirects to the Portuguese verb `aguar` |
| A typed word the old language found is kept only if the new one has it | Then the switch was about the language, not the word. `water` typed under English leaves the field empty in Spanish, not on a miss |
| A word that is not kept leaves the field empty | No word of the new language is one the learner asked for. The page opens empty for the same reason (`URL-13`) |
| A typed word the old language did not find is kept even if the new one lacks it | It was probably typed for the new language, and is misspelt or half-typed. The miss then offers the folded spelling: `madchen` under German offers `Mädchen` |
| The spelling is kept, not translated | The typeahead looks a word up once it matches one exactly, so a German `die` typed under English is on the card as the English verb. Translated, it would arrive in German as `sterben` |
| `typed` is set by the field's own input alone | Every other writer of the field goes through `setQuery`, which clears it. A new way to put a word in the field has to use it too |

| Known cost | Detail |
| --- | --- |
| A typed word both lists hold keeps its spelling and changes its meaning | `gift` typed under English becomes German `Gift`, which is poison. The card translates it, so the change shows |

## Build inputs

All inputs are gitignored and live in `apps/web/data/`. The build reads them and writes
one committed artifact per language, `wordbands.<code>.json`: a lemma-merged word ranking
from two frequency sources, subtitles and wordfreq, plus the band definitions.

| Input | Languages | Source | Notes |
| --- | --- | --- | --- |
| `subtlex.csv` | en | SUBTLEX-US | Curated. Its column is per-million, not a raw count |
| `freq-<code>.txt` | es fr de pt it | hermitdave/FrequencyWords, OpenSubtitles 2018 | Take `<code>_full.txt`, not `<code>_50k.txt` |
| `lemma-<code>.txt` | all | michmech/lemmatization-lists | Also the dictionary the build's filters consult |
| `casing-<code>.txt` | all | Leipzig Corpora *sentences* file, from `downloads.wortschatz-leipzig.de` | Named by `casingFile`. **Nobody recorded which corpus each language took.** See below |
| `names.txt` | shared | `smashew/NameDatabases` | Personal-name gazetteer, one name a line |
| `<base>.{dic,aff}` | all | `LibreOffice/dictionaries` | Hunspell spell checkers. Named by `spellDict`, one base per file, listed below |
| `wordfreq-<code>.msgpack.gz` | all | wordfreq 3.1.1, the `large_<code>.msgpack.gz` files in its PyPI wheel's `wordfreq/data/`, renamed | The ranking's other half, beside the subtitles above. One `pip download wordfreq==3.1.1 --no-deps` fetches all six. Its data is CC BY-SA 4.0 |
| `wiktextract-<code>.jsonl.gz` | es de fr it pt en | kaikki.org, Wiktextract's extract of that language's own Wiktionary | Read by `build:wiktionary` and `build:lexicon`. The same files the defining-vocabulary repo downloads, so a symlink to them serves. About 2GB for the six. That repo's README records which kaikki dump each one is |
| `wiktextract-la.jsonl.gz` | la | `kaikki.org-dictionary-Latin.jsonl.gz`, from https://kaikki.org/dictionary/Latin/ | Read by `build:latin`. The Latin entries of the English Wiktionary |
| `latinise-6.txt` | la, and Latin as a target | LatinISE version 6, `latin14.txt` at http://hdl.handle.net/11372/LRT-6140, renamed | Read by `build:latin` and `build:wiktionary`. 227MB, CC BY-SA 4.0. Version 4 was licensed non-commercial, so do not take that one |
| `lexicon.<code>.json` | all | Written by `build:lexicon` from the extract above | Wiktionary's lemma headwords, names, abbreviations, places, inflections and invariable words, for `build:bands`. Rebuild it when an extract is replaced |

Take `_full.txt`, because the build makes its own cut. That cut is then in version control, and does not
depend on which file someone downloaded.

Nobody recorded which Leipzig corpus each casing file came from. The files are gitignored,
while the casings they produced are committed. So a rebuild from another corpus moves display
casing and the name filter, with nothing in the repo to compare against. All six files hold 1M
sentences. The years those sentences mention suggest `deu_news_2022_1M` and five 2023 siblings.
Write the download name here when next replacing one.

Which dictionary each language takes, and from which directory of that repo:

| Language | `spellDict` | Upstream path |
| --- | --- | --- |
| en | `["en_US", "en_GB"]` | `en/` |
| es | `es_ES` | `es/`. It is the RLA set, which has one file per country |
| fr | `fr` | `fr_FR/dictionaries/`. It is Dicollecte's *classique* list |
| de | `de_DE_frami` | `de/`. It is igerman98 |
| pt | `["pt_PT", "pt_BR"]` | `pt_PT/` and `pt_BR/` |
| it | `it_IT` | `it_IT/` |

**English and Portuguese take two dictionaries, because each has two standard spellings.** hunspell
accepts a word if any of its dictionaries holds it. With one dictionary, the spell gate would drop the
spellings of one country. `pt_PT` alone refuses `objectivo`, and `pt_BR` alone refuses `direcção`.
`en_US` alone refuses `honour`, `favourite`, `realise` and `licence`.

Spanish takes one dictionary on purpose. Adding `es_MX`, `es_AR` and `es_CO` to `es_ES` was
measured and **rejected**. It rescues 218 words, and about ten of them are Spanish, such as
`tenés` and `papi`. The rest are names, such as `lincoln` and `facebook`, and misspellings, such
as `corazon` and `dificil`.

`spellDict` shells out to `hunspell`, so no language builds without it on `PATH`. Only
`build:bands` needs it. CI and Vercel read the committed artifact and never run the build.

These dictionaries are the one input under the GPL (GNU General Public License). Whether the
committed artifact is a derived work of them is an open question.

wordfreq's data is under CC BY-SA 4.0. Its terms ask for three credits, and `CREDIT-6`
holds them. Whether the committed ranking must then be share-alike is an open question
too.

| Command | Does |
| --- | --- |
| `pnpm --filter @wordbands/web build:lexicon [code]` | Read each language's Wiktionary extract into `lexicon.<code>.json`. Run it before `build:bands`, and again when an extract is replaced. Seconds for Spanish, and several minutes for French and English |
| `pnpm --filter @wordbands/web build:bands` | Rebuild every language |
| `pnpm --filter @wordbands/web build:bands <code>` | Rebuild one |
| `pnpm --filter @wordbands/web build:latin` | Rebuild Latin. About half a minute |
| `pnpm --filter @wordbands/web build:wiktionary` | Rebuild Wiktionary's translations, all 36 directions. It takes about four minutes, at a few GB |

To add a language:

| Step | Do |
| --- | --- |
| 1 | Put its inputs in `data/`, with its wordfreq list and its Wiktionary extract |
| 2 | Add it to `LANGS` in `build-lexicon.ts`, and run `build:lexicon <code>` |
| 3 | Add an entry to `LANGS` in `build-bands.ts` |
| 4 | Add it to `SOURCE_LANG_META` and to `ETYMOLOGY` in `languages.ts` |
| 5 | Import its artifact in `bands.ts` |

## Build filters

`docs/build-filters.md` holds each filter, its knob and what it was measured at, the words
left out on purpose, and where the CEFR bands come from. Read it before changing a filter, a
band threshold or `build-bands.ts`. It also records what was measured and rejected, such as
lowering `minCount`.

## Latin as a source

`BAND-22`, `BAND-23`, `FILTER-16` to `FILTER-19`, `CREDIT-7`, `WIKT-8` and `WIKT-9` are the rules.
`build-latin.ts` is separate from `build-bands.ts`, because Latin has no subtitles, wordfreq list,
lemma list or Leipzig file.

| Detail | Why |
| --- | --- |
| The list ends at 12,000 | Below that, the corpus's lemma errors outnumber the rare words. The bands past B2 would also claim a precision the counts lack |
| LatinISE gives the counts, and Wiktionary the words | LatinISE's lemmas are guessed by a program. The build keeps one only if Wiktionary agrees that the form can belong to it |
| `lemmaOf` holds the corrections (`FILTER-16`) | LatinISE files `vero` under `verus` and `sedis` under `sedum`, a plant. Each correction names its example. Read the first 300 words after a change there |
| Definitions, not Google | `docs/translation.md` holds the sample. The definitions are in English for every reader |
| No defining view | The levels need a dictionary that explains Latin in Latin. `hasDefining` is the test, and `DefiningLang` the type |
| No country opens on it | Nobody speaks it daily, so `sourceLang` cannot return it |
| `asListed` takes the language | `jam`, `vīta` and `cælum` are how textbooks print words that the list holds as `iam`, `vita` and `caelum` |
| `u` is a stand-in for `v` | Many editions print `uideo`. It goes through the same table as German's `ue` for `ü` |

| Known cost | Detail |
| --- | --- |
| The list mixes periods | LatinISE runs from antiquity to modern times and holds much Christian Latin, so `deus` ranks high |
| A participle or a plural folds into its base word | `maiores` opens `maior`. Wiktionary's choice of headword decides, so `epistula` opens `epistola` |
| A form of two words opens one of them | The corpus's more frequent reading wins |

## Defining levels

`BAND-11` to `BAND-13`, `BAND-15` and `BAND-17` are the rules. The levels are not built here. The
defining-vocabulary repo builds them from each language's own Wiktionary and writes
`data/defining.<code>.json`.

| Detail | Why |
| --- | --- |
| A level count per language (`BAND-15`) | The count is how far the peel goes, and a dictionary whose definitions use more words peels further. Links per word run from about 11 in German to about 26 in English, and the counts run from 5 to 20 with them. One count for every language would mean merging or splitting levels, and then a level stops being one round of the peel |
| `DEFINING_LEVEL_COUNT` holds the count for the client | The glossary names the bottom level and has no data to read it from. `bands` reads the count off the artifact instead, and `bands.test.ts` proves the two agree |
| One base-36 digit per level | The artifact keeps one character per word, so D10 to D20 are `a` to `k`, and a language under ten levels reads as plain digits. `definingLevel` decodes it |
| A word whose own entry defines nothing still has a level (`BAND-17`) | A level counts the definitions that use a word, not the word's own definition. The Spanish Wiktionary leaves `proliferar` and `introducir` empty. The German and French editions file `anderen` and `aux` only as forms of another word. Such a word adds no link to the graph. So no other word's level moves |
| The six languages | From 80% to nearly all of each list has a level. Spanish's D2 holds about twenty words, the smallest tab of any language, and `BAND-15` keeps it rather than merging it into D1 |
| German's D5 | It holds about 60% of the words with a level, against 40% to 55% at the bottom elsewhere, because German definitions link the fewest words |
| Forms in the no-level tab | German, Portuguese, Italian and Spanish each have hundreds of entries that Wiktionary files only as forms of another word, such as Spanish `cállate`. No definition uses them. The fix belongs to the merge, not the peel. In German, `FILTER-23` is that fix |
| English's 20 rows | On a 320×568 phone the row labels clear each other by 3.7px. Full screen on a phone held sideways, 740×340, they clear by 0.7px and touch, until one zoom step gives 9.7px. French clears by 4.7px there. Accepted: the labels never overlap, and only that one view crowds them |
| D1 repeats the merge's mistakes | German D1's `ich` takes the uses of `du`, `sie`, `er`, `es`, `wir` and `ihr`. The fix belongs to the merge, not the peel |
| The artifact is positional | It holds one level per word of `ranked`, in order. A rebuild of `wordbands.<code>.json` needs the levels emitted again, and `artifacts.test.ts` fails on the digest until they are |
| Each language names its own example | The figure's caption names an A1 word at the bottom level from `DEFINING_EXAMPLE`. `bands.test.ts` checks that the claim holds. French takes `demain`, as English takes the same word, because `bonjour` sits at D12, `salut` at D10, and `allô` is A2. English takes `tomorrow`, because `hello` sits at D17 and `bye` at D18 |
| `caecum` has the level of `cæcum` | The dictionary writes only the ligature. `FILTER-15` sums `coeur` into `cœur`, but leaves `ae` alone, since French writes `supernovae`. So the list holds both `caecum` and `cæcum`, and the emitter gives `caecum` its twin's level |

To add a language: emit its levels in the defining-vocabulary repo, add it to
`DEFINING_LEVEL_COUNT` with its count and to `DEFINING_EXAMPLE`, and import its artifact in
`bands.ts` and `artifacts.test.ts`.

## Typing a word without its diacritics

`BAND-14` is the rule. A learner often has no key for `ó` or `ñ`, so `cordo` has to reach
`cordón`. A diacritic that was typed is a choice, so it is kept.

| Detail | Why |
| --- | --- |
| One way, not both | Folding the query too throws away what was typed: `có` would list `con` and `comer` ahead of `cómo` |
| The exact match leads on its own spelling | The search box looks up the head of the list unasked. So `ano` opens `ano`, and `año` is one row down |
| `ñ`, `ç` and umlauts fold too | Folding takes off whatever Unicode splits into a letter and a mark. That is also what lets `schon` reach `schön` |
| `ß`, `œ` and `æ` do not | Unicode does not split them, so folding alone leaves `coeur` short of `cœur`. Each has a stand-in, in the next section |
| The index folds only the two letters it is keyed on, and skips ASCII | Every API route loads the six lists. Folding every word there costs about 70ms of cold start, and this about 20ms. A query then folds one letter at a time, and takes under a millisecond at worst |
| The query is composed first | A pasted decomposed `có` would otherwise carry its accent as a letter of its own |
| A typed `’` is read as `'` (`BAND-19`) | Phones type the curly apostrophe, and the lists write the straight one, as the build's `norm` does. `asListed` in `languages.ts` does both this and the composing, for the server and for the search box's own comparison |
| Enter does not fold | `/api/word` looks up the spelling as typed, so `cordon` answers 404 |
| The 404 offers the folded spelling back | "Did you mean cordón?", as a button in the error (3.3.3). The suggest index is what answers it, so the offer is whatever the typeahead was already showing |

| Known cost | Detail |
| --- | --- |
| The spell gate keeps misspellings out of the list, and typeahead does not | Typeahead offers every entry that matches the query once its accents are removed. So a misspelt entry would show beside the real word. Portuguese `nao` offers `não` and its two compounds, and none of `näo` `nâo` `năo` `náo` `nào`, because the gate drops those |

## Typing a letter's stand-in

`BAND-18`, `BAND-20`, `BAND-21`, `FORM-7` and `FORM-8` are the rules, and `STAND_INS` in
`languages.ts` is the table. German writes `ae`, `oe`, `ue` and `ss` if the keyboard has no `ä`, `ö`, `ü`
or `ß`, and Swiss German always writes `ss`. Italian writes the vowel and an
apostrophe for a final accented vowel: `perche'`, `citta'`. French writes `oe` and `ae`
for `œ` and `æ`, which no keyboard has. So these are spellings in use, not missing accents,
and Enter reaches `Straße`, `für`, `perché` and `cœur`.

| Detail | Why |
| --- | --- |
| Enter reads a stand-in, though it does not fold accents | `cordon` is a misspelling, and the miss offers `cordón` back. `strasse` is how a Swiss reader writes the word |
| Both sides are spelled out before they meet | A Swiss keyboard has `ü` and no `ß`, so `grüsse` arrives with one letter and one stand-in |
| A stand-in is tried, and then the plain letter | `europaeer` takes `ae` for `ä`, and `europaer` takes `a` for it, as `BAND-14` already did. Taking either first alone loses the other |
| A word that opens on a stand-in's letter is filed under the stand-in too | The suggest index is keyed on a word's first two letters, folded. `Ärger` folds to `ar`, and `aerger` asks for `ae` |
| The first letter of a stand-in that ends the query matches | The next key may finish it. Without this, `Straße` leaves the list at `stras` and comes back at `strasse` |
| The search box still looks a word up unasked only on its exact spelling | The head of the list is the wrong answer for `busse`. The list holds only `büßen` and `Buße`, and the reader means buses |
| When a form and the stand-ins both answer, the more frequent word wins | The form list takes `busse` to `Bus`, and the stand-ins take it to `Buße`. `massen` is `Masse` one way and `Maßen` the other. Frequency picks the right word in every such clash the German list holds |
| This is not the tiebreak the next section rejects | That one chooses between two base words of one form. This one chooses between a form and a respelling |
| Two words with one spelled-out key: the more frequent wins | `ueberschuss` is `Überschuss`, not the pre-1996 `Überschuß`, and `floesse` reaches `fließen`, not `flößen` |
| An entry spelt with a stand-in wins as typed | `masse` is `Masse`, not `Maße`. The list also holds some words in both spellings |
| Italian's stand-ins hold for any position, though the rule is about the last letter | About 30 loanwords carry an accent inside, such as `élite`, and `e'lite` would reach it too. Nobody types that, and a position rule would cost a second kind of entry in the table |
| `artifacts.test.ts` checks the Italian and French tables against the lists | A final accented vowel the Italian table lacks would leave every word ending on it out of reach. So would a letter Unicode does not split, if the French table lacked it |
| A respelling gets its own line, naming the letters | "Showing grüßen, which is “gruessen” written with ü and ß." `grossen` is also a form of `groß`, so it gets the base-form line |

The build has the other half (`FILTER-15`): a spelling the dictionary does not write sums into
the one it does, so the list holds `Großvater` once. `docs/build-filters.md` holds it.

## Looking a word up by an inflected form

The merge folds every inflection onto its lemma, so a form is not an entry.
`forms.<code>.json` takes `branched` to `branch` and `jede` to `jeder`, and `FORM-1` to
`FORM-6` are the rules.

| Detail | Why |
| --- | --- |
| Consulted only after an exact lookup misses | It is the rare path, and it must never shadow a real entry |
| Imported dynamically, not statically | The six maps are about 10MB against the artifacts' 3MB, and a static import parses all six at module load on every route. They land in their own chunks |
| Read through a `Map`, not the parsed object | This is the one lookup keyed straight on caller input, and a plain object answers `__proto__` and `constructor` with inherited members. `hostile-input.test.ts` caught exactly that |
| Holds only forms that the corpus writes | The lemma lists also hold regular forms that nobody types (`abinha`, `aes`). They would double the map for nothing |
| The card says it redirected | The field is rewritten to the word that was found, so the typed word would otherwise just vanish |

**A form resolves through the merge's own `lemmaOf`.** So it leads to the entry that its own frequency
was added to.

If a form has several possible base words, one could pick the one with the higher merged rank. That was
measured and is **worse**. The merge adds every conjugation to a verb, so verbs rank above the nouns
that share a form with them. It sends `traiciones` to `traicionar`, `opéras` to `opérer`, `rafles` to
`rafler` and `scapole` to `scapolo`. It loses about two words for every one that it fixes.
`FILTER-20` compares the frequency of each lemma's own spelling instead, before the merge.
`docs/build-filters.md` holds what it was measured at.

The redirect map adds one step to `lemmaOf`. If a gate dropped the base word, the form leads to
whichever other form of that entry is still in the list. Otherwise it would lead to a word that the
list lacks. One to a few thousand forms per language need this step. It is why `jede` answers `jeder`,
and not the stem that `FILTER-8` removed. `FORM-2` checks the whole map against the index, not a sample.

**Known cost, from the lemma lists.** michmech files some distinct words under one lemma, and the
redirect then answers with the wrong one. Spanish `usted` answers `tú`, German `sie` and `du` answer
`ich`, and French `je` answers `il`. `FORM-5`'s line at least tells the reader that the page shows
another word.

## Translating a word

`docs/translation.md` draws the order in which a lookup tries its sources. Change it with the code it
draws. The `GATE` rules say what the route does, and the comments in `src/lib/translate.ts` say why it
reads Google's answer as it does.

The card shows Google's dictionary terms before the plain translation, because the plain translation of
a single word is sometimes wrong: "acqua" → "waterfall".

### What the route agrees to relay

`/api/translate/[word]` is the one route that answers by calling someone else, on our quota. So it
refuses a request that the word card could not have made (`GATE-1` to `GATE-5`). Otherwise anyone could
use it as a general translation API. Google limits calls by IP address, and all our calls share ours,
so a flood of such requests would block real lookups.

A refusal answers 400, and not the 404 that the other routes use for an unknown language. Those routes
looked, and have no such word list. This one refuses to forward the request.

### The rate limit in front of it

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

This loop is the one burst that Calling a third party allows. It has to cross 100 requests a
minute to test the limit, and none of its requests reaches Google.

### When Google refuses our server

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

### The data cache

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

### English is Google's hub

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
| The inverted half brings odd terms | `controlar` → annehmen, `amigo` → angenehm, `libro` → Blättermagen, `schön` → abeausir. The list beside it is what lets a reader see past them |
| A form the merge keeps as an entry has no table | `gesagt` and `dime`. Following Wiktionary's form-of links would take German A1 from 85% to about 95%, but the line would then show `sagen`'s translations under `gesagt` without saying so |
| A case-homograph gets one line | `essen` and `Essen` share the lowercase key, so the line holds `comer` and `comida` together, beside Google's line per casing |

To add a language:

| Step | Do |
| --- | --- |
| 1 | Put its extract in `data/` |
| 2 | Add it to `LANGS` in `build-wiktionary.ts` and to `WIKTIONARY_LANGS` in `languages.ts` |
| 3 | Add its directions to `WIKTIONARY` in `bands.ts`, English's included. `bands.test.ts` fails if this and `WIKTIONARY_LANGS` disagree |
| 4 | Run `build:wiktionary` |

### English, when Google has nothing

`WIKT-6` is the rule. Google's dictionary for a pair with English is direct and scored, so its line comes
first. Sometimes it is empty, mostly while
[Google refuses our server](#when-google-refuses-our-server).

On 120 random A1 and B1 words, Wiktionary's leading term was wrong once, and weaker than the best choice
about seven times.

### Into Latin

`GATE-10`, `WIKT-6` and `WIKT-7` are the rules. `docs/translation.md` holds what Google's two answers
were measured at.

| Detail | Why |
| --- | --- |
| The source edition alone | Wiktextract has no extractor for the Latin Wiktionary, so there is nothing to read backwards |
| Verbs come in two forms, a known cost | English tables write `rogo`, and French and German ones mostly `rogare` |

## CEFR levels on the translation

Google orders the terms by confidence, not by difficulty. So "agua" gives an A1 word beside "abrevar",
which is C2. The card shows the level of each term, so that a learner can pick one of their own level.

`levelsOf` in `bands.ts` finds the levels, `Terms` in `WordCard.tsx` shows them, and `CefrBadge` draws
each one. A phrase ("de agua") or an inflected form ("eating") is not in our lists, so it has no level
and cannot be clicked.

The level of the looked-up word shows inside the search field. In the Frequency and Defining views that
is the only place for it. An `<input>` cannot hold other elements, so `WordSearchBox` lays the badge over
it, and its comments say how. If the badge does not fit, the card shows the level.

Under forced colours the overlay is not rendered, because the browser fills every box with a solid colour
when it paints, and the overlay would then cover the word. `getComputedStyle` still reports a transparent
fill, so the cause is hard to see. Three ways of keeping the overlay were measured and rejected:

| Instead of dropping it | Why not |
| --- | --- |
| `background-color: transparent !important` | It works, but only with `!important`. Without it, the computed style is the same and the overlay still covers the word. The field should not depend on something so fragile |
| `forced-color-adjust: none` | Opts the badge out of the forced palette, which is the one thing the reader asked for |
| Moving the overlay or the input in z order | Puts the badge behind an input that forced colours then fill opaquely |

## The etymology link

`ETYM-1` to `ETYM-4` are the rules, and `ETYMOLOGY` in `languages.ts` holds one dictionary
per language.

Measured on 2026-10-03, on 10 random words per CEFR band from A1 to C2, 60 per language.
The last column is the same sample against English Wiktionary, the one source that covers
all six:

| | Dictionary | What the link lands on | Sampled words with an etymology | English Wiktionary |
| --- | --- | --- | --- | --- |
| en | Etymonline | A dedicated etymology dictionary | 60 | 56 |
| de | DWDS, at Pfeifer's *Etymologisches Wörterbuch* | Pfeifer's text inside the DWDS entry. A compound he lacks still shows its parts there: `Gletscher` + `Spalte` | 34, and 18 more with their parts | 39 |
| fr | CNRTL | The TLFi's dated attestations and the etymon | 47 | 42 |
| es | The RAE's *Diccionario de la lengua española* | One line at the head of the entry: *Del lat. aqua.* | 47 | 45 |
| it | Nuovo De Mauro | The first attestation and the etymon: *1585; dal turco kahve* | 51 entries. A derived word can give only the date | 37 |
| pt | Priberam | One line at the foot of the entry: *Origem: latim aqua.* | 46 | 39 |

The misses are mostly what no dictionary headwords: clitic verb forms (`chantajearme`,
`fraintendetemi`), names (`Lincoln`), and nonce compounds (`riesendeal`).

| Measured and rejected | Why not |
| --- | --- |
| English Wiktionary for all six | It is in English like the page, and one URL fits every language. It has fewer etymologies everywhere but German, where the DWDS entry's parts still put it behind |
| The OED for English | It has the best etymologies, behind a subscription |
| Treccani for Italian | Its URLs number homographs (`quanto1`) and drop accents, and a miss redirects to the home page. Its search is full text: `barocca` finds `maiuscolo` first |
| etimo.it for Italian | Pianigiani's 1907 dictionary, as scanned page images |
| etimologias.dechile.net for Spanish | 40 of 60, against the RAE's 47 |
| Pfeifer's own page for German | It has 32 of the 60 words. The DWDS has an entry for 55, and the link's anchor scrolls to Pfeifer's text if there is one |
| The link on the word card | A translation of two lines pushes it to a third row, which makes the hero row taller. If nothing translates, it would also be a second pill beside Google's |

## Width on a phone

`GUTTER` in `page.tsx` is the page's side padding. `BandBrowser` cancels it on a phone with a negative
margin, so that the word list runs from edge to edge. **The two values have to be equal**, or the list
hangs off the screen.

Only the word list does this, because only it can use the width. Two alternatives were rejected:

| Instead | Why not |
| --- | --- |
| Less padding on the chips | A row is bounded by whole chips, and 8px off each one rarely fits another |
| An 8px gutter | The view toggle and the section heading then sit against the screen edge |

## Credits

`CREDIT-1` to `CREDIT-7` are the rules. `CorpusCredit` in `Workspace.tsx` renders the
credits, and `LatinCredit` renders Latin's.

| Detail | Why |
| --- | --- |
| Wiktionary is credited with its license | The levels are computed from its definitions, and its text is CC BY-SA 4.0. Whether a computed level reuses that text is a legal question. The credit answers it either way |
| The Wiktionary is named after the source language | The defining-vocabulary repo reads each language's own edition. A language built from another edition needs its credit changed |
| SUBTLEX is named without a link | wordfreq's terms give an address for it, which answers 404 |
| Ogden's *Basic English* is not cited | The README of the defining-vocabulary repo compares against it. Nothing in the method comes from it |
| The credits read at grade 12, and that is fine | WCAG 3.1.5 measures a text **after removing proper names and titles**, and the credits are mostly those. Without them, the credits read at a lower-secondary level, which is what the criterion asks for. `readability.py` prints both columns, and `bare` is the one to read |

## What the page says to a machine

The accessibility tree is what a screen reader gets, and the source does not show it. Fondue builds part
of the markup, and the browser computes each name. To settle a question about the tree, print it from a
running browser.

The comments in each component say why its markup is as it is. These rules hold for the whole page:

| Rule | Detail |
| --- | --- |
| **One string, one place** | The same text is not written twice, once to be seen and once to be heard. A section is named by its visible heading, and a control by the heading above it |
| **A name has to work in browse mode** | There, nothing has focus and no tooltip is open. So a detail goes in the name, and not in a tooltip, which describes its trigger only while it is open |
| What a click does goes in a description | A screen reader says it on focus, and not while it reads the line. One `aria-hidden` element holds the text for every control that needs it, so it is not also read on its own |
| A control that cannot be used now is `aria-disabled`, not `disabled` | A `disabled` button loses focus to the body, and its reason cannot be reached |
| A live region is always in the DOM, even empty | Some screen readers ignore one that appears together with its text |
| `lang` goes on the foreign word, never on the box around it (3.1.2) | The name of the box is English |
| An English sentence names a language in English | `englishName` gives that name. `SOURCE_LANG_META` holds the language's own name, for the picker |
| An abbreviation is expanded in the sentence (3.1.4) | Chrome puts the title of an `<abbr>` in no name at all, and neither touch nor the keyboard can reach it |

### The lint rule, and what it cannot see

oxlint runs `jsx-a11y`'s rules over `src`. `apps/web/.oxlintrc.json` lists them, with the reasons.
`pnpm --filter @wordbands/web lint` runs it.

Each place that disables a rule gives the reason above it. Most of those places work
around two blind spots of these rules: a composite using **roving tabindex** looks unfocusable to
`interactive-supports-focus`, because the tabindex is on the children; and an ARIA
combobox's options look inert to `click-events-have-key-events`, because the keys are on
the input.

oxlint's ARIA tables are newer than the plugin's. It does not know `doc-pagefooter`, and it refuses
`aria-label` on `caption` and `code`. Nothing here uses those roles.

### The transcript

`scripts/a11y-transcript.txt` is the deployed page written down as what a screen reader would say.
The comments in `scripts/check-a11y-transcript.mjs` say which pages it reads, and why it reads them so.

| Command | Does |
| --- | --- |
| `pnpm a11y:check [url]` | Transcribe the page and diff it against the file. Exits 1 on any difference |
| `pnpm a11y:update [url]` | Rewrite the file |

Against a running `pnpm dev`, `pnpm a11y:check http://localhost:3000` should read
the same as production, so you can check a change before you push it. The command is not in the pre-push
hook, because it needs a browser and a server, and would double the hook's time.

It **asserts nothing**. It only reports what changed. These are the three layers of checks:

| Layer | Reads | Catches |
| --- | --- | --- |
| `jsx-a11y` | One element, statically | A malformed element, such as a role without its required props or an invalid `aria-*` |
| The suite | One component, in jsdom | A named fact someone thought to assert |
| The transcript | The whole deployed page | Any change in what a screen reader says, even one that no test covers |

It catches **change, not badness**. An intended change makes it fail too. Then run it with
`--update`, and review the diff. That reading is the whole check.

### Where Fondue has to be corrected

All of these depend on Fondue's internals, so read this list when Fondue is upgraded. Most are matched by
structure, because the CSS module's class is a build hash.

| Component | What it does | Corrected in |
| --- | --- | --- |
| `SegmentedControl.Item` | Renders the label twice, so the name reads "CEFRCEFR" | `ViewToggle` in `Workspace.tsx` |
| `SegmentedControl.Root` | Its segments are under 44px | `globals.css` |
| `TextInput.Root` | Paints the placeholder into a sibling div, which a screen reader then reads as text | `WordSearchBox.tsx` |
| `TextInput.Root` | Draws a border too pale for 3:1 | `globals.css` |
| `TextInput.Root` | Writes `aria-invalid` from its own `status` **after** spreading our props, so ours is lost | `WordSearchBox.tsx` |
| `Select` options | Mark the option under the keyboard by a pale fill alone | `globals.css` |
| `Select` options | Pick a row as soon as a finger touches it, even to scroll (`SELECT-1`). The menu then closes under the finger, and a second touch lands on what it covered (`SELECT-2`) | `PICK_ON_CLICK` in `select.ts` |
| `Tooltip.Trigger` | Adds the open tooltip to its child's description | `CefrBadge.tsx`, and `SwapButton` in `Workspace.tsx` |
| `ThemeProvider` | Sets its tokens on its own element, so a token set on `<html>` reaches nothing inside it | `globals.css` |
| `fondue-icons` | Keeps every icon in the page's JS | `next.config.mjs` |
| Its stylesheet | Is one large file for every component, and it blocks the first paint | `build-fondue-css.ts`. `fondue-css.test.ts` fails after an upgrade or a new import, and `build:fondue-css` is the fix. A Dependabot bump of Fondue needs that run too |

| About `Select` | Detail |
| --- | --- |
| The pick on touch | Fondue's source calls it a workaround for a click that touch devices do not fire. Chromium fires it, and so does an iPhone, checked by hand. A report of a tap that picks nothing starts here |
| A wrapper around `Select.Item` does not work | Fondue finds its items by element type |
| Closing the menu moves focus nowhere | Fondue anchors Radix's popover instead of triggering it, so Radix's `triggerRef` is empty. That is why the search field can take focus after a switch of language. Only a browser shows this, and jsdom does not |

The Tailwind preset replaces the outline scales with a single `DEFAULT`, 4px wide with a 2px offset. So
`tw-outline-2` and `-tw-outline-offset-2` generate nothing, and the outline is 4px wide without any
error. Use arbitrary values instead: `tw-outline-[length:2px] tw-outline-offset-[-2px]`.

### Contrast and the focus ring

The colours and their reasons are in `globals.css`.

| Rule | Why |
| --- | --- |
| Text holds 7:1 (1.4.6) on every surface it is used on | Those are a panel, the page and a chip, in both themes |
| Text is never dimmed with opacity | It takes a colour that passes to one that fails |
| A border or a ring that shows a state holds 3:1 (1.4.11) | The fills of the two states are too alike |
| A colour of Fondue's is changed through its token, not through its rules | Fondue's rings all read one token, and its quiet text another. Overriding the rules would mean finding each component |

Probes on the maintainer's machine measure the rendered page. They are not in the repo:

| Probe | Measures |
| --- | --- |
| `p2-focus.mjs` | The focus ring |
| `p3-states.mjs` | The states of the controls, and the figure. It holds copies of the figure's opacities and of the looked-up word's edge, because a canvas has no computed style. Change them together |
| `p6-skip.mjs` | The skip link |
| `p8-anchor.mjs` | The looked-up word in the figure, from its pixels |

### Target size

Every control the page owns is at least 44px, which is WCAG 2.5.5 (Enhanced, AAA). On the word
chips that costs about one row per screen, and the cost is accepted.

What is under 44px is so on purpose, and the probe still lists it:

| Under 44px | Why it is not a failure |
| --- | --- |
| The native `<input>` | The frame around it is the target, and that is 44px |
| Links, terms and badges inside a sentence | 2.5.5 exempts them, and padding would space the words apart |
| The badge in the search field | It activates the field it sits in. It has the 24px of 2.5.8 |
| The figure's points, for a mouse | They have 44px for touch. Thousands of points cannot stand 44px apart, and the word list below the figure has the same words |

Two ways of reaching 44 that do not:

| Instead of | Why not |
| --- | --- |
| A pseudo-element hit area | Invisible to a probe reading element rectangles, so it cannot be measured. Real padding can |
| Padding without setting the line height | Fondue's x-small token sets 1.33, so the arithmetic lands 2px short. Set the line height inline on the block, as the caption and the credits do |

### Focus in the search field

The comments in `WordSearchBox.tsx` and in `Workspace.tsx` say when the field takes focus, and what is
then selected. The rule behind them: the field takes focus only if the reader is about to type. So the
open page and a switch of the source language give it focus. A swap, a clicked term and a chip do not,
because each lands on a word that the reader picked. On a phone a keyboard would then cover the card.

### The word list

The comments in `WordChips.tsx` and `BandBrowser.tsx` give the reasons. Three constants there depend on
another value, which their comments name: `GAP` on `RING`, `JUMP_STRIP` on the button's size, and
`SELECT_DEBOUNCE` on [the firewall's limit](#the-rate-limit-in-front-of-it).

### The figure

`FIG-1` to `FIG-15` are the rules, and the comments in `DefiningScatter.tsx` give the reasons. This
section holds what was measured.

| Decision | Measured |
| --- | --- |
| The points are as dark as they can be | They pass 3:1 in both themes. At full opacity the dense rows turn solid, and the figure has to show density. So judge a change by eye as well |
| The bands are lines, not fills | An alternating fill reads 1.10:1, a shade nobody can see |
| `MAX_ZOOM` is 1,024 (`FIG-8`) | At 512, English and French cannot keep their words 10mm apart on a phone. Their bottom levels are the densest rows |
| A word that is too close to another gets a new offset (`FIG-8`) | With the hashed offsets alone, hundreds of pairs per language are within 0.05px of each other on a phone at 1×. The rule moves about one word in twenty, and about one in six in English, so the picture is still the one the hash draws |
| No words in a view of more than `PLACE_CAP` points (`FIG-13`) | Past that, words hardly fit. English at 16× on a phone has about 2,600 points in view, and room for 13 words |
| Words are placed only after the view stops (`FIG-14`) | Placing them on every frame cost 6–7 ms more a frame on a desktop, and 8–15 ms on a CPU slowed 4×. In the densest views, the desktop then took more than 16.7 ms a frame |

| Instead of the 10mm rule | Why not |
| --- | --- |
| Offsets from the golden-ratio sequence along each row | 10mm by about 100–200×, but its lattice draws vertical streaks through the dense rows at 1×, which read as structure in the data |
| Best-candidate blue noise for every word | About 0.6s a language to lay out as prototyped, and short landscape plots still needed over 500× |
| A zoom large enough for the hashed offsets | Over 10,000×, at which a view almost never holds a point |

| About full screen | Detail |
| --- | --- |
| iPhone Safari has no element fullscreen | So the dialog has to stand on its own (`FIG-1`) |
| A trackpad pinch | Chromium sends wheels with ctrl held, and their deltaY sums to −100 ln(scale), as measured in headless Brave. Safari sends `gesturechange`. A mouse wheel turned with ctrl held is read as a pinch too, so it zooms faster (`FIG-10`) |
| No tooltip inside it | Radix puts a tooltip in `<body>`, which is under the dialog, so it would never show |
| A pick stays full screen | The word is looked up behind it and marked in it. Leaving on every pick would lose the zoom in the middle of a search |

### Crawlers and link previews

`layout.tsx`, `page.tsx`, `robots.ts`, `sitemap.ts` and `manifest.ts` read `lib/site.ts`.

Next merges metadata **shallowly**: a child naming `openGraph` replaces the parent's whole
object. So `page.tsx` restates the Open Graph and Twitter fields. Setting only `title` there leaves a
shared link previewing as "wordbands" while its tab says the word.

## API route params

Next percent-decodes a route param before the handler sees it, so a `decodeURIComponent` in
a handler is a second pass. `ROUTE-7` is the rule.

| Where it runs | Decodes | So |
| --- | --- | --- |
| `next start` | Next's, once | |
| Vercel | The edge's, then Next's | A word needs one more `%25` layer than it does locally |

| Trap | Detail |
| --- | --- |
| A second decode in a handler | On a param still holding a literal `%` it throws a `URIError` nothing catches, and the route answers an empty 500 when it should answer 404 |
| That 500 is Next's, not ours | Every dynamic param does it: `/api/bands/%`, `/api/band/%/%`, `/api/translate/%`. But `/api/suggest?q=%` answers 200, and the static `/%` answers 404 |
| It never ships | If the extra decode would leave a bare `%`, the edge answers 400 or 404 first |
| No test sees any of it | `hostile-input.test.ts` and `routes.test.ts` call handlers directly, with params already decoded. That tests the handler: `routes.test.ts`'s `%` param answers 500 if the handler decodes again, and 404 if it does not. Neither file tests what Next and Vercel do before the handler runs |

So settle a decode question against the deployed URL, never against `next start`.
`pnpm decode:check` probes the Vercel column, and exits 1 naming any row that moved.

| Detail | Why |
| --- | --- |
| It reads the rows out of `SPEC.md` | Reformatting the table breaks the check, which reports `parsed 0 rows` |
| Post-deploy and weekly, in `deployed-decodes.yml` | The edge is Vercel's, so the column can move with no commit of ours to trigger on |
| It takes a target | `pnpm decode:check http://localhost:3111` flags the `%` and `%2577ater` rows, because the two columns differ there. That is expected |

## Response headers

`next.config.mjs` sends the same set on every path. `poweredByHeader: false` drops the
framework name; Vercel adds HSTS on its own, so we do not.

`HEAD-1` names the five. Two are worth knowing the reason for: `X-Frame-Options` repeats
`frame-ancestors`, for browsers that do not read that directive. `Permissions-Policy`
turns off camera, microphone, geolocation and payment because the page asks for none of
them.

**The policy is `'self'` and nothing else**, because everything the page loads comes from our own site. It
uses no CDN, no webfont host and no analytics. So the browser blocks a Google Font link, a CDN script or a
beacon to another site, and the page shows no error. If you add such a resource, add its host to the
matching directive in the same change.

| Concession | Why |
| --- | --- |
| `script-src 'unsafe-inline'` | Next streams the RSC payload through inline `<script>` tags. Nonces would need middleware, which is a larger surface than this buys on a page with no HTML sink |
| `style-src 'unsafe-inline'` | Fondue, the `style={{…}}` props and the stylesheets `inlineCss` puts in the HTML |
| Dev only: `'unsafe-eval'`, `connect-src ws:` | HMR evals and opens a socket back. `NODE_ENV` decides, so production has the stricter policy. Check a CSP change against a production build, and not only against `pnpm dev` |

The theme cookie takes `; secure` only over https. Unconditional would break a dev server
reached over plain http on the LAN, where the browser drops a Secure cookie and the theme
stops persisting between loads.

### The CDN in front of the API

`HEAD-6` is the rule, and `keptAtCdn` in `lib/cdn.ts` writes the header. A repeat of a URL
that Vercel's CDN has kept is answered at the edge, with no function run and no trip to
iad1. The page is kept too: see the next section.

| Detail | Why |
| --- | --- |
| `Vercel-CDN-Cache-Control`, not `Cache-Control` | The browser never receives it. A browser holding an answer from an older deploy could hand it to a newer client that reads a different shape |
| A year, and 180 days for a translation | Vercel's cache key includes the deployment, so a deploy empties it, and nothing kept is older than the data it was read from. A translation takes `revalidate`, the same bound as the data cache |
| A 404 is kept, a 502 is not | A word missing from this deploy's list stays missing. Google refusing us is a spell, so the next lookup has to ask again |
| Nothing may rely on it | The cache is per region, and Vercel drops a rarely read entry early. Every push to `main` deploys, so a day of pushes keeps it nearly empty |
| It does not save CDN requests | A hit is still one. It saves invocations, Active CPU and Google calls, which is where the Hobby quotas and the refusals are |

The second request for a URL answers `x-vercel-cache: HIT` once the CDN has kept the first.

`HEAD-7` is the one place the browser keeps anything we serve, apart from the hashed static
chunks. The browser asks for the manifest and the icon on every visit, and each ask is a CDN
request. A day bounds how long a changed icon takes to show. `next-config.test.ts` fails if
any other path gains a `Cache-Control`.

### The page at the CDN

`HEAD-8` and `HEAD-9` are the rules. `docs/page-load.md` holds the budget, the order the page
loads in and what was measured, and `pnpm load:check [url]` proves `LOAD-1` and `LOAD-2`.

`/` has no page of its own. Vercel's router rewrites it to `/home/<theme>/<country>` before
any function runs, and that path is `app/home/[theme]/[country]/page.tsx`.

| Detail | Why |
| --- | --- |
| The theme and the country are in the path, not in `Vary` | Vercel keeps nothing with `Vary: Cookie`. For the country, Next sends a `Vary` of its own, and a function's header beats a config's. So a `Vary` set in the config is lost, and one country's page would reach every country with no error |
| The key is the path after the rewrite | So a `light` visitor and a `dark` visitor get separate entries |
| `Vercel-CDN-Cache-Control` beats the `private` Next sends | So the CDN keeps the page, and the browser still receives `private, no-store` |
| The query is part of the key | `generateMetadata` reads `?word=`, so a link names its word. Each URL is a miss once per deploy |
| The root layout sits under `[theme]`, so there is no `app/layout.tsx` | The layout needs the theme for `<html>`. So `/foo` gets Next's built-in 404, outside our layout |
| The two cookie names are written again in `next.config.mjs` | A config cannot import TypeScript. `next-config.test.ts` runs the rules against the names in `lib/theme.ts`, so a rename fails it |
| They live in `lib/theme.ts`, not beside the provider | A server component that imports from a `"use client"` file receives a reference, not the string |
| `x-vercel-cache` tells a hit from a miss | A hit takes about 100 ms on a new connection, and a miss about 400 ms. The header says which one it was |
| The search field is in the HTML (`LOAD-4`) | `WorkspaceClient` sends the Workspace's hero with a real `<input>`. It shares its layout with `Workspace` through `panel.ts` and the same heights, so a change to the hero changes both |
| That field's `<form>` has `action="/"`, and its input is named `word` | Enter before any script has run loads the word through the URL. `searchParams` gives the page the same word, which a link therefore shows in its first paint |

| Known cost | Detail |
| --- | --- |
| The field is two different inputs | The Workspace replaces the server's `<input>` with its own, so a finger that tapped it first can lose the keyboard on a phone. The text stays. This has not been tried on an iPhone |
| The stylesheets are in every HTML | `inlineCss` adds about 20KB to each answer, and React keeps a second copy in the RSC payload, which brotli absorbs. A repeat visit pays for that, and a first visit saves a round trip |
| `inlineCss` is experimental | It is one line in `next.config.mjs`, and removing it costs nothing but the round trip |

## Verifying a build while the web dev server is running

`next dev` and `next build` both default to `apps/web/.next`. Building into it while a dev
server is live overwrites that directory and breaks the running server; its API routes
start returning 500s.

| Command | Safe while `pnpm dev` is up |
| --- | --- |
| `pnpm test`, `pnpm typecheck` | Yes |
| `pnpm --filter @wordbands/web build:check` | Yes. It builds into `.next-build` |
| `pnpm build`, `next build` | No. Stop the dev server first |

`.githooks/pre-push` runs before a push, and its file lists the checks. It does not build, because a
build would corrupt a running dev server. It needs
`git config core.hooksPath .githooks` once per clone, and `--no-verify` skips it.

The hook is opt-in, so `pr.yml` also runs on pushes to `main`. There it reports after the deploy,
and on a PR it reports before the merge. A direct push to `main` bypasses branch protection with a
warning, because the required `check` has not run on that commit yet.

Two test files check a whole class of input rather than single cases. Extend them, and do not work
around them:

| File | Holds |
| --- | --- |
| `src/app/api/hostile-input.test.ts` | Every route crossed with junk input, asserting no 5xx. A new route or param means a new row in `POSITIONS` |
| `src/app/next-config.test.ts` | That the response headers are still sent, and that the CSP still names no host |

`build:check` leaves one tracked file dirty: Next rewrites `next-env.d.ts` to import
`./.next-build/types/routes.d.ts`. Check it out again afterwards, or the committed file
points at a directory only that command builds. The `.next/dev/` form, the one including
`root-params.d.ts`, is the committed one. Do not revert that.

## Confirming a deploy carried a change

**Do not grep the deployed JS chunks.** Turbopack's paths defeat the obvious pattern, so the
search reports a false negative. Ask the app instead:

| To check | Ask |
| --- | --- |
| What the artifacts hold | `/api/word/<word>?source=<code>` |
| The band counts | `/api/bands/cefr?source=<code>` |
| The markup | `pnpm a11y:check` |
| The edge | `pnpm decode:check` |

`pnpm probe <url | path> [step …]` reads anything else on the page in one command, in a
few seconds. It opens the page in a headless browser and runs its steps in the order given:
`--click`, `--key`, `--type`, `--wait`, `--eval` and `--shot`. The header of
`scripts/probe.mjs` lists them, with an example.

| Detail | Why |
| --- | --- |
| Every `/api/translate` call fails in the browser | A probe then never reaches Google through our server. The card shows what it shows when Google cannot be reached |
| `--click` waits for its selector | The load event fires before the client-only `Workspace` mounts |
| `--size` emulates the viewport rather than sizing the window | Headless Chrome makes no window narrower than 500px |
| It shares `scripts/lib/browser.mjs` with `pnpm a11y:check` | The launch, the cleanup and the translate stub are written once |

## Git and GitHub from here

| Trap | Detail |
| --- | --- |
| Branch protection's required status is a **job name** | `check`, in `pr.yml`. Renaming the job reports nothing and blocks every PR. No other job may take the name: GitHub counts a skipped job as a pass, and the deployed workflows skip theirs on every preview |
| The API needs `gh` | Call it with `gh api`, which is authenticated wherever `gh` is logged in. A bare `curl` and the SSH remote are not, and unauthenticated the API allows 60 requests an hour per IP. Poll it slowly either way |
| Merging a PR | Locally over SSH. A real `git merge --no-ff` keeps the PR head an ancestor, which is what makes GitHub close it as merged |
| A Dependabot rebase is a force-push | `git fetch` rejects it as non-fast-forward, so it needs `--force` on the refspec |
| A lockfile conflict | Never hand-merge `pnpm-lock.yaml`. Take the union of the manifests and run `pnpm install` to regenerate it |

## Dependency updates

`.github/dependabot.yml` watches npm and the workflows' actions, weekly. It groups minor
and patch updates, and leaves every major a PR of its own. Each action is pinned to a
commit with its version beside it: `@<sha> # v4.4.0`. Write a new `uses:` line the same way, or
Dependabot cannot tell which release it holds. Keep two things about the npm
entry as they are.

| Detail | Why |
| --- | --- |
| One directory, and it is the root | In a pnpm workspace the lockfile is at the root, and an update from there rewrites `apps/web/package.json` and `pnpm-lock.yaml` together. Listing `/apps/web` as a second directory opens a second PR per dependency. That PR edits only the manifest, because that directory has no lockfile. So it fails `pnpm install --frozen-lockfile`, in CI and on Vercel |
| The limit is per directory | `open-pull-requests-limit: 8`, counted per directory rather than across the config |

Some majors are ignored, because a peer range in a package we do not control forbids them.

Nothing else would say when an ignore can go. So each entry states its reason as a
`# blocked-by:` line, and `pnpm ignores:check` compares that claim with `pnpm-lock.yaml`. It fails
when a blocker stops peering the way the entry says, which is when we may be able to take the major. It
runs in `pr.yml` and the pre-push hook.

It reads only the installed lockfile, on purpose. An upstream release we have not taken cannot
unblock anything, so the check needs no schedule of its own.

Some peer ranges are accepted rather than matched, under `peerDependencyRules` in
`pnpm-workspace.yaml`:

| Accepted | Over | Why it is safe |
| --- | --- | --- |
| React 19 for `@frontify/fondue`, `fondue-components` and `fondue-icons` | `^18` | `@frontify/fondue/components` and `/icons` are all we import, and they only re-export the other two. We use `Select`, `Tooltip`, `ThemeProvider`, `SegmentedControl`, `LoadingCircle`, `TextInput` and the icons. They all render under React 19, in the suite and on the deployed page |
| React 19 for `fondue-charts`, `fondue-rte`, `react-datepicker`, `react-onclickoutside` and `react-popper` | `^18`, or ranges that end at 18 | Nothing we import loads them. They belong to fondue's main entry and its rich-text editor |
| slate 0.102 for `slate-hyperscript` | `>=0.114.3` | Both belong to fondue's rich-text editor, which nothing we import loads |

Each accepted range carries a `# accepted-over:` line, which `pnpm ignores:check` also compares with
the lockfile. It fails when a package's own range changes. Then see whether the acceptance can go.

Some versions are forced past the range a package declares, under `overrides` in
`pnpm-workspace.yaml`. Each one clears a Dependabot alert that no release of the consumer
fixes:

| Override | Why it is safe | Drop it when |
| --- | --- | --- |
| `rimraf@2>glob`, glob 14 over the 7 that rimraf 2 declares | Only Fondue's `codemod` and `internal` tools reach rimraf 2, through `jscodeshift` and `temp`, and nothing here runs them. `temp`'s own cleanup still works on glob 14, sync and async | Fondue no longer pulls in `jscodeshift` 0.16 |

`pnpm ignores:check` does not read these. The range a consumer declares is in its own
`package.json`, not in the lockfile. So check the override's comment against the consumer
whenever Dependabot moves it.

### Node and pnpm

Dependabot moves neither version.

| Version | Set in | Read by |
| --- | --- | --- |
| Node | `.node-version`, a major alone | The workflows, through `node-version-file`. Vercel reads no version file, so `apps/web/package.json` repeats the major as `engines.node`, and `node-version.test.ts` fails when the two differ. pnpm warns on a machine running another major, and installs anyway |
| pnpm | `packageManager` in the root `package.json` | `pnpm/action-setup`, in `pr.yml`. pnpm also writes its own version into the first of `pnpm-lock.yaml`'s two YAML documents, with a checksum for each platform. So a bump of `packageManager` changes the lockfile too. On a machine with no cache, the first install checks every locked package against npm's registry, about 1,000 requests in a few seconds |

`pnpm versions:check` compares both pins' majors with upstream: Node with its newest LTS
line, and pnpm with its latest release. It also asks GitHub's advisory database about the
exact pnpm pinned, since a patch can carry a security fix that a comparison of majors never
sees. Node needs no such lookup, because setup-node and Vercel take the newest release of
its major on every run. It changes nothing, since taking a major is a decision, and exits 1
on a trailing major or on any advisory. `versions-freshness.yml` runs it weekly,
and GitHub emails a failed scheduled run to whoever last edited its cron.

## Vendored skills

`.claude/skills/` holds the skills below. They come from two upstreams, and nothing else here would
notice them going stale. `scripts/sync-skills.mjs` refreshes both, and its `SOURCES` names them.

| Skills | Upstream |
| --- | --- |
| The `next-*` directories | `vercel/next.js@canary`, `skills/` |
| `fondue` | `Frontify/fondue@main`, `packages/sdk/skills/` |

| Command | Does |
| --- | --- |
| `pnpm skills:check` | Report drift from either upstream. Writes nothing, and exits 1 on any |
| `pnpm skills:sync` | Write both upstreams over ours |

Which skills are vendored is read off the disk: any directory in `.claude/skills/` that
an upstream also has is synced from it, and that upstream's other skills are listed as
`not vendored`. The directory name is the whole declaration, so vendoring another is a
`mkdir` plus `pnpm skills:sync`, with no edit to the script. Each upstream has to match at
least one directory here, so an upstream that moves its skills fails the run rather than
passing as up to date.

The fondue skill names the `@frontify/fondue` version it was written against, while the
SDK it queries is whichever version `apps/web` has installed. The two drift apart on their
own, and the skill says so itself: trust what the SDK returns over what the skill says.

### The weekly workflow

`.github/workflows/skills-freshness.yml` runs the sync weekly and opens a PR on the
`chore/skills-sync` branch when either upstream has moved. Keeping copies rather than
installing Vercel's Next.js plugin is a deliberate trade: the plugin would track `canary`
on its own, but it clones a monorepo of over 2GB for a few markdown files and pins nothing.

| Trap | Detail |
| --- | --- |
| Symlinks are not directories | `readdir` reports a symlink as a symlink, so the script would silently stop covering a skill that got symlinked. It only ever sees real directories |
| Rate limit | The script makes one GitHub API call per upstream. Without a token a local run can fail on someone else's spending; `GITHUB_TOKEN` raises the budget |
| One job | It runs only our own script, which fetches upstream files as text and runs none of them. So the job that fetches can also push. Running third-party code there, such as an installer from npm, would put it next to a token that can write |
| Required check | A branch pushed with `github.token` fires no `pull_request` event, so `pr.yml` never runs on the PR. The workflow dispatches `pr.yml` on the branch, and the run shows in the Actions tab. GitHub counts a job toward a required check only for runs that some events start: `push`, `pull_request`, `pull_request_review`, `pull_request_target`, `deployment` and `deployment_status`. A dispatch is not one of them, so this `check` neither counts nor shows on the PR. Closing and reopening the PR by hand starts a run that counts |
| Scheduled runs stop | GitHub disables a cron workflow after 60 days of repo inactivity. `workflow_dispatch` restarts it |
