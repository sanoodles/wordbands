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

Latin has sources and filters of its own. The next four sections are about the other six languages.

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

### CEFR levels

A word's CEFR level comes from its frequency rank. Every language uses the same ranks:

| Level | Where its last rank comes from |
| --- | --- |
| A1 to B2 | The [CEFR-J Wordlist](https://www.cefr-j.org/) (Tono, Tokyo University of Foreign Studies), which is English |
| C1 and C2 | No source. CEFR-J stops at B2, so each of these two bands ends at about twice the rank of the one before |

So the levels are an estimate. They are roughest for the languages other than English, because none of
them has a CEFR source of its own here.

### Filters

Rare words in subtitles are mostly junk: names of characters, untranslated English and misspellings.
Past rank 25,000, only about one word in seven is in the lemmatization list. So the build filters the
words:

| Filter | What it does |
| --- | --- |
| The 25,000 most frequent words | A spell checker removes the words that it refuses. Most are untranslated English and names |
| Words past rank 25,000 | A word stays if the lemmatization list holds it. It also stays if both the language's own Wiktionary and the spell checker accept it. German also keeps words that it builds from known words |
| Personal names | A word goes only if four tests agree that it is a name. They check whether it is in a [list of names](https://github.com/smashew/NameDatabases), whether the lemmatization list lacks it, whether it mostly has a capital, and whether it rarely follows a word such as `the` |
| Capitals | A word has a capital if it mostly has one in the middle of a sentence. The sentences come from the [Leipzig Corpora](https://wortschatz.uni-leipzig.de/en/download). So German `Wasser` has one, and Spanish `lunes` does not |
| End of the list | No list goes past rank 50,000, where C2 ends. Each language keeps 40,000 to 50,000 words |

[docs/build-filters.md](docs/build-filters.md) says why each filter exists, and what was measured.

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

Latin's list has 12,000 words, so it ends at B2. The frequencies come from the
[LatinISE corpus](http://hdl.handle.net/11372/LRT-6140). The words and their definitions come from the
English Wiktionary. The word card shows those definitions, and no translation.

### Translations

For the other languages, the word card translates the word into a language that the reader picks:

| Source | When it shows |
| --- | --- |
| [Google Translate](https://translate.google.com/), through its public `gtx` endpoint | For every word, if Google answers |
| Wiktionary's translation tables, between two of Spanish, German, French, Italian and Portuguese | If they add a word to Google's line |
| Wiktionary's translation tables, between English and one of those five, or into Latin | Only if Google has nothing |

[docs/translation.md](docs/translation.md) draws the order in which the sources are tried.

Google is the only outside service that the server calls while it runs. All the other data is in
files that are built beforehand and committed.

## Layout

The repo holds one Next.js app.

| Path | What it holds |
| --- | --- |
| `apps/web` | The website and its API |
| `apps/web/src/lib/languages.ts` | The languages that you can study, and their details |
| `apps/web/scripts/build-bands.ts` | The script that builds the word list of every language except Latin |
| `apps/web/data/wordbands.<code>.json` | The committed word list of each language, with its bands |
| `SPEC.md` | What the app must do. Each rule has an ID that its tests name |
| `CLAUDE.md` | How to work on the app, and why it is built as it is |

## Develop

```sh
pnpm install
git config core.hooksPath .githooks   # once per clone, see below
pnpm dev         # http://localhost:3000
pnpm test        # run the tests
pnpm typecheck   # check the types
```

A push to `main` deploys the site. So `.githooks/pre-push` first checks the spec, the Dependabot
ignores, the lint, the types and the tests. Git runs this hook only after the `git config` command
above. `git push --no-verify` skips the hook.

[docs/page-load.md](docs/page-load.md) explains how the page loads on a phone, and how to measure it
with `pnpm load:check`.

## Rebuild the data

The word lists and the other data files in `apps/web/data/` are committed, so you need not build them
to run the app. To rebuild them, first put these inputs in that directory. Git ignores the inputs. In
the table, "all" means every language except Latin:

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

> **Warning:** do not run `pnpm build` while `pnpm dev` runs. Both write to `apps/web/.next`, so the
> build breaks the running server, and its API routes start to answer 500. To check a production
> build, run `pnpm --filter @wordbands/web build:check`. It writes to `.next-build`.

## License

MIT
