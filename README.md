# wordbands

wordbands is a vocabulary learning tool. It shows **which words to learn first** in English, Spanish,
French, German, Portuguese, Italian or Latin. Pick the language that you study. You can then look a
word up to see its band, or browse all the words in order.

There are three ways to sort the words into bands:

| View | What a band tells you |
| --- | --- |
| CEFR | The level at which to learn the word, from A1 to C2 |
| Frequency | How common the word is |
| Defining | How much a dictionary needs the word to define other words. This is not a scale of difficulty. Latin does not have this view |

## How it works

The words that you meet most often are the ones to learn first. So word frequency decides the order.
We also measured how well a word's place in a dictionary's definitions predicts the learning order.
Frequency predicts it far better.

Latin has sources and filters of its own. The next three sections are about the other six languages.

### Frequency

A word's frequency is the mean of its frequencies in two sources:

| Source | Used for | What it holds |
| --- | --- | --- |
| [SUBTLEX-US](https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus) (Brysbaert & New, 2009) | English | Subtitles |
| [FrequencyWords](https://github.com/hermitdave/FrequencyWords) | The other five | Subtitles, from OpenSubtitles |
| [wordfreq](https://github.com/rspeer/wordfreq) (Speer, 2022) | All six | Wikipedia, subtitles, news, books, web text and social media |

Subtitles alone hold too few formal and technical words to fill C1 and C2, so each language also
needs wordfreq.

The build merges the forms of a word into its base word, so `went` counts for `go`. A
[lemmatization list](https://github.com/michmech/lemmatization-lists) for each language says which
form belongs to which word.

The build also filters out junk, such as names of characters and misspellings. For this it uses spell
checkers, a [list of names](https://github.com/smashew/NameDatabases) and the
[Leipzig Corpora](https://wortschatz.uni-leipzig.de/en/download).
[docs/build-filters.md](docs/build-filters.md) says why each filter exists, and what was measured.

A test checks the most common forms against [Universal Dependencies](https://universaldependencies.org/)
treebanks, where people marked the base word. `apps/web/data/lemma-reference.json` names each treebank and
its license.

### CEFR levels

A word's CEFR level comes from its frequency rank. Every language uses the same ranks:

| Level | Where its last rank comes from |
| --- | --- |
| A1 to B2 | The [CEFR-J Wordlist](https://www.cefr-j.org/) (Tono, Tokyo University of Foreign Studies), which is English |
| C1 and C2 | No source. CEFR-J stops at B2, so each of these two bands ends at about twice the rank of the one before |

So the levels are an estimate. They are roughest for the languages other than English, because none of
them has a CEFR source of its own here.

### Defining levels

The levels are computed from each language's own Wiktionary:
[English](https://en.wiktionary.org/), [Spanish](https://es.wiktionary.org/),
[French](https://fr.wiktionary.org/), [German](https://de.wiktionary.org/),
[Portuguese](https://pt.wiktionary.org/) and [Italian](https://it.wiktionary.org/). Their text is
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and
[Wiktextract](https://kaikki.org/) (Ylonen, 2022) extracts it.

The method follows these works:

| Step or idea | Work |
| --- | --- |
| The definitions are read as a graph that links each word to the words that define it | [Blondin Massé et al. (2008)](https://aclanthology.org/W08-2003/) and [Vincent-Lamarre et al. (2016)](https://doi.org/10.1111/tops.12211) |
| The levels come from the k-core decomposition of that graph. It removes the least connected words first, round by round | [Seidman (1983)](https://doi.org/10.1016/0378-8733(83)90028-X) |
| A dictionary can define all its words with a small, fixed set of words | West & Endicott (1935) and the *Longman Dictionary of Contemporary English* (1978) |

### Latin

The frequencies come from the [LatinISE corpus](http://hdl.handle.net/11372/LRT-6140), and the words and
their definitions from the English Wiktionary.

### Translations

Translations come from [Google Translate](https://translate.google.com/) and from Wiktionary's
translation tables. [docs/translation.md](docs/translation.md) draws the order in which they are tried.

## Layout

The repo holds one Next.js app.

| Path | What it holds |
| --- | --- |
| `apps/web` | The website and its API |
| `apps/web/src/lib/languages.ts` | The languages that you can study, and their details |
| `apps/web/scripts/build-bands.ts` | The script that builds the word list of every language except Latin |
| `apps/web/data/wordbands.<code>.json` | The committed word list of each language, with its bands |
| `SPEC.md` | What the app must do. Each rule has an ID that its tests name |
| `CLAUDE.md` | How to work on the app. It holds what most tasks need |
| `docs/` | Why the app is built as it is, one file per topic, with what was measured and rejected |

## Develop

```sh
pnpm install
git config core.hooksPath .githooks   # once per clone, see below
pnpm dev         # http://localhost:3000
pnpm test        # run the tests
pnpm typecheck   # check the types
```

A push to `main` deploys the site. So Git first runs the checks in `.githooks/pre-push`, if you gave the
`git config` command above. `git push --no-verify` skips them.

[docs/page-load.md](docs/page-load.md) explains the page's budget on a phone, and how to measure it
with `pnpm load:check`.

## Rebuild the data

The word lists and the other data files in `apps/web/data/` are committed, so you need not build them
to run the app. To rebuild them, first put these inputs in `apps/web/data/inputs/`. In the table, "all"
means every language except Latin:

| Input | Languages | Source |
| --- | --- | --- |
| `subtlex.csv` | en | SUBTLEX-US |
| `freq-<code>.txt` | es fr de pt it | `hermitdave/FrequencyWords`, the 2018 list. Take `<code>_full.txt`, not `<code>_50k.txt`, because the build makes its own cut |
| `wordfreq-<code>.msgpack.gz` | all | wordfreq 3.1.1's `large_<code>.msgpack.gz`, from `wordfreq/data/` in its PyPI wheel. `pip download wordfreq==3.1.1 --no-deps` fetches all six |
| `lemma-<code>.txt` | all | `michmech/lemmatization-lists` |
| `casing-<code>.txt` | all | A Leipzig Corpora *sentences* file, from `downloads.wortschatz-leipzig.de` |
| `names.txt` | shared | `smashew/NameDatabases`, one name a line |
| `<base>.dic` and `<base>.aff` | all | `LibreOffice/dictionaries`. `spellDict` in the `LANGS` table of `build-bands.ts` names each file, and a comment there names its directory |
| `wiktextract-<code>.jsonl.gz` | all | kaikki.org's extract of the language's own Wiktionary. The six are about 2GB. The defining-vocabulary repo reads the same files, so a symlink to them works |
| `wiktextract-la.jsonl.gz` | Latin | `kaikki.org-dictionary-Latin.jsonl.gz`, from https://kaikki.org/dictionary/Latin/ |
| `ud-<code>-<part>.conllu` | en es fr de pt | The `train`, `dev` and `test` files, at tag `r2.19`, of the treebanks that `build-lemma-reference.ts` names, from `github.com/UniversalDependencies`. Only `build:lemma-reference` reads them |
| `latinise-6.txt` | Latin, as a source and as a target | The LatinISE corpus, version 6: `latin14.txt` at http://hdl.handle.net/11372/LRT-6140. Do not take version 4, whose license is non-commercial |

`build:bands` also runs `hunspell`, so install that program. Then run:

```sh
pnpm --filter @wordbands/web build:lexicon      # Wiktionary's words, which build:bands reads
pnpm --filter @wordbands/web build:bands        # every language except Latin
pnpm --filter @wordbands/web build:bands es     # one language
pnpm --filter @wordbands/web build:latin        # Latin's words, forms and definitions
pnpm --filter @wordbands/web build:wiktionary   # Wiktionary's translations
```

Another repo, defining-vocabulary, builds the defining levels. Its files hold one level per word of a
list, in the list's order. So after you rebuild a list, build its levels again there.

A list build ends by printing what it changed. Read that before you commit.

## License

MIT
