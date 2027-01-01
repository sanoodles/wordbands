# How the build filters and bands a word list

`apps/web/scripts/build-bands.ts` runs on a developer's machine. It writes one committed
`wordbands.<code>.json` for each of English, Spanish, French, German, Portuguese and Italian.
This page explains each filter of that build, what was measured, and what was rejected. It also
explains where the CEFR bands come from. Latin has a build of its own, `build-latin.ts`, which
this page does not cover.

`SPEC.md` holds the rules, under `FILTER` and `BAND`. `README.md` lists the build's inputs and
its commands. The build prints how many words each filter drops, with examples.

These terms appear throughout:

| Term | Meaning |
| --- | --- |
| Subtitles | The subtitle frequency list: SUBTLEX-US for English, OpenSubtitles for the others |
| Written source | wordfreq's frequency list. It covers web text, news, books and Wikipedia, and subtitles too |
| Lemma | The base word that a form belongs to: `go` for `went` |
| Lemma list | michmech's list of which form belongs to which lemma |
| Headword | A word that has an entry of its own in a dictionary or in the lemma list. The list "heads" that word |
| Gate | A filter that applies on one side of rank 25,000 |
| Casing corpus | The Leipzig sentences that show how each word is capitalized |

## The filters

| Filter | Setting in the code | Rule | What it does |
| --- | --- | --- | --- |
| Two sources | `WRITTEN`, `FLOOR_PM` | `FILTER-11` | A word ranks by the mean of its frequency in the subtitles and in the written source. See "Written text" |
| Frequency floor | `minCount`, `FLOOR_PM` | | It drops a word whose mean is under 0.01 per million, which is where wordfreq's lists end. A word that ranks by the subtitles alone must also occur 10 times there. English has no such minimum, because its subtitle list gives frequencies per million and not counts. See "Why the floor stays at 10" |
| Proper nouns, abbreviations, hyphens | `WEB_TOKENS` | `FILTER-11` | These words rank by the subtitles alone. A word counts as a proper noun or an abbreviation if Wiktionary files it as one. Outside German, a word is also a proper noun if it is capitalized in 90% of its uses, or if the spell checker accepts only its capitalized spelling |
| Wiktionary's inflections | `FORM_MAX_RATIO` | `FILTER-13` | It merges a form that the lemma list lacks into the one lemma Wiktionary gives. German `komm` joins `kommen`, and Spanish `quédate` joins `quedarse` |
| Clitics | `clitics`, `mesoEndings`, `cliticExceptions` | `FILTER-1`, `FILTER-2` | It removes a pronoun hyphenated onto a verb, and adds the frequency to the verb. It merges about 50,000 forms in Portuguese and 13,000 in French. See "Clitics" |
| Own entry | | `FILTER-3` | A form that the lemma list heads keeps its own entry. The list is alphabetical, so taking the first lemma of each form would put Italian `governo` under `governare` and French `tu` under `il`. It would delete over 100 of the 1,000 most frequent words in each language |
| Choice of lemma | `lemmaByUse` | `FILTER-20`, `FILTER-21` | It applies to Spanish, French, Portuguese and Italian. A form of several words counts for the word that is written most. An invariable word keeps its own entry. See "Which word a form belongs to" |
| Exceptions | `exceptions` | `FILTER-22` | It applies to every language. Each listed form goes to the word that nearly every use means, or keeps its own entry. See "Which word a form belongs to" |
| Headed forms | `foldForms`, `FOLD_MIN_RATIO`, `FORM_MAX_RATIO` | `FILTER-23` | It applies to German only. An inflected form that the lemma list heads merges into its base word. See "German forms that the list heads" |
| Dictionary gate | `dictGate` | `FILTER-12` | Past rank 25,000, a word stays if the lemma list holds it, or if both Wiktionary and the spell checker accept it. In the subtitles, this drops about 80 junk words for each real one. See "The dictionary gate" |
| Morphology | `morphology` | `FILTER-10` | It applies to German only. Past rank 25,000, a word also stays if it is built from known words by German's own rules. See "Morphology" |
| Spell gate | `spellDict` | `FILTER-9` | Among the first 25,000 words, it drops those that the spell checker refuses. That is about 1,000 words in English and 4,000 to 6,000 in the others. See "The spell gate" |
| List end | `LIST_END` | `BAND-16` | Every list ends at rank 50,000, where C2 ends. German's compounds would otherwise run past 190,000 |
| Other spellings | `respell` | `FILTER-15` | It adds the counts of a spelling that the spell checker refuses to the spelling that it accepts. Swiss `strasse` joins `Straße`, and `coeur` joins `cœur`. See "Spellings of another orthography" |
| Truncated stems | `spellDict`, `STEM_MIN_FORM` | `FILTER-8` | It replaces a headword that is not a word with a form that is. `jed` becomes `jeder`, and `aujourd'huie` becomes `aujourd'hui`. It repairs about 50 headwords in German and 3 to 20 in the others. See "Truncated lemma stems" |
| Personal names | `determiners`, `NAME_RANK_FLOOR` | `FILTER-5`, `FILTER-14` | It drops a word that meets all four tests of "Personal names", unless the word is also a place. That is about 1,000 to 4,000 words a language |
| Display casing | `casingFile` | `FILTER-6`, `FILTER-7` | It stores each word with the capitalization it mostly has in the middle of a sentence. See "Display casing" |
| Two casings of one word | | | If both casings are in use, it keeps both under `variants`, the more frequent first: `"essen" -> ["Essen","essen"]`. `getWord` returns them as `forms` |

## Why the floor stays at 10

`minCount` drops a word that occurs fewer than 10 times in the subtitles. Below 10, most
entries are typing errors and other junk. The setting is a count and not a rank, so it means
the same in every language.

Lowering it was measured and **rejected**. German has 176,647 words with a count of 3 to 9.
The best filter found was Hunspell plus a test for the shape of a lemma:

| Question | Answer |
| --- | --- |
| How many of those words pass the filter? | 41,241 |
| How many are real words? | About three in four. A random sample of 40 held about 10 bad ones: inflected forms (`überschaubare`), invented compounds (`drachenpanzer`) and place names (`tölz`) |
| Does a stricter filter help? | No. Accepting only the stems in the `.dic` file is worse, because that file holds proper nouns such as `montesquieu` |
| Where would the new words rank? | Below every word with a higher count, so in C2 at best |

So a lower floor would add one bad word for every three good ones, and only at the end of C2.
The written source is the better answer. It gives such a word a second frequency, so the word
can rank as high as C1.

## Written text

`FILTER-11` is the rule. Subtitles are dialogue, so formal and technical words hardly occur in
them, however large the corpus is. Spanish has 423 million words of subtitles. Alone, they fill
7,102 of the 25,000 places in C2. Italian's fill 2,416.

A news corpus shows how much is missing. Take the real words that Leipzig's news sentences rank
between 12,001 and 25,000. The subtitles alone lack 5.5% of them in English and up to 19.5% in
Portuguese. Most of the missing words occur fewer than 10 times in the subtitles.

So each word ranks by the mean of two frequencies per million, one from the subtitles and one
from wordfreq's large list. wordfreq combines Wikipedia, subtitles, news, books, web text and
social media.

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

Someone also read 40 random words a band from the words that the written source adds. In
English, German and Portuguese, they held about as much junk as the subtitles do. French C1,
Italian C2 and Spanish C1 held more. Spanish's junk is mostly verbs with an attached pronoun,
such as `retirándose`. The clitic filter does not catch those, because it looks for hyphens.

| Detail | Why |
| --- | --- |
| A proper noun keeps the subtitles' frequency | If it were averaged, `München` would rank 679 and `Trump` 1,612. Dropping every capitalized word instead would also drop the names of countries |
| A hyphenated word keeps the subtitles' frequency | wordfreq splits a word at its hyphens, so `vice-versa` would get half its frequency |
| The build separates an article or pronoun from the word after its apostrophe | Wikipedia writes `l'université` as one word. The build separates the part before the apostrophe if that part starts 50 or more words. In `aujourd'hui` it starts only one, so that word stays whole |
| wordfreq's `ss` is divided among the spellings with `ß` | wordfreq writes `groß` as `gross`. The build divides the frequency by how often the subtitles and the casing corpus write each spelling |
| A Roman numeral goes if no dictionary holds it | Written text numbers centuries: `xiv`, `xviii`. Italian `ci` and `vi` are words, so they stay |
| `http`, `https`, `www` and `html` keep the subtitles' frequency | Otherwise `http` would stand in A2 |

| Known cost | Detail |
| --- | --- |
| Many words change band | Of the words that the subtitles alone put in A1 to B2, about 60% keep their band and most others move by one. Up to 2.9% leave the list, mostly because they now merge into a lemma. Words of written text rise, such as `notamment` and `publicación`, and so do web words such as `etc` |
| A German proper noun can rank too high | German capitalizes every noun, so capitals do not show which nouns are proper. Wiktionary also files `Bayern` as the plural of `Bayer`. So `Bayern` ranks by both sources, at about 800 |
| A noun used mostly in the plural shows its singular | `Windpocken` appears as `Windpocke`, and `Innereien` as `Innerei`. The lemma list does the same to the words it holds |
| wordfreq is no longer updated | The build uses version 3.1.1. Vocabulary changes slowly, so this matters little |

## Clitics

A clitic is a pronoun attached to a verb. Portuguese and French attach it with a hyphen, as in
`deixa-me`, `fazê-lo`, `donne-moi` and `a-t-il`. Every pair of a verb and a pronoun makes
another such form. None of them is a word to learn.

| Case | What the build does |
| --- | --- |
| A pronoun inside the verb | Portuguese can write `contar-te-ia`. So `mesoEndings` also removes an ending of the future or the conditional |
| A verb that lost its `-r` | Portuguese drops the `-r` of the infinitive before `-lo` and `-la`, so `fazer` + `o` gives `fazê-lo`. `STEM_REPAIR` puts the `-r` back |
| A form whose verb is unknown | It is dropped. That is about 1,000 forms in each language |
| A word that only ends like a clitic | It stays, because the build compares the whole part after the hyphen. `guarda-chuva` ends in `chuva`, not `a`, and `arc-en-ciel` ends in `ciel`, not `en` |
| `là` and `ci` in French | They do not count as clitics, because `celui-là` and `là-bas` are words |
| Other words that look like a verb and a pronoun | `cliticExceptions` lists them, such as `rendez-vous` and `garde-à-vous` |

Neither the lemma list nor the rank could make this decision. The lemma list holds no hyphenated
word. And `peut-être` and `rendez-vous` rank among forms such as `avez-vous` and `dis-moi`.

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
dictionary can, so `dictGate` asks the lemma list. `FILTER-12` also accepts a word that
Wiktionary heads, if the spell checker accepts it too.

| Detail | Why |
| --- | --- |
| English depends on Wiktionary more than the others | English has by far the smallest lemma list, under 1MB against French's 5MB. Alone, it would drop 11,000 English words, most of them real |
| The lemma list alone drops some real words | They are 1–3% of what it drops, which is 900 to 2,700 words a language. Most are regular derivations, such as adverbs in `-mente` and nouns in `-ité`. Wiktionary brings many of them back |
| Wiktionary's word is not enough without the spell checker | The French edition alone holds `bucaille`, `tarla` and `misson` |

## Morphology

German loses the most words at the dictionary gate, because it writes a compound as **one
word**. `Bananenbrotrezept` is ordinary German, but no list will ever hold it, because speakers
can always make another compound. English writes the same thing as three words, and a list can
hold each of the three. So for German the build also applies the language's own rules for making
words. `FILTER-10` is the rule.

| A word stays if it is | Examples |
| --- | --- |
| A compound of known words, with or without a linking letter | `Gemeindevertretung`, `Schokoladenkuchen` |
| A known word with a suffix | `Appetitlosigkeit`, `Beurlaubung` |
| A known word with a prefix | `Vergabe`, from `ver` and `Gabe` |

| Detail | Why |
| --- | --- |
| The last part of a compound, and the stem before a suffix, must be a **lemma** | Otherwise inflected forms would pass as base words. `rettungsbooten` would pass through `booten`, and `bundeskanzlers` through `kanzlers` |
| A compound is refused if one part is a personal name that the lemma list lacks | Otherwise names would pass as compounds: `carleton` as `carl` + `ton`, and `paulchen` as `paul` + `chen`. This costs about 1,000 words |
| A wrong division of a real word does no harm | The division only decides whether the word stays, and nobody sees it. `gaststube` divides as `gasts` + `tube`, and stays |
| Only German has this step | The other languages write most compounds as separate or hyphenated words |
| Hunspell alone cannot replace it | Hunspell accepts inflected forms, because they are spelt correctly. Past the gate it would let in one bad word for every two good ones |

**Morphology is code for one language.** So is `foldForms`, which merges German's inflected
forms. Most other differences between languages are data in `LANGS`. Look at these two first
when a new language does not fit the build.

## Words that are absent on purpose

The German list ends at a mean frequency of about 0.16 per million. A word that is rarer than
that is absent, even if it is ordinary German. This is no defect:

| Word | Mean frequency per million | Uses in the subtitles |
| --- | --- | --- |
| `Vergabestelle` | 0.12 | 1 |
| `polyglott` | 0.04 | 3 |
| `Strichpunkt` | 0.03 | 3 |

## Two ideas that do not work

Both were tried, and both are worse than what the build does.

| Idea | Result |
| --- | --- |
| Keep a word only if the Leipzig corpus holds it too | The corpus holds the junk and lacks real words. It has `truck` 69 times, `workshop` 93 times and the fragment `cklich` 1,257 times. It never has `Strichpunkt` or `Semikolon` |
| Choose the lemma that shares the longest beginning with the form | It is worse than `lemmaOf`. It sends `worse` to `wrong`, `aale` to `aalen` and `acciones` to `accionar` |

## The spell gate

The first 25,000 words hold a different kind of junk, so they need a different judge. There,
`spellDict` runs a Hunspell dictionary and drops the words that it refuses. `FILTER-9` is the
rule, and every language has a dictionary.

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

`spellGate` takes the lower of `DICT_GATE` and the language's own `dictGate`. A language that
set a later `dictGate` would still stop the spell checker at 25,000.

| Detail | Why |
| --- | --- |
| A word is refused only if the checker refuses **both casings** | The list compares words in lowercase, and the checker refuses a German noun in lowercase |
| Other spellings are settled first | `FILTER-15` adds `coeur` to `cœur` and `daß` to `dass` before this gate. So the gate does not drop their counts |
| English and Portuguese have two dictionaries each | Each has two standard spellings, and a word stays if either dictionary holds it. `en_US` alone refuses `honour` and `realise`. `pt_PT` alone refuses `objectivo`, and `pt_BR` alone refuses `direcção` |
| It cannot remove names | The Portuguese dictionaries hold `john`, `jack` and `michael`. So those three stay in the list |
| In German, about 11% of what it drops are real words | `Viech` and `Nobelpreisträger` are two that the dictionary lacks |

### What it drops in each language

Each language was measured the same way. Someone read about 20 random dropped words from each
CEFR band. The words must be random: a sample taken at even steps looked almost perfect where a
random one was 85–90% right.

| | en | es | fr | de | pt | it |
| --- | --- | --- | --- | --- | --- | --- |
| Words dropped, roughly | 1,000 | 6,000 | 5,000 | 4,000 | 6,000 | 5,000 |
| Share that is junk | 85% | 92% | 94% | 89% | 85% | 97% |

In every language, most of the junk is untranslated English and personal names that the name
filter spared. The languages differ in the rest:

| Language | Other junk it drops | Real words it drops |
| --- | --- | --- |
| en | Pieces of contractions: `didn`, `doesn`, `isn`, `wouldn`, `hasn` | Abbreviations such as `tv` |
| es | Spellings without the accent: `aqui`, `asi`, `estan`, `habia` | Verbs with attached pronouns (`llevémoslo`, `págame`), diminutives (`amiguito`, `bolsitas`) and loanwords (`picnic`, `surf`, `beicon`) |
| fr | Spellings without the accent: `ca`, `plait`, `ecoutez`, `etais` | Spellings of the 1990 reform, which our dictionary refuses: `diner`, `entrainement`, `traitres` |
| pt | Portugal's spellings from before the 1990 agreement: `exactamente`, `acção`, `directo`, `correcto`, `acto` | A word loses its entry if the sources write only its old spelling. The common words hold an entry under the new one: `exatamente`, `ação`, `direto`, `correto`, `ato` |
| it | Spellings without the accent: `perche`, `piu`, `gia`, `citta`, `realta`, `verita` | Almost none |

| Measured and rejected | Why |
| --- | --- |
| Adding the Spanish dictionaries `es_MX`, `es_AR` and `es_CO` to `es_ES` | They rescue 218 words, and about ten of those are Spanish, such as `tenés` and `papi`. The rest are names, such as `lincoln`, and misspellings, such as `corazon` |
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
| `build:lexicon` lists Wiktionary's invariable words | It counts only an entry that defines the word, not one that says "form of" |
| `exceptions` holds the forms that the rules file wrongly (`FILTER-22`) | Italian `fa` is also an adverb, "ago", and Spanish `he` is one too, but nearly every use is the verb. The exceptions also hold common words that neither source files rightly, such as French `cela`, which the list puts under `celer` |
| German and English need exceptions too | The two rules do not apply to them, so the first lemma wins. That would send `wegen` to `Weg`, `trotz` to `trotzen` and `media` to `medium` |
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

### German forms that the list heads

michmech heads `gesagt`, `kleinere` and `versuchte` as well as `sagen`, `klein` and `versuchen`.
Under `FILTER-3` alone, about 7,000 inflected forms would hold an entry in German's list. That is
about one word in seven from B1 to C2. `FILTER-23` merges such a form into its base word.

It was scored on 2027-01-01 with the same treebank test. The exceptions are counted too:

| German | Without the rule | With the rule |
| --- | --- | --- |
| Share of uses filed rightly | 94.4% | 97.0% |
| Share of the common forms filed rightly | 86.2% | 93.1% |

A form merges only if all of these hold:

| Condition | Why |
| --- | --- |
| Wiktionary does not head the form | `verrückt` and `bekannt` are adjectives, and a reader looks them up as such |
| One base word is written `FOLD_MIN_RATIO` times as often as the next one | `getroffen` is a form of `treffen` and of the rare `triefen`. With a smaller ratio, `verbracht` would go to `verbrechen` |
| The form is not a name or a place | `Bayern` is also the plural of `Bayer` |
| The form starts with its base word, or is not written `FORM_MAX_RATIO` times as often as it | Wiktionary files `Tim` under the verb `timen` |
| The spell checker accepts the base word | Wiktionary files `letzt` under `letzen` alone |

| Detail | Why |
| --- | --- |
| The build follows the base word until it reaches one that is not a form | `versuchte` is filed under `versucht`, which is a form of `versuchen` |
| A noun made from an adjective does not count as a second base word | `falsche` is filed under `falsch` and under the noun `Falscher` |
| The forms of an exception follow it | `gedachten` is filed under `gedacht`, which the exceptions send to `denken` |

| Known cost | Detail |
| --- | --- |
| A form with two likely base words keeps its entry | `besuchte` is a form of `besuchen` and of `besucht`. The common forms of this kind are exceptions |
| A participle that Wiktionary heads keeps its entry | `gemacht` and `verletzt` |

## Truncated lemma stems

michmech heads some German determiners and adjectives as a stem that is not a word: `jed` for
`jede`, `jedem`, `jeden` and `jeder`. `ander`, `beid` and `mehrer` are others. The stem then
collects the counts of all its forms (`FILTER-3`). `FILTER-8` moves the entry to the form that
the casing corpus writes most.

**The casing corpus alone cannot find these stems.** German adjectives nearly always have an
ending, so a real word such as `afrikanisch` occurs twice in a million sentences, and `jed` three
times. A rule that read only those counts would replace `afrikanisch` with `afrikanischen`. So an
entry moves only if Hunspell refuses the headword. That is why this filter needs `spellDict`.

| Limit | Detail |
| --- | --- |
| The new entry is the most frequent form, which may not be the base form | `jed` becomes `jeder`, but `ander` becomes `anderen`. Both are real words |
| A headword stays if some of its forms do not start with it | The list files both `Dach` and the past tense of `denken` under `dachen`. Nothing in the list separates the two. The spell gate drops `dachen` instead |

### A headword with a single form

michmech files some words alone under a headword that is not a word. French `aujourd'hui` is the
only form of `aujourd'huie`. The spell gate drops that headword. Without a repair, it would also
drop the counts of a word that the subtitles hold over 100,000 times.

```mermaid
flowchart TD
    A[A headword has a single form] --> B{Does Hunspell refuse the headword?}
    B -- No --> K[The headword keeps the entry]
    B -- Yes --> C{Does Wiktionary head the form, and does no other headword claim it?}
    C -- No --> K
    C -- Yes --> D{Does Wiktionary file the form under one lemma, and is the headword that lemma without its accents?}
    D -- Yes --> L["The counts join that lemma: juniores joins júnior"]
    D -- No --> F["The form takes the entry: aujourd'hui"]
```

| Detail | Why |
| --- | --- |
| Wiktionary has to head the form | Hunspell lacks many real singulars. Without this condition, Spanish `biocombustible` and `ahorrista` would become their plurals |
| No other headword may claim the form | Otherwise a misspelt headword would give a plural an entry of its own. Italian `servizo` would make `servizi` an entry beside `servizio` |
| The counts go to another lemma only if the headword is that lemma without its accents | Wiktionary also files French `mare`, a pond, as a form of the verb `marer`. Without this condition, `mare` would go there and fall 2,400 places |
| Wiktionary's headwords are read with the straight apostrophe | The lists write `aujourd'hui`, and Wiktionary writes `aujourd’hui`. Otherwise no headword with an apostrophe would match |
| Most repaired words are used in the plural | Italian `mutande`, `esequie`, `fauci`. English `measles`, `memorabilia`, `tapas`. Spanish `comicios`, `termas` |

| Measured and rejected | Why |
| --- | --- |
| Repairing every single form | It made about 470 repairs in the six languages, and many replaced a real singular with its plural |
| Repairing every single form that does not start with its headword | It still replaced misspelt headwords with plurals whose singular is in the list, such as `servizi` and Spanish `guiones` |

## Spellings of another orthography

`FILTER-15` is the rule, and `respell` names the pairs of letters. If the spell checker refuses a
spelling, and accepts it with the pair swapped, the counts move to the accepted spelling. The
headwords of the lemma list move the same way, because the list has `blasse` under `blaß`.

| Language | Pair | Why both spellings occur | What would happen without the rule |
| --- | --- | --- | --- |
| German | `ss` and `ß` | Switzerland writes `ss` for every `ß`. Before 1996, German wrote `ß` in some words that now have `ss` | `Grossvater` would hold an entry beside `Großvater`, and `bewußt` beside `bewusst`. `strasse` would count for `Strass`, a rhinestone |
| French | `oe` and `œ` | No keyboard has `œ` | `coeur` would hold an entry beside `cœur`, and so would about 40 other words |

| Detail | Why |
| --- | --- |
| The spell checker decides, and not the letters alone | It accepts both `Busse` and `Buße`, and both are words, so neither moves. French `moelle` and `coexister` are correct with `oe`, so they stay |
| In German, the accepted spelling must be written at least as often as the refused one (`rarer`) | The subtitles write the name `Russ` nearly five times as often as `Ruß`, soot. Moving it would lift `Ruß` about 12,000 places |
| In German, the counts may also move to a spelling that nobody writes | The limit above protects another word in use, and this is no such word. Only Swiss sources write `ostpreussische`, so `ostpreußische` never occurs. The rule still gives `ostpreußisch` an entry |
| French has no such limit | The subtitles write `belle-soeur` more often than `belle-sœur`. With the limit, the spell gate would drop `belle-soeur` with its counts, and `belle-sœur` would fall about 3,000 places |
| The limit also stops an error of the checker | The checker refuses the current `Gutenachtkuss` and accepts the old `Gutenachtkuß`. The old one is hardly ever written, so nothing moves |
| The rule runs before the merge into lemmas | Otherwise `grosse` would already count for `Gros` |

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
vocabulary. The build drops a word only if it passes all four tests:

| Test | Words that the test spares |
| --- | --- |
| The word is in `names.txt`, the list of personal names | Every word that is not a name |
| The language's lemma list lacks it | Surnames that are also words: `Koch`, `Berg` |
| It is mostly capitalized in the middle of a sentence | Common short words that are also names: `in`, `von`, `man` |
| It rarely follows a determiner, such as `the` or `der` | Ordinary nouns that the lemma list lacks: `Kuss`, `Fass`, `Geduld`, `Sheriff` |

| Exemption | Why |
| --- | --- |
| The 1,000 most frequent words (`NAME_RANK_FLOOR`) | There, a word that passes the tests is more often a loanword than a name |
| A language without a `casingFile` | The list of names alone would drop `que`, `por`, `he` and `she`. All six languages have the file |
| A country or a continent (`FILTER-14`) | The list of names holds `england`, `france`, `españa` and `italia`. English writes `France` without an article, so the determiner test cannot spare it |
| Another place, if Wiktionary never files it as a person (`FILTER-14`) | `build:lexicon` reads from each Wiktionary which names are places and which are persons |

| Detail | Why |
| --- | --- |
| A country stays even if it is also a person's name | The Spanish Wiktionary files `España` as a surname too, and the English one files `France` and `India` as given names |
| The place exemption does not save a city that is also a person's name | `Jackson` is dropped. Nothing in its entry says which meaning a list has |
| Italian's category "Nomi propri" does not mark a person | The Italian edition puts every proper noun there, `Italia` included |
| Portuguese has no list of places | Its edition files names as ordinary nouns, so it does not separate them. The determiner test already spares the countries |
| The second test reads the lemma list, and not Wiktionary | Wiktionary files many surnames as rare ordinary words, such as `granger` and `galloway`, and that would spare them |

## Display casing

The build counts how often each word is capitalized in the middle of a sentence. It ignores the
first word of a sentence, because that word always has a capital. One rule gives the right
result in every language:

| Result | Examples |
| --- | --- |
| Capitalized | German nouns: `Wasser`. Proper nouns in every language: `Berlin`, `Roma`, `Lisboa`, `London`, `Dios` |
| Lowercase | Verbs and pronouns. Spanish `lunes`, `enero` and `español`. Italian `lunedì` and `gennaio` |

If the casing corpus has too little evidence for a rare word, the lemma list decides. The words in
`ranked` carry their display casing. Every lookup in `bands.ts` compares lowercase, so search does
not depend on capitals.

## CEFR bands

`BAND-1` sets the thresholds, and `BAND-2` says that every language uses the same ones. They are
ranks, and the build reads no list of CEFR levels.

| Detail | Why |
| --- | --- |
| Each band ends at about twice the rank of the one before | So C2 ends at 50,000 |
| The last band, `rare`, has no end (`max: null`) | `getWord` relies on a band at every rank. Keep `max: null` on whichever band is last |
| **No list reaches `rare`** | Every list ends at rank 50,000 (`BAND-16`) |

**No language has CEFR levels of its own.** The thresholds come from one English measurement, and
the other languages reuse them:

| Part | Where it comes from |
| --- | --- |
| A1 to B2 | The CEFR-J Wordlist, which is English. The median ranks of its levels are about 635, 2,275, 4,692 and 8,394. Nobody recorded which version was used |
| C1 and C2 | No source. CEFR-J stops at B2, so 25,000 and 50,000 continue the doubling |
| The CEFR itself | It has no word list. The framework describes what a learner can do. Every CEFR word list is someone else's work, so no list is the correct answer |

### How well the bands fit

The bands were measured against the CEFR-J Wordlist 1.5 with the Octanove C1/C2 profile 1.0
(`openlanguageprofiles/olp-en-cefrj`). Our English list held 8,259 of its 8,690 single words:

| Measure | Value |
| --- | --- |
| ρ between our rank and the profile's level | 0.71 |
| Words whose band equals the profile's level | 38% |
| Words within one band | 84% |
| The most that any system with one band a word could reach, because the profile gives some words two levels | 92% |
| Words whose band equals the level, if all five thresholds are fitted to the profile | 43%, but A2 and C1 then hold very few words |

So better thresholds would gain little. What limits the fit is how well frequency predicts a
level. The real agreement is probably higher than these figures, because errors in our rank and
errors in the profile both lower them.

The largest differences come from the kind of text. Subtitles are about other subjects than
textbooks:

| The profile says | Our list says | Examples |
| --- | --- | --- |
| A1 | Rarer, past rank 6,000 | `volleyball`, `aeroplane`, `jewellery`, `seventy` |
| C1 | More common, before rank 5,000 | `corpse`, `convict`, `trauma` |

The profile marks some words with the topic of a syllabus. Its A1 words with such a mark have a
median rank of 1,154, and its other A1 words 449.

The profiles are not in the repo, so nobody can repeat this measurement from the repo alone. It
was made before the spell gate existed.

On 2026-11-21 the profiles were measured again, and the table in "Written text" holds the result.
That time a word that our list lacks counted as past C2, so the figures for exact matches are
lower. This is the median rank of each level's words:

| | A1 | A2 | B1 | B2 | C1 | C2 |
| --- | --- | --- | --- | --- | --- | --- |
| Subtitles alone | 767 | 2,135 | 4,114 | 7,441 | 12,201 | 18,451 |
| Both sources | 779 | 2,030 | 3,723 | 6,687 | 11,517 | 17,751 |
| Where our band ends | 1,000 | 3,000 | 6,000 | 12,000 | 25,000 | 50,000 |

Octanove's C2 words have a median rank inside our C1. The ends of our C1 and C2 have no source,
so moving them is a separate decision.

### Comparing two languages

Be careful when you compare the bands of two languages. A word and its translation can have
similar ranks on two sides of a threshold: English `green` is just inside A1, and Spanish `verde`
just past it, in A2. The tooltip shows the rank, so a reader can see that the difference is small.
Italian `parete` is well inside A2, which is a real difference.
