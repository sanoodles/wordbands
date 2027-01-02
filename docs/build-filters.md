# Why the build filters and bands a word list as it does

`apps/web/scripts/build-bands.ts` writes one committed `wordbands.<code>.json` for each of English,
Spanish, French, German, Portuguese and Italian. This page holds what was measured for its filters,
what was rejected, and what they are known to get wrong. It also says where the CEFR bands come from.
Latin has a build of its own, `build-latin.ts`. This page holds only [its known costs](#latin-as-a-source).
The last sections cover the build's inputs and the defining levels.

| To know | Read |
| --- | --- |
| What the lists must hold | `SPEC.md`, under `FILTER` and `BAND` |
| How a filter works, and its settings | The comments in `build-bands.ts`, at the symbol that the next table names |
| How many words a filter drops | The report that `build:bands` prints, with examples |
| The inputs and the commands | `README.md` |

These terms appear throughout:

| Term | Meaning |
| --- | --- |
| Subtitles | The subtitle frequency list: SUBTLEX-US for English, OpenSubtitles for the others |
| Lemma | The base word that a form belongs to: `go` for `went` |
| Lemma list | michmech's list of which form belongs to which lemma |
| Headword | A word that has an entry of its own in a dictionary or in the lemma list. The list "heads" that word |
| Gate | A filter that applies on one side of rank 25,000 |
| Casing corpus | The Leipzig sentences that show how each word is capitalized |

## The filters

| Filter | Symbol | Rule | Why it exists |
| --- | --- | --- | --- |
| Two sources | `wordfreqFile` | `FILTER-11` | [Subtitles lack formal and technical words](#written-text) |
| Frequency floor | `MIN_COUNT`, `FLOOR_PM` | | [Rarer entries are mostly junk](#why-the-floor-stays-at-10) |
| Other spellings | `respellings` | `FILTER-15` | [One word would hold two entries](#spellings-of-another-orthography) |
| Wiktionary's inflections | `FORM_MAX_RATIO` | `FILTER-13` | The lemma list lacks some forms, such as German `komm` |
| Choice of lemma | `lemmaByUse`, `exceptions` | `FILTER-20` to `FILTER-22` | [The lemma list files some forms wrongly](#which-word-a-form-belongs-to) |
| Own entry | `lemmaOf` | `FILTER-3` | Taking the first lemma of every form would put Italian `governo` under `governare` |
| Headed forms | `foldForms` | `FILTER-23` | [German's lemma list heads many inflected forms](#german-forms-that-the-list-heads) |
| Truncated stems | `stemRepairs` | `FILTER-8` | [The lemma list heads some stems that are no word](#truncated-lemma-stems) |
| Clitics | `declitic` | `FILTER-1`, `FILTER-2` | Every pair of a verb and a pronoun makes another form, and none is a word to learn |
| Joined pronouns | `joinedVerb` | `FILTER-25` | The same, in the languages that write no hyphen. Without `hosts`, real words such as `pasarela` would merge into a verb |
| Personal names | `isName` | `FILTER-5`, `FILTER-14` | [Names are frequent in subtitles](#personal-names) |
| Names left out of the bands | `isPerson` | `FILTER-27` | [Some names stay in the list](#names-that-the-bands-do-not-show) |
| Spell gate | `spellRejects`, `spareUnless` | `FILTER-9`, `FILTER-26` | [The frequent junk is untranslated English and names](#the-spell-gate) |
| Dictionary gate | `dictGate` | `FILTER-12` | [The rare junk is misspellings and noise](#the-dictionary-gate) |
| Morphology | `makeVouchMorphology` | `FILTER-10` | [No list can hold every German compound](#morphology) |
| List end | `LIST_END` | `BAND-16` | C2 ends there |
| Display casing | `buildCasing` | `FILTER-6`, `FILTER-7` | The sources are in lowercase, and German nouns have a capital. The casing corpus and the lemma list lack many rare ones, so the spell checker decides those |

For clitics, neither the lemma list nor the rank could make the decision. The lemma list holds no
hyphenated word. And `peut-être` and `rendez-vous` rank among forms such as `avez-vous` and `dis-moi`.

## Why the floor stays at 10

`MIN_COUNT` is a count and not a rank, so it means the same in every language.

Lowering it was measured and **rejected**. German has 176,647 words with a count of 3 to 9.
The best filter found was Hunspell plus a test for the shape of a lemma:

| Question | Answer |
| --- | --- |
| How many of those words pass the filter? | 41,241 |
| How many are real words? | About three in four. A random sample of 40 held about 10 bad ones: inflected forms (`überschaubare`), invented compounds (`drachenpanzer`) and place names (`tölz`) |
| Does a stricter filter help? | No. Accepting only the stems in the `.dic` file is worse, because that file holds proper nouns such as `montesquieu` |
| Where would the new words rank? | Below every word with a higher count, so in C2 at best |

So a lower floor would add one bad word for every three good ones, and only at the end of C2.
wordfreq is the better answer. It gives such a word a second frequency, so the word
can rank as high as C1.

## Written text

`FILTER-11` is the rule. Subtitles are dialogue, so formal and technical words hardly occur in
them, however large the corpus is. Spanish has 423 million words of subtitles. Alone, they fill
7,102 of the 25,000 places in C2. Italian's fill 2,416.

A news corpus shows how much is missing. Take the real words that Leipzig's news sentences rank
between 12,001 and 25,000. The subtitles alone lack 5.5% of them in English and up to 19.5% in
Portuguese. Most of the missing words occur fewer than 10 times in the subtitles.

These alternatives were measured on 2026-11-21, outside the repo. Every source went through the
same build. The results were compared with graded lists, which give each word a level:

| Source averaged with the subtitles | Result |
| --- | --- |
| wordfreq | Taken. It was the best or nearly the best on every graded list except EFLLex |
| wordfreq alone, without the subtitles | It was the best on the two Kelly lists, which are graded by web frequency. It was worse on CEFR-J, FLELex and ELELex |
| Wikipedia's word counts, with or without Leipzig's news | They were no better on any graded list, and the files are larger |
| Leipzig's larger corpora | They were not fetched, because the download page is behind a check against bots |

The next table compares the subtitles alone with both sources. ρ is Spearman's rank correlation:
1 means that the two rankings agree completely, and 0 that they are unrelated. "Exact" is the
share of words whose band equals the graded level. A word that our list lacks counts as past C2.

| Graded list | Measure | Subtitles alone | Both sources |
| --- | --- | --- | --- |
| CEFR-J and Octanove C1/C2 (en) | ρ / exact / within one band | 0.73 / 34.7% / 79.9% | 0.74 / 35.9% / 81.5% |
| | C1 and C2 words that our list holds | 83% and 78% | 91% and 90% |
| FLELex (fr) | ρ / exact / within one band | 0.57 / 20.7% / 54.9% | 0.59 / 22.8% / 59.7% |
| | C1 and C2 words that our list holds | 80% and 75% | 96% and 95% |
| ELELex (es) | ρ / exact / within one band | 0.54 / 22.6% / 53.3% | 0.55 / 24.4% / 57.6% |
| Kelly (it) | ρ | 0.49 | 0.67 |
| Kelly (en) | ρ | 0.65 | 0.75 |
| EFLLex (en) | ρ | 0.59 | 0.56 |

EFLLex, FLELex and ELELex give a word the level of the first textbook that uses it. Kelly's
levels are groups of about 1,000 words by rank, so only its ρ is meaningful.

Someone also read 40 random words a band from the words that wordfreq adds. In
English, German and Portuguese, they held about as much junk as the subtitles do. French C1,
Italian C2 and Spanish C1 held more.

| Known cost | Detail |
| --- | --- |
| A German proper noun can rank too high | German capitalizes every noun, so capitals do not show which nouns are proper. Wiktionary also files `Bayern` as the plural of `Bayer`. So `Bayern` ranks by both sources, and too high |
| A noun used mostly in the plural shows its singular | `Windpocken` appears as `Windpocke`, and `Innereien` as `Innerei`. The lemma list does the same to the words it holds |
| wordfreq is no longer updated | The build uses version 3.1.1. Vocabulary changes slowly, so this matters little |

## The dictionary gate

Past rank 25,000, most of what the subtitles hold is not rare vocabulary. Only about 14% of it
is in the language's own lemma list. The rest is this:

| Kind of junk | Examples |
| --- | --- |
| Names of characters | `ryûji` |
| Untranslated English | `truck`, `workshop` |
| Misspellings | `gerer` for `gérer`, `règler` for `régler` |
| Errors of text recognition | `lslam`, `arrãªtez` |
| Noises | `rrr`, `shhhh` |

Neither the frequency nor the list of personal names can tell this junk from a rare word. A
dictionary can. In the subtitles, the gate drops about 80 junk words for each real one.

| Detail | Why |
| --- | --- |
| English depends on Wiktionary more than the others | English has by far the smallest lemma list, under 1MB against French's 5MB. Alone, it would drop 11,000 English words, most of them real |
| The lemma list alone drops some real words | They are 1–3% of what it drops, which is 900 to 2,700 words a language. Most are regular derivations, such as adverbs in `-mente` and nouns in `-ité`. Wiktionary brings many of them back |

## Morphology

German loses the most words at the dictionary gate, because it writes a compound as **one
word**. `Bananenbrotrezept` is ordinary German, but no list will ever hold it, because speakers
can always make another compound. The other languages write most compounds as separate or hyphenated
words, so a list can hold each part.

| Measured and rejected | Why |
| --- | --- |
| Hunspell alone in place of this step | It accepts inflected forms, because they are spelt correctly. Past the gate it would let in one bad word for every two good ones |

| Known cost | Detail |
| --- | --- |
| About 1,000 real compounds are refused | One of their parts is also a personal name that the lemma list lacks. Without that test, `carleton` would pass as `carl` + `ton` |

**Morphology is code for one language.** So is `foldForms`, which merges German's inflected
forms. Most other differences between languages are data in `LANGS`. Look at these two first
when a new language does not fit the build.

## Words that are absent on purpose

German's list ends at the 50,000th word. A rarer word is absent, even if it is ordinary German, such
as `Vergabestelle`, `polyglott` and `Strichpunkt`. This is no defect.

## Two ideas that do not work

Both were tried, and both are worse than what the build does.

| Idea | Result |
| --- | --- |
| Keep a word only if the Leipzig corpus holds it too | The corpus holds the junk and lacks real words. It has `truck` 69 times, `workshop` 93 times and the fragment `cklich` 1,257 times. It never has `Strichpunkt` or `Semikolon` |
| Choose the lemma that shares the longest beginning with the form | It is worse than `lemmaOf`. It sends `worse` to `wrong`, `aale` to `aalen` and `acciones` to `accionar` |

## The spell gate

The first 25,000 words hold a different kind of junk, so they need a different judge.

German was measured on both sides of rank 25,000:

| | The first 25,000 words | Past rank 25,000 |
| --- | --- | --- |
| What the junk is | Untranslated English, and names that the name filter spares | Errors of text recognition, names of characters, misspellings |
| How often the spell checker is right to refuse a word | **About 89%** | About 16% |
| So the judge is | The spell checker | The lemma list |

Past rank 25,000, a spell checker lacks many real words: colloquial verbs, diminutives and
compounds that make a word stronger. It refuses `Jungfernfahrt`, `blitzsauber`, `Spätzchen` and
`grabschen`, for example. So it never judges a word alone there. Among the first 25,000 German
words it correctly removes `elizabeth`, `janet`, `night` and `squad`.

| Known cost | Detail |
| --- | --- |
| It cannot remove names | The Portuguese dictionaries hold `john`, `jack` and `michael`. So those three stay in the list |
| In German, about 11% of what it drops are real words | `Viech` and `Nobelpreisträger` are two that the dictionary lacks |

### What it drops in each language

Each language was measured the same way. Someone read about 20 random dropped words from each
CEFR band. The words must be random: a sample taken at even steps looked almost perfect where a
random one was 85–90% right.

| | en | es | fr | de | pt | it |
| --- | --- | --- | --- | --- | --- | --- |
| Share that is junk | 85% | 92% | 94% | 89% | 85% | 97% |

In every language, most of the junk is untranslated English and personal names that the name
filter spared. The languages differ in the rest:

| Language | Other junk it drops | Real words it drops |
| --- | --- | --- |
| en | Pieces of contractions: `didn`, `doesn`, `isn`, `wouldn`, `hasn` | Abbreviations such as `tv` |
| es | Spellings without the accent: `aqui`, `asi`, `estan`, `habia` | Diminutives (`amiguito`, `bolsitas`), and loanwords that are also English (`glaucoma`, `surf`) |
| fr | Spellings without the accent: `ca`, `plait`, `ecoutez`, `etais` | Spellings of the 1990 reform, which our dictionary refuses: `diner`, `entrainement`, `traitres` |
| pt | Portugal's spellings from before the 1990 agreement: `exactamente`, `acção`, `directo`, `correcto`, `acto` | A word loses its entry if the sources write only its old spelling. The common words hold an entry under the new one: `exatamente`, `ação`, `direto`, `correto`, `ato` |
| it | Spellings without the accent: `perche`, `piu`, `gia`, `citta`, `realta`, `verita` | Almost none |

| Measured and rejected | Why |
| --- | --- |
| Adding the Spanish dictionaries `es_MX`, `es_AR` and `es_CO` to `es_ES` | They rescue 218 words, and about ten of those are Spanish, such as `tenés` and `papi`. The rest are names, such as `lincoln`, and misspellings, such as `corazon` |
| `spareUnless` in the other languages | The words that both the lemma list and Wiktionary head are mostly foreign words there, such as French `stone`. In Portuguese, many are the old spelling, such as `acção` |
| Asking the checker about the spelling in capitals too | It would keep real abbreviations: `tv`, `gps`, `dvd`, `OTAN`, `IVA`. But it would also keep French `ok` and `ca`, and German's old `bewußt` and `anschluß`, because the capital of `ß` is `SS` |

## Which word a form belongs to

michmech's lemma list has two faults that `FILTER-3` does not fix:

| Fault | Examples | Rule that fixes it |
| --- | --- | --- |
| It files one form under several words, in alphabetical order | Italian `detto` is under `dettare` before `dire` | `FILTER-20` |
| It lacks many invariable words, and files them only as forms of another word | Spanish `para` is under `parar`, and `cinco` under `cincar`. French `dans` is under `dan` | `FILTER-21` |

Without the two rules, both faults put rare verbs in A1.

The rules were scored on 2026-12-31 against the Universal Dependencies treebanks, which are
texts where people marked the lemma of every word. The test used the 5,000 most frequent forms of
the subtitles. It left out pronouns, determiners and auxiliaries, because the treebanks have
their own conventions for those. Each figure is the share of uses filed under the treebank's
lemma:

| | es | fr | pt | it |
| --- | --- | --- | --- | --- |
| The first lemma of the list | 91.6% | 91.1% | 90.8% | 93.5% |
| Both rules and the exceptions | 95.7% | 95.7% | 96.6% | 96.6% |

| Detail | Why |
| --- | --- |
| `FILTER-20` compares how often each lemma's own spelling is written, before any merge | After a merge, a verb also has the counts of all its forms, so it wins too often. That comparison was measured and is worse: it sends `traiciones` to `traicionar`, and French `rafles` to `rafler`. It loses about two words for every one that it fixes |
| The rules need `exceptions` (`FILTER-22`) | Italian `fa` is also an adverb, "ago", and Spanish `he` is one too, but nearly every use is the verb. The exceptions also hold common words that neither source files rightly, such as French `cela`, which the list puts under `celer` |
| The exceptions were chosen by hand | The candidates were common words that Wiktionary heads and the lemma list does not, and that are written more often than the word they merged into |

After a change here, read the words that moved. The scores alone are not enough: they did not
show that French `nous` had gone to `le`.

| Measured and rejected | Why |
| --- | --- |
| `FILTER-20` in German | It fixed 2 common forms and broke 22, because the list heads `kleine` and `neue` as well as `klein` and `neu` |
| `FILTER-21` in English | It fixed 5 forms and broke 28. Wiktionary files `came` as a preposition and `days` as an adverb |

| Known cost | Detail |
| --- | --- |
| Most pronouns still merge | Spanish `usted` counts for `tú`, German `sie` and `du` for `ich`, and French `je` for `il`. A lookup of `usted` therefore opens `tú`. French `nous` and `vous` are exceptions, because `FILTER-20` would send them to `le` |
| Feminine nouns still merge | Spanish `señora` counts for `señor`, and French `amie` for `ami`. The lemma lists file them that way |
| English adjectives in `-ing` and `-ed` still merge | `interesting` counts for `interest` |
| Some participles merge into another participle and not into the verb | Italian `finita` counts for `finito`, which the list heads as well as `finire` |

### Lemma accuracy

`lemma-accuracy.test.ts` opens the most common forms of a language and compares each entry with the
treebank's lemma (`FILTER-24`). `pnpm lemmas:report` prints the differences.

| Detail | Why |
| --- | --- |
| It is a guard against a loss, and not a score to raise | Many differences are conventions, or a form with an entry beside its base word. Fixing those by hand adds an exception for each, in every language |
| Add an exception only if a common form opens an unrelated word | Spanish `nos` opened `no` |
| Pronouns and articles are left out | Treebanks file them by conventions of their own. So the test would not notice a case like `nos` |
| Italian is missing | The treebank that was scored, ISDT, is under CC BY-NC-SA 3.0, which does not fit a public repo (read on 2027-01-01) |
| Latin is missing | Nobody has looked for a treebank whose license fits |

### German forms that the list heads

michmech heads `gesagt`, `kleinere` and `versuchte` as well as `sagen`, `klein` and `versuchen`.
Under `FILTER-3` alone, about 7,000 inflected forms would hold an entry in German's list. That is
about one word in seven from B1 to C2. `FILTER-23` merges such a form into its base word.

It was scored on 2027-01-01 with the same treebank test. The exceptions are counted too:

| German | Without the rule | With the rule |
| --- | --- | --- |
| Share of uses filed rightly | 94.4% | 97.0% |
| Share of the common forms filed rightly | 86.2% | 93.1% |

| Known cost | Detail |
| --- | --- |
| A form with two likely base words keeps its entry | `besuchte` is a form of `besuchen` and of `besucht`. The common forms of this kind are exceptions |
| A participle that Wiktionary heads keeps its entry | `gemacht` and `verletzt` |

## Truncated lemma stems

michmech heads some German determiners and adjectives as a stem that is not a word, such as `jed` for
`jede` and `jeder`. It also files some words alone under a headword that is not a word, such as French
`aujourd'hui` under `aujourd'huie`. Without `FILTER-8`, the spell gate would drop the headword, and with
it the counts of a word that the subtitles hold over 100,000 times.

| Measured and rejected | Why |
| --- | --- |
| Finding the stems by the casing corpus alone | German adjectives nearly always have an ending, so a real word such as `afrikanisch` occurs twice in a million sentences, and `jed` three times. The rule would replace `afrikanisch` with `afrikanischen` |
| Repairing every headword with a single form | It made about 470 repairs in the six languages, and many replaced a real singular with its plural |
| Repairing each such headword only if its form does not start with it | It still replaced misspelt headwords with plurals whose singular is in the list, such as Italian `servizi` and Spanish `guiones` |

| Known cost | Detail |
| --- | --- |
| The new entry is the most frequent form, which may not be the base form | `jed` becomes `jeder`, but `ander` becomes `anderen`. Both are real words |
| A headword stays if some of its forms do not start with it | The list files both `Dach` and the past tense of `denken` under `dachen`. Nothing in the list separates the two. The spell gate drops `dachen` instead |

## Spellings of another orthography

| Language | Why both spellings occur | What would happen without `FILTER-15` |
| --- | --- | --- |
| German | Switzerland writes `ss` for every `ß`. Before 1996, German wrote `ß` in some words that now have `ss` | `Grossvater` would hold an entry beside `Großvater`, and `bewußt` beside `bewusst`. `strasse` would count for `Strass`, a rhinestone |
| French | No keyboard has `œ` | `coeur` would hold an entry beside `cœur`, and so would about 40 other words |

German has the limit `rarer` and French does not:

| Language | What was measured |
| --- | --- |
| German | The subtitles write the name `Russ` nearly five times as often as `Ruß`, soot. Without the limit, `Ruß` would rise about 12,000 places |
| French | The subtitles write `belle-soeur` more often than `belle-sœur`. With the limit, the spell gate would drop `belle-soeur` with its counts, and `belle-sœur` would fall about 3,000 places |

| Measured and rejected | Why |
| --- | --- |
| The pair `ae` and `æ` in French | French writes `supernovae`, `personae` and `ex aequo`, but the checker accepts only `æ`. The pair also changed `ae` itself and the name `Laetitia` |

| Known cost | Detail |
| --- | --- |
| A street name can move to a Swiss spelling | The checker refuses `Müllerstraße`. It accepts `Müllerstrasse`, which it reads as `Müllers` and `Trasse`, a route. This does not reach the list, because the dictionary gate drops each such name |
| A word that only Swiss sources write can still be absent | `großherzoglich` and `Korngröße` receive the Swiss counts. They rank past 25,000, and no source vouches for them there |
| `russes` counts for `Ruß` | It may also be the name `Russ`, or a French word. It lifts `Ruß` about 600 places |

## Personal names

Names such as `Ahmed`, `Moretti` and `Kendra` are frequent in subtitles, but they are not
vocabulary. No single test can find them, so `isName` needs four to agree:

| Test | Words that the test spares |
| --- | --- |
| The word is in `names.txt`, the list of personal names | Every word that is not a name |
| The language's lemma list lacks it | Surnames that are also words: `Koch`, `Berg` |
| It is mostly capitalized in the middle of a sentence | Common short words that are also names: `in`, `von`, `man` |
| It rarely follows a determiner, such as `the` or `der` | Ordinary nouns that the lemma list lacks: `Kuss`, `Fass`, `Geduld`, `Sheriff` |

Countries need an exemption of their own. The list of names holds `england`, `france` and `españa`, and
English writes `France` without an article, so the determiner test cannot spare it.

| Known cost | Detail |
| --- | --- |
| A city that is also a person's name is dropped | `Jackson`, for example. Nothing in its entry says which meaning a list has |
| Portuguese has no list of places | Its Wiktionary files names as ordinary nouns, so it does not separate them. The determiner test already spares the countries |

### Names that the bands do not show

`isPerson` marks the names that the filter above spared. They stay in the list, because a reader may
look one up, and because removing them would move every rank below.

| Measured and rejected | Why |
| --- | --- |
| Every word with a capital | It would hide `Monday`, `France` and `Spanish` |
| Every name in `names.txt` | The file holds `April`, `Sydney` and `England`, and lacks many given names |
| Any name that Wiktionary files as a person's | Most cities and months are also someone's name. So the first sense of the entry decides |
| Surnames that are also words | It would hide `Knight`, `Potter` and `Valley` |

Some names still show. Most are also words, such as English `Ray`, or are missing from Wiktionary. A
few places are hidden, such as `Houston`, because Wiktionary lists the surname first.

## CEFR bands

**No language has CEFR levels of its own.** The thresholds come from one English measurement, and
the other languages reuse them:

| Part | Where it comes from |
| --- | --- |
| A1 to B2 | The CEFR-J Wordlist, which is English. The median ranks of its levels are about 635, 2,275, 4,692 and 8,394. Nobody recorded which version was used |
| C1 and C2 | No source. CEFR-J stops at B2, so these two limits continue the trend of the others |
| The CEFR itself | It has no word list. The framework describes what a learner can do. Every CEFR word list is someone else's work, so no list is the correct answer |

### How well the bands fit

**Better thresholds would gain little.** An early version of the English list was compared with the
CEFR-J Wordlist 1.5 and the Octanove C1/C2 profile 1.0 (`openlanguageprofiles/olp-en-cefrj`). Fitting
all five thresholds to those levels put about five more words in a hundred in the right band, and left
very few words in A2 and C1. So what limits the fit is how well frequency predicts a level.

["Written text"](#written-text) holds how well today's two sources fit the same levels. This is the
median rank of each level's words, measured on 2026-11-21:

| A1 | A2 | B1 | B2 | C1 | C2 |
| --- | --- | --- | --- | --- | --- |
| 779 | 2,030 | 3,723 | 6,687 | 11,517 | 17,751 |

Octanove's C2 words have a median rank inside our C1. The ends of our C1 and C2 have no source,
so moving them is a separate decision.

### Comparing two languages

Be careful when you compare the bands of two languages. A word and its translation can have
similar ranks on two sides of a threshold: English `green` can be just inside A1, and Spanish `verde`
just past it, in A2. The tooltip shows the rank, so a reader can see how small the difference is.

## Build inputs

[README.md](../README.md#rebuild-the-data) lists the inputs, where each one comes from, and the commands.
CI and Vercel read the committed artifacts and never run a build.

| Warning | Detail |
| --- | --- |
| A new Wiktionary extract needs `build:lexicon` first | `build:bands` reads the lexicon, not the extract |
| Nobody recorded which Leipzig corpus each casing file came from | A rebuild from another corpus moves display casing and the name filter, with nothing in the repo to compare against. All six files hold 1M sentences. The years those sentences mention suggest `deu_news_2022_1M` and five 2023 siblings. Write the download name here when next replacing one |

| Open licence question | Why it arises |
| --- | --- |
| Is the committed artifact a derived work of the Hunspell dictionaries? | They are the one input under the GPL (GNU General Public License) |
| Must the committed ranking be share-alike? | wordfreq's data is under CC BY-SA 4.0. Its terms also ask for three credits, which `CREDIT-6` holds |

To add a language:

| Step | Do |
| --- | --- |
| 1 | Put its inputs in `data/inputs/` |
| 2 | Add it to `LANGS` in `build-lexicon.ts`, and run `build:lexicon <code>` |
| 3 | Add an entry to `LANGS` in `build-bands.ts`, and run `build:bands <code>` |
| 4 | Add it to `SOURCE_LANGS` in `languages.ts`. `pnpm typecheck` then names every table that lacks it |
| 5 | Emit its defining levels in the defining-vocabulary repo, and add them to the digest test in `artifacts.test.ts` |

## Latin as a source

`BAND-22`, `BAND-23`, `FILTER-16` to `FILTER-19`, `CREDIT-7`, `WIKT-8` and `WIKT-9` are the rules.
The comments in `build-latin.ts` give the reasons for the list. [`translation.md`](translation.md#from-latin) says why the card
shows definitions and not Google's translation.

| Known cost | Detail |
| --- | --- |
| The list mixes periods | LatinISE runs from antiquity to modern times and holds much Christian Latin, so `deus` ranks high |
| A participle or a plural folds into its base word | `maiores` opens `maior`. Wiktionary's choice of headword decides, so `epistula` opens `epistola` |
| A form of two words opens only one of them | It is the word that the corpus means more often |

## Checking a rebuild

`build:bands` and `build:latin` end with a comparison of the new list and the committed one, and with
a random sample of the list. Read both before the commit, because the tests hold only a few examples
of each rule. `pnpm lists:diff` prints them again. Once the defining levels are built, it also prints
the frequent words that the dictionary does not define, because many of those are faults.

| What is wrong | Do |
| --- | --- |
| A whole class of words, and one rule fixes it | Add the rule |
| A common form opens an unrelated word | Add one exception |
| Anything else | Leave it. A list of hand fixes has to be kept up for every language |

## Defining levels

`BAND-11` to `BAND-13`, `BAND-15` and `BAND-17` are the rules. The levels are not built here. The
defining-vocabulary repo builds them from each language's own Wiktionary and writes
`data/defining.<code>.json`. After a rebuild of `wordbands.<code>.json`, emit them again there.

| Known cost | Detail |
| --- | --- |
| Many inflected forms have no level | The Spanish and Italian lists hold many entries that Wiktionary files only as forms of another word, such as `cállate`. The Portuguese list holds some. No definition uses them. The fix belongs to the merge, not to the levels. In German, `FILTER-23` is that fix |
| D1 repeats the merge's mistakes | German `ich` takes the uses of `du`, `sie`, `er`, `es`, `wir` and `ihr`. The fix belongs to the merge here too |
| English's rows are crowded on a phone held sideways | In the full-screen figure at 740×340, the row labels touch until one zoom step. They never overlap, and only that view crowds them |
