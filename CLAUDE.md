# wordbands — agent notes

pnpm workspace with one app. `apps/web` is the Next.js site and the hosted API.
It is a vocabulary learning tool. Every word gets a frequency band and a CEFR band, so a
learner can see the level of a word and browse the vocabulary in order.

## The spec

`SPEC.md` is what this app must do, and it says how its rules are checked. This file is how to work on
the app. If this file needs to mention a rule, it names the ID and says why the rule is what it is.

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

`SourceLang` in `src/lib/languages.ts` lists the indexed languages. In `docs/`, "the six" means those
languages without Latin, which [Latin as a source](docs/build-filters.md#latin-as-a-source) covers.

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

## Build inputs, filters and levels

CI and Vercel read the committed artifacts and never run a build. Read
[`docs/build-filters.md`](docs/build-filters.md) before you change a filter, a band threshold, a build
script or an input, and before you add a language. It also holds the known costs of Latin and of the
defining levels.

| Warning | Detail |
| --- | --- |
| A new Wiktionary extract needs `build:lexicon` first | `build:bands` reads the lexicon, not the extract |
| A rebuild of `wordbands.<code>.json` makes its defining levels stale | Emit them again in the defining-vocabulary repo |
| A list build ends by printing what it changed | Read it, and run `pnpm lists:diff` once the levels are emitted. Tell the user what looks wrong before you commit. [Checking a rebuild](docs/build-filters.md#checking-a-rebuild) says what to fix and what to leave |

## Looking up a word that the list does not spell that way

The comments in `bands.ts` and on `STAND_INS` in `languages.ts` give the reasons for each step. The
tests in `bands.test.ts` and `routes.test.ts` hold an example of each case.

| The typed word | Example | Typeahead | Enter | Rules |
| --- | --- | --- | --- | --- |
| Lacks a diacritic | `cordon` | Offers `cordón` | Finds nothing, and the error offers `cordón` | `BAND-14` |
| Has a stand-in for a letter | `strasse` | Offers `Straße` | Opens `Straße` | `BAND-18`, `BAND-20`, `BAND-21`, `BAND-23`, `FORM-7`, `FORM-8` |
| Is an inflected form | `branched` | Offers nothing for it | Opens `branch` | `FORM-1` to `FORM-6` |

**Enter treats the first two differently because** a missing diacritic is a misspelling, and a stand-in
is a spelling in use. Swiss German always writes `ss` for `ß`, and no keyboard has the French `œ`.

Typeahead offers every entry that matches without its accents. So a misspelt entry would show beside the
real word, and only the build's spell gate prevents that.

## Translating a word

`docs/translation.md` draws the order in which a lookup tries its sources. Change it with the code it
draws. The `GATE` rules say what the route does, and the comments in `src/lib/translate.ts` say why it
reads Google's answer as it does.

The card shows Google's dictionary terms before the plain translation, because the plain translation of
a single word is sometimes wrong: "acqua" → "waterfall".

| Rule | Why |
| --- | --- |
| The route refuses a request that the word card could not have made | Anyone could otherwise use it as a translation API on our quota |
| Nothing may rely on an entry being in the data cache | Vercel promises no retention |

Read [`docs/translation.md`](docs/translation.md) before you change a source of translations, the route, its
cache or the firewall rule, and when Google refuses our server. It also holds what was measured and
rejected, and how to add a language to Wiktionary's line.

## The etymology link

`ETYM-1` to `ETYM-4` are the rules. Read [`docs/etymology.md`](docs/etymology.md) before you change a
dictionary. It holds what was measured and rejected.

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
| An English sentence names a language in English | `englishName` gives that name |
| An abbreviation is expanded in the sentence (3.1.4) | Chrome puts the title of an `<abbr>` in no name at all, and neither touch nor the keyboard can reach it |

### Checks, Fondue's corrections and target size

Every control the page owns is at least 44px. Reach that with real padding, not with a pseudo-element.

Read [`docs/accessibility.md`](docs/accessibility.md) in these cases:

| Before you | It says |
| --- | --- |
| Disable a `jsx-a11y` rule | What the lint rule cannot see |
| Push a change to the markup or to a name | How `pnpm a11y:check` compares the page with its transcript |
| Upgrade Fondue, or style or wrap one of its components | What we correct in Fondue, and which Tailwind classes generate nothing |
| Make a control smaller than 44px | Which exceptions are accepted |

### Contrast and the focus ring

The colours and their reasons are in `globals.css`.

| Rule | Why |
| --- | --- |
| Text holds 7:1 (1.4.6) on every surface it is used on | Those are a panel, the page and a chip, in both themes |
| Text is never dimmed with opacity | It takes a colour that passes to one that fails |
| A border or a ring that shows a state holds 3:1 (1.4.11) | The fills of the two states are too alike |
| A colour of Fondue's is changed through its token, not through its rules | Fondue's rings all read one token, and its quiet text another. Overriding the rules would mean finding each component |

Probes on the maintainer's machine measure the rendered page. They are in `.claude/wcag-audit/`, which is
not in the repo, and the README there says what each one measures.

### Focus in the search field

The comments in `WordSearchBox.tsx` and in `Workspace.tsx` say when the field takes focus, and what is
then selected. The rule behind them: the field takes focus only if the reader is about to type. So the
open page and a switch of the source language give it focus. A swap, a clicked term and a chip do not,
because each lands on a word that the reader picked. On a phone a keyboard would then cover the card.

### The word list

The comments in `WordChips.tsx` and `BandBrowser.tsx` give the reasons. Three constants there depend on
another value, which their comments name: `GAP` on `RING`, `JUMP_STRIP` on the button's size, and
`SELECT_DEBOUNCE` on [the firewall's limit](docs/translation.md#the-rate-limit-in-front-of-it).

### The figure

`FIG-1` to `FIG-15` are the rules. The comments in `DefiningScatter.tsx` give the reasons, what was
measured and what was rejected.

### Crawlers and link previews

`layout.tsx`, `page.tsx`, `robots.ts`, `sitemap.ts` and `manifest.ts` read `lib/site.ts`.

Next merges metadata **shallowly**: a child naming `openGraph` replaces the parent's whole
object. So `page.tsx` restates the Open Graph and Twitter fields. Setting only `title` there leaves a
shared link previewing as "wordbands" while its tab says the word.

## API route params

`ROUTE-1` to `ROUTE-7` are the rules. Next decodes a route param before the handler sees it, and
Vercel's edge decodes the path once before that. So a word on Vercel needs one more `%25` layer than
it does under `next start`.

| Trap | Detail |
| --- | --- |
| A second decode in a handler | If the param still holds a literal `%`, it throws a `URIError`, and the route answers an empty 500 instead of a 404 |
| `/api/word/%` answers 500 under `next start` | The error is Next's, not ours, and every dynamic param has it. It never ships, because the edge refuses such a path first |
| No test sees any of it | The tests call the handlers directly, with params already decoded |

So settle a decode question against the deployed URL, never against `next start`. `pnpm decode:check`
does that. Against a local server it flags the rows whose two columns differ, which is expected.

## Response headers

`HEAD-1` to `HEAD-9` are the rules. `next.config.mjs` and `cdn.ts` send the headers, and their comments
give the reasons. Vercel adds HSTS (HTTP Strict Transport Security) on its own, so we do not.

**The policy names no host**, so the browser blocks a webfont, a script or a beacon from another site,
and the page shows no error. If you add such a resource, add its host to the matching directive in the
same change. Check the change against a production build, because `pnpm dev` has a looser policy.

### The CDN in front of the API and the page

[`docs/page-load.md`](docs/page-load.md) says what the page's budget covers, and how to
measure it.

| Detail | Why |
| --- | --- |
| Nothing may rely on the CDN | It keeps entries per region, and drops a rarely read one early. Every push to `main` deploys, and a deploy empties it, so a day of pushes keeps it nearly empty |
| It does not save CDN requests | A hit is still one. It saves function runs, CPU time and Google calls, which is where the Hobby quotas and the refusals are |
| The query is part of the page's key | Each link to a word is a miss once per deploy |
| `x-vercel-cache` tells a hit from a miss | The second request for a URL answers `HIT` once the CDN has kept the first |

| Known cost | Detail |
| --- | --- |
| The search field is two different inputs | The Workspace replaces the server's `<input>` with its own, so a finger that tapped it first can lose the keyboard on a phone. The text stays. This has not been tried on an iPhone |
| The stylesheets are in every HTML | `inlineCss` adds them to each answer. A repeat visit pays for that, and a first visit saves a round trip. The option is experimental, and removing it costs only that round trip |

## Before a push

`next build` rewrites the tracked `next-env.d.ts`. Check the file out again afterwards, because the
committed form is the one that `next dev` writes.

`.githooks/pre-push` needs `git config core.hooksPath .githooks` once per clone. `pr.yml` runs the same
checks on GitHub. A direct push to `main` bypasses branch protection with a warning, because the
required `check` has not run on that commit yet.

Two test files check a whole class of input rather than single cases. Extend them, and do not work
around them: `hostile-input.test.ts` for a new route or param, and `next-config.test.ts` for the
response headers.

## Confirming a deploy carried a change

**Do not grep the deployed JS chunks.** Turbopack's paths defeat the obvious pattern, so the
search reports a false negative. Ask the app instead:

| To check | Ask |
| --- | --- |
| What the artifacts hold | `/api/word/<word>?source=<code>` |
| The band counts | `/api/bands/cefr?source=<code>` |
| The markup | `pnpm a11y:check` |
| The edge | `pnpm decode:check` |
| Anything else on the page | `pnpm probe <url \| path> [step …]`. The header of `scripts/probe.mjs` lists the steps, with an example |

## Git and GitHub from here

| Trap | Detail |
| --- | --- |
| Branch protection requires a **job name** | `check`, in `pr.yml`. No other job may take the name, because GitHub counts a skipped job as a pass, and the deployed workflows skip theirs on every preview |
| The API needs `gh` | Call it with `gh api`, which is authenticated wherever `gh` is logged in. A bare `curl` is not, and GitHub then allows 60 requests an hour per IP. Poll it slowly either way |
| Merging a PR | Locally over SSH. A real `git merge --no-ff` keeps the PR head an ancestor, which is what makes GitHub close it as merged |
| A Dependabot rebase is a force-push | `git fetch` rejects it as non-fast-forward, so it needs `--force` on the refspec |
| A lockfile conflict | Never hand-merge `pnpm-lock.yaml`. Take the union of the manifests and run `pnpm install` to regenerate it |

## Dependencies and vendored skills

Read [`docs/dependencies.md`](docs/dependencies.md) before you add an exception for Dependabot, move Node or
pnpm, or touch the vendored skills.

| Rule | Why |
| --- | --- |
| A new `uses:` line in a workflow holds a commit, and its version in a comment | Without the comment, Dependabot cannot tell which release the line holds |
| The skills workflow may run only our own script | Its token can write |
| If the fondue skill and the SDK disagree, trust the SDK | The skill names the version it was written for, and the SDK is the installed one |
