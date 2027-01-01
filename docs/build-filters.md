# How the build filters and bands a word list

`apps/web/scripts/build-bands.ts` runs on a developer's machine and writes one committed
`wordbands.<code>.json` per language. This page explains each filter the build applies, what
was measured, and what was tried and rejected. It also explains where the CEFR bands come from.

`SPEC.md` holds the rules, under `FILTER` and `BAND`. `CLAUDE.md` lists the build's inputs and
its commands.

## The filters

| Filter | Knob | Rule | Effect |
| --- | --- | --- | --- |
| Two sources | `WRITTEN`, `FLOOR_PM` | `FILTER-11` | A word ranks by the mean of its frequency per million in the subtitles and in wordfreq. C2 holds from about 16,000 (it) to 25,000 words. See "Written text" below |
| Frequency floor | `minCount`, `FLOOR_PM` | A blended word under 0.01 per million is dropped, where wordfreq's lists end. A word ranked by the subtitles alone also needs 10 raw occurrences there | Below 10 the OpenSubtitles tail is mostly hapax noise. Stated in occurrences, not rank, so it means the same in every language. English has no such floor, since its column is per-million. **Lowering it alone is measured and rejected** — see below |
| Proper nouns, abbreviations, hyphens | `WEB_TOKENS` | `FILTER-11` | Rank by the subtitles alone. A word is a proper noun or an abbreviation where Wiktionary files it as one. Outside German, a word is also a proper noun where it is capitalized in 90% of its uses, or where the spell checker takes it only capitalized |
| Wiktionary's inflections | `FORM_MAX_RATIO` | `FILTER-13` | Merge a form the lemma list lacks into its one Wiktionary lemma: German `komm` into `kommen`, Spanish `quédate` into `quedarse` |
| Clitics | `clitics`, `mesoEndings`, `cliticExceptions` | Strip pronouns hyphenated onto verbs and merge the frequency back into the verb | About a quarter of the pt list and a tenth of fr. A verb rises by the frequency of its clitic forms, as pt `lembrar` and fr `excuser` do |
| Own-entry | — | `FILTER-3` | The lists are lemma-sorted, so plain first-wins hands a shared form to the alphabetically-first claimant. That deletes common words (it `governo` into `governare`, fr `tu` into `il`; over 100 of the top 1,000 per language) and floats the absorber into the beginner bands |
| Choice of lemma | `lemmaByUse` | `FILTER-20`, `FILTER-21` | es, fr, pt and it only. A form of several words counts for the one written most, and an invariable word keeps its own entry. See "Which word a form belongs to" below |
| Exceptions | `exceptions` | `FILTER-22` | Every language. A named word goes to the word nearly every use means, or keeps its own entry. See "Which word a form belongs to" below |
| Headed forms | `foldForms`, `FOLD_MIN_RATIO`, `FORM_MAX_RATIO` | `FILTER-23` | German only. A form that the lemma list heads merges into its base word. See "German forms that the list heads" below |
| Dictionary gate | `dictGate` | Past rank 25,000, keep a word only if the lemma list vouches for it, or Wiktionary and the spell checker both do (`FILTER-12`) | Drops about 80 junk words per real one in the subtitle tail. Every language has it, English included |
| List end | `LIST_END` | `BAND-16` | Every list ends at rank 50,000, where C2 ends. German's compounds would otherwise run past 190,000 |
| Spell gate | `spellDict` | `FILTER-9` | About 1,000 to 7,000 a language. The other half of the same list — see below |
| Other orthographies | `respell` | `FILTER-15` | A spelling the spell checker refuses sums into the one it takes with a pair swapped: `ss` and `ß` in German, `oe` and `œ` in French. Swiss `strasse` joins `Straße`, pre-1996 `daß` joins `dass`, and `coeur` joins `cœur`. See below |
| Truncated stems | `spellDict`, `STEM_MIN_FORM` | `FILTER-8` | About a dozen in German and a few elsewhere, because michmech headwords German determiners on a bare stem and does not do the same to the Romance five. `jed` → `jeder`, `mehrer` → `mehrere`. A headword with a single form that is a word of its own moves to that form too: `aujourd'huie` → `aujourd'hui` |
| Morphology | `morphology` | `FILTER-10` | Keeps German compounds past the gate. With the written source they run German past 190,000 words, which `LIST_END` cuts at 50,000. See below |
| Personal names | `determiners`, `NAME_RANK_FLOOR` | Drop a word that meets all four tests below. Keep a place (`FILTER-14`) | About 1,000 to 4,000 a language |
| Display casing | `casingFile` | Measure each word's mid-sentence capitalization and store that casing | Sentence-initial position is ignored, since it capitalizes everything |
| Case-homographs | — | Keep both casings of one entry under `variants` | `"essen" -> ["Essen","essen"]`, most frequent first. `getWord` returns them as `forms` |

## Below the frequency floor, and why it stays at 10

In the subtitles alone, `minCount: 10` is what keeps real but rare words out. Lowering it is
the one option here that was measured and **rejected outright**. The written source below
answers the same problem instead. It gives those words a frequency of their own, so they can
land in C1.

Measured on German at counts 3–9: 176,647 words land nowhere. The best filter found
(hunspell plus a lemma-shaped test) admits 41,241 of them at about 3:1, and a 40-word
random sample of those held ~10 duds — inflected forms (`sondereinsätzen`,
`überschaubare`), nonce compounds (`drachenpanzer`), place names (`tölz`). Stricter
variants are *worse*: `.dic`-stems-only runs ~2.7:1, because the `.dic` carries proper
nouns (`montesquieu`, `skagerrak`, `ludwigsburg`).

The ratio is not the deciding number. **Every sub-floor word is rarer than every word
already in the list**, so they can only stack below it, in C2 at best. At 3:1, filling the
bottom of C2 is the worst trade available.

## Written text

`FILTER-11` is the rule. Subtitles are dialogue, so formal and technical words hardly occur
in them, however large the corpus. With the subtitles alone, Spanish's 423M words fill 7,102
of C2's 25,000 places, and Italian's 2,416. A news corpus shows the size of the gap. Take the
real words that Leipzig's news sentences rank between 12,001 and 25,000. The subtitles alone
miss 5.5% (en) to 19.5% (pt) of them. Of the words they miss, 74–100% occur fewer than 10
times in the subtitles.

So each word ranks by the mean of two frequencies per million. One is its frequency in the
subtitles. The other is its frequency in wordfreq's large list. That list combines
Wikipedia, subtitles, news, books, web text and social media with a trimmed mean.

Measured on 2026-11-21, outside the repo, with every source run through the same build:

| Source averaged in | Verdict |
| --- | --- |
| wordfreq | Taken. Best or near best on every graded list but EFLLex |
| wordfreq alone, no subtitles | Best on the two Kelly lists, which are graded on web frequency. Worse on CEFR-J, FLELex and ELELex |
| Wikipedia's word counts, or those and Leipzig's news | No better on any graded list, and larger lists |
| Leipzig's larger corpora | Not fetched: the download page sits behind an anti-bot check |

Against the graded lists, with a word the list lacks counted as past C2:

| List | Measure | Subtitles alone | Both sources |
| --- | --- | --- | --- |
| CEFR-J + Octanove C1/C2 (en) | ρ / exact / within one band | 0.73 / 34.7% / 79.9% | 0.74 / 35.9% / 81.5% |
| | C1 and C2 words held | 83% and 78% | 91% and 90% |
| FLELex (fr) | ρ / exact / within one band | 0.57 / 20.7% / 54.9% | 0.59 / 22.8% / 59.7% |
| | C1 and C2 words held | 80% and 75% | 96% and 95% |
| ELELex (es) | ρ / exact / within one band | 0.54 / 22.6% / 53.3% | 0.55 / 24.4% / 57.6% |
| Kelly (it) | ρ | 0.49 | 0.67 |
| Kelly (en) | ρ | 0.65 | 0.75 |
| EFLLex (en) | ρ | 0.59 | 0.56 |

EFLLex, FLELex and ELELex grade a word by the first textbook level it appears in. Kelly's
levels are rank bands of about 1,000 words, so only its ρ means anything.

A hand reading took 40 random words a band from the words the written source adds. In
English, German and Portuguese they held about as much junk as the subtitles alone give.
French C1, Italian C2 and Spanish C1 held more. Spanish's junk is mostly verbs with an
attached pronoun, such as `retirándose` and `implicarse`. The subtitles alone bring these
too, such as `ducharte`, because the clitic logic sees only hyphens.

| Load-bearing detail | Why |
| --- | --- |
| A proper noun keeps the subtitles' frequency | Averaged like any word, wordfreq puts `München` at 679 and `Trump` at 1,612. Dropping capitalized words instead takes country names with them |
| A hyphenated word keeps the subtitles' frequency | wordfreq splits hyphens, so `vice-versa` would have half its frequency |
| An elision is a left part that starts 50 or more words | Wikipedia writes `l'université` whole. `aujourd'hui` starts one word and stays whole |
| wordfreq's `ss` is split over the `ß` spellings | wordfreq case-folds, which writes `groß` as `gross`. The split follows how often the subtitles and the casing corpus write each spelling |
| Roman numerals the dictionaries lack go | Written text numbers centuries: `xiv`, `xviii`. Italian `ci` and `vi` stay |
| `http`, `https`, `www` and `html` keep the subtitles' frequency | Otherwise `http` stands in A2 |

| Known cost | Detail |
| --- | --- |
| A1–B2 moves | Of the words the subtitles alone put in A1–B2, 58% (de) to 67% (pt) keep their band and 31–38% move one band. Up to 2.9% leave the list, mostly forms that now merge onto a lemma. Written vocabulary rises (`notamment`, `insbesondere`, `publicación`), and so do web words such as `etc` |
| A German proper noun can rise | German skips the casing signal, since its nouns are capitalized. A name that Wiktionary also files as a common form, `Bayern` the plural of `Bayer`, ranks on both sources, at 796 |
| A plural-dominant noun shows its singular | The inflection merge folds `Windpocken` into `Windpocke` and `Innereien` into `Innerei`, as the lemma list already does for the words it holds |
| wordfreq is no longer updated | Its 3.1.1 data is what the input is. Vocabulary moves slowly |

## Clitics

pt and fr hyphenate pronouns onto verbs, so every verb × pronoun pair spells its own
surface form: `deixa-me`, `fazê-lo`, `donne-moi`, `a-t-il`. None of them is vocabulary.

| Detail | Rule |
| --- | --- |
| Mesoclisis | pt puts the pronoun inside the verb (`contar-te-ia`), so `mesoEndings` also strips a trailing future or conditional ending |
| Stem repair | `STEM_REPAIR` restores the infinitive `-r` that pt drops before `-lo`/`-la` (`fazer` + `o` → `fazê-lo`) |
| Unknown stem | Dropped, not kept: a few hundred forms each in pt and fr |
| Whole segments | Segments are matched whole. This is the load-bearing detail: it keeps `guarda-chuva` (ends in "chuva", not "a") and `arc-en-ciel` (ends in "ciel", not "en") |
| Why whole | No lemma list holds a single hyphenated entry, so the dictionary cannot referee it, and rank cannot either — `peut-être` and `rendez-vous` sit among `avez-vous` and `dis-moi` |
| Not clitics | `là` and `ci`, since `celui-là` and `là-bas` are vocabulary. `cliticExceptions` covers the rest (`rendez-vous`, `garde-à-vous`) |

## The tail and the dictionary gate

The subtitle tail is not rare vocabulary. Past rank 25k only about 14% of it is in the
language's own lemma list.

| Junk kind | Examples |
| --- | --- |
| Character names | `ryûji` |
| Untranslated English | `truck`, `workshop` |
| Misspellings | `gerer` for "gérer", `règler` |
| OCR debris | `lslam`, `arrãªtez` |
| Noise | `rrr`, `shhhh` |

Neither frequency nor the name gazetteer can tell that from a rare word; the gazetteer has
no entry for `ryûji` or `rrr`. The dictionary can, which is what `dictGate` uses.

| Known cost | Detail |
| --- | --- |
| English's lemma list is the smallest by far | 808KB against French's 4.9MB. On its own it would cut 11k mostly-real English words, so English leans on Wiktionary's vouch (`FILTER-12`) more than the others do |
| Real words lost | 1–3% of what the lemma list alone drops, 900–2,700 per language, before Wiktionary's vouch |
| Where they cluster | Productive morphology the lists do not headword: `-mente`/`-ment` adverbs, `-ità`/`-ité` nouns, superlatives. With the written source they rank below the gate, where the spell checker judges them: `logicamente` 13,293, `unanimità` 11,771, `rigoureusement` 14,622, `Geborgenheit` 19,213 |
| Wiktionary's vouch needs the spell checker too | The French edition alone holds `bucaille`, `tarla` and `misson`, and lists their plurals, which would otherwise make them lemmas of the merge |

## Morphology, the second way past the gate

The gate asks the lemma list to vouch for a word, and German loses most by it. German
spells compounding **inside one word**, and compounding is productive: `Bananenbrotrezept`
is ordinary German that no list will ever hold, because the rule makes words faster than
anyone can enumerate them. English writes the same thing as three words and needs three
entries; German needs one per combination, forever. So the rule is re-derived rather than
looked up, and `FILTER-10` is the result.

| Signal | Catches |
| --- | --- |
| Compound split, on `links` | `Gletscherspalte`, `Schneemaschine`, `Geiselrettung` |
| Derivational suffix | `Appetitlosigkeit`, `Beurlaubung`, `Gutherzigkeit` |
| Prefix | `Vergabe` = ver + gabe |

| Load-bearing detail | Why |
| --- | --- |
| The head of a compound and the stem of a derivation must be a **lemma**, not any known form | Otherwise inflections walk in as base words: `rettungsbooten` splits on `booten`, `bundeskanzlers` on `kanzlers` |
| A part in the gazetteer that the lemma list lacks poisons the split | German compounding licenses names freely — `carleton` is carl+ton, `paulchen` is paul+chen. It costs about 1,000 words, and it cleared the sample |
| The split is a yes/no vouch and is never shown | So a wrong analysis of a real word costs nothing: `gaststube` splits as gasts+tube and is admitted anyway |
| Only German supplies `morphology` | The Romance five compound phrasally (`arc-en-ciel`), so there is nothing for them to re-derive |

**This is the one thing in the build that is not language-agnostic**, against a script whose
design is "per language this is pure data". It is the first place to look when the build
stops generalising.

Hunspell alone past the gate is about 2:1, because it accepts inflections wholesale: it is a
spell checker, and an inflected form is spelt correctly.

## Words that are absent on purpose

Four German words come up because they are the ones someone notices missing. None of them
is a defect to be fixed:

| Word | Why it is out | What would bring it back |
| --- | --- | --- |
| `Semikolon` | Loanword past the gate, with no German morphology to grab | The hunspell-plus-morphology vouch, at about a third of `morphology`'s precision |
| `polyglott` | Count 3, so below the floor, *and* no morphology | Nothing sensible |
| `Strichpunkt` | Count 3, below the floor | Relaxing the floor, which is rejected above |
| `Vergabestelle` | Count **1** in a 100M-word corpus | Nothing will ever justify it |

## Two filters that look obviously right and are not

Both were tried on the junk problem and both are worse than what the build does.

| Idea | What actually happens |
| --- | --- |
| Cross-corpus attestation (Leipzig) as a junk filter | A dud. It scores `truck` 69 and `workshop` 93, gives the OCR fragment `cklich` 1,257, and has zero hits for `Strichpunkt` or `Semikolon` |
| Longest-common-prefix for lemma disambiguation | Worse than `lemmaOf`. `worse`→`wrong`, `aale`→`aalen`, `acciones`→`accionar` |

## The head of the list, and the spell gate

The dictionary gate answers the tail. The head has the opposite problem and needs the
opposite tool, so `spellDict` runs a Hunspell dictionary over everything *below* rank
25,000 and drops what it refuses. `FILTER-9` is the rule, and every language has one.

The bound is `DICT_GATE`, but it is not the dictionary gate's to set: 25,000 is where a
checker stops being right about a corpus, which is a property of the checker. English has
no `dictGate` and still has a head worth cleaning, so `spellGate` takes the lower of the
two rather than reading `cfg.dictGate`.

Measured against German at rank 25,000, the two sources' blind spots are mirror images:

| | Below the gate | Past the gate |
| --- | --- | --- |
| What the junk is | Untranslated English and names the gazetteer spared | OCR debris, character names, misspellings |
| Spell checker there | **~89% right** | ~84% *wrong* |
| So the judge is | The spell checker | The lemma list |

A checker is thin on exactly what the rare tail is made of — colloquial and
separable-prefix verbs, diminutives, superlatives, intensifier compounds. It rejected
`Nobelpreisträger`, `Jungfernfahrt`, `blitzsauber`, `Spätzchen` and `grabschen`, and a
40-word sample of its rejections past 25,000 held no junk at all. Run there it would be a
vandal. Run on the head it removes `elizabeth` (frequency 5,084), `up`, `janet`, `night`,
`squad` and `scouts` — and every one of its drops is below rank 25,000 by
construction, which is the range anyone browses.

A word is refused only when **neither casing** is a word, or German's own capitalization
decides vocabulary questions. French's ligature is settled before the gate. The corpus writes
`oeil`, `coeur` and `soeur`, the dictionary holds `œil`, `cœur` and `sœur`, and `œ` is on no
keyboard. `FILTER-15` sums each into its ligature spelling first, so the gate never meets
`coeur` — see "Spellings of another orthography".

The cost in German is the ~11% it takes with them: real words the dictionary lacks, such as
`Viech`, `Klunker` and `rabauke`. Pre-1996 spellings such as `daß` are not among them:
`FILTER-15` sums them into the current spelling first.

A spell checker cannot be the judge of a name, and neither can `names.txt`, which is where
`NAME_RANK_FLOOR` already conceded the point. The Portuguese dictionaries hold `john`, `jack`
and `michael`, so the checker vouches for them as readily as the gazetteer refuses to.

### What it does language by language

German's ~89% is no guide to the rest, so each was measured the same way: dump the
drop list, bucket it by CEFR band, and hand-audit ~20 random words a band. An evenly-spaced
sample lies — it reads near-perfect where a random one reads 85–90%.

| | en | es | fr | de | pt | it |
| --- | --- | --- | --- | --- | --- | --- |
| Dropped below 25,000, roughly | 1,000 | 7,000 | 6,000 | 5,000 | 7,000 | 6,000 |
| Junk, in a hand-audit | ~85% | 92% | 94% | ~89% | 85% | 97% |

Every one of them is dominated by the same two kinds: untranslated English, and the names the
gazetteer's four-way test spared. What differs is the third kind and the cost:

| Language | The third kind of junk | What it takes with them |
| --- | --- | --- |
| en | Contraction debris the tokenizer left: `didn` inside the top 100, `doesn`, `isn`, `wouldn`, `hasn` and about ten more inside the top 1,000 | `tv`, `snuck`, `meds`, `arse` — abbreviations and the informal. Its drop is the smallest because SUBTLEX is curated |
| es | Accentless spellings: `aqui`, `asi`, `estan`, `habia` | Enclitic verb forms (`vámonos`, `llevémoslo`, `págame`), diminutives (`amiguito`, `bolsitas`), loanwords `picnic`, `surf`, `beicon` |
| fr | Accentless spellings: `ca`, `plait`, `ecoutez`, `etais` | The 1990 rectifications, which the *classique* list refuses: `diner`, `entrainement`, `traitres` |
| pt | The pre-AO90 orthography: `exactamente`, `acção`, `directo`, `objecto` | About half of those spellings have no reformed twin in the list, so they go outright: `correcto`, `acto`, `efectuar`. The others keep their twin: `ação`, `exatamente`, `diretor` |
| it | Accent-stripped duplicates, and almost nothing else: `perche`, `piu`, `gia`, `citta`, `realta`, `verita` | Almost nothing, which is why it audits at 97%. `più` and `può` are the exception: neither has an accented entry, so the word leaves as an entry and stays only as a redirect, `più` → `molto` |

| Measured and rejected | Why |
| --- | --- |
| Asking about the all-caps spelling too | It would keep `tv`, `gps`, `dvd` and the real acronyms `EEUU`, `OTAN`, `VIH`, `IVA` — and with them French's `ok` and `ca`, and German's pre-1996 `ungewiß`, `bewußt`, `anschluß`, `rußland`, because uppercase `ß` is `SS`. It would change German's list for junk it does not have |

## Which word a form belongs to

michmech's list has two faults that `FILTER-3` does not reach. It files a form under several
words, in alphabetical order, so Italian `detto` went to `dettare` before `dire`. It also
lacks many invariable words, and files them only as a form of something else: Spanish `para`
under `parar`, French `dans` under `dan`, Spanish `cinco` under `cincar`. Both faults put rare
verbs in A1. `FILTER-20` answers the first and `FILTER-21` the second.

Scored on 2026-12-31 against the Universal Dependencies treebanks, on the 5,000 most frequent
forms of the subtitles. Pronouns, determiners and auxiliaries are left out, because the
treebanks lemmatize them by conventions of their own. The figures are the share of uses filed
under the treebank's lemma:

| | es | fr | pt | it |
| --- | --- | --- | --- | --- |
| First lemma wins | 91.6% | 91.1% | 90.8% | 93.5% |
| Both rules and the exceptions | 95.7% | 95.7% | 96.6% | 96.6% |

| Load-bearing detail | Why |
| --- | --- |
| The frequency compared is that of the lemma's own spelling, before any merge | A merged rank counts the forms in question. That tiebreak was measured and is worse: it sends `traiciones` to `traicionar` |
| Wiktionary's invariable words come from `build:lexicon` | Only a sense that defines the word counts, not one that says "form of" |
| `exceptions` holds the forms the rules get wrong (`FILTER-22`) | Italian `fa` is also "ago", and Spanish `he` is also an adverb, but nearly every use is the verb. It also holds common words that neither source files rightly, such as French `cela`, which the list puts under `celer`. Read the moved words by hand after a change here: the scores did not show French `nous` going to `le` |
| German and English have exceptions too | Neither takes the two rules, so the first lemma wins there. It sends `wegen` to `Weg`, `trotz` to `trotzen` and `media` to `medium` |
| How the exceptions were found | Each is a common word that Wiktionary heads and the lemma list does not, and that is written more often than the word it merged into. They were then chosen by hand |

| Measured and rejected | Why |
| --- | --- |
| `FILTER-20` in German | It fixed 2 common forms and broke 22, since the list heads `kleine` and `neue` beside `klein` and `neu` |
| `FILTER-21` in English | It fixed 5 and broke 28. Wiktionary files `came` as a preposition and `days` as an adverb |

| Known cost | Detail |
| --- | --- |
| Pronouns still merge | es `usted` counts for `tú`, and fr `je` for `il`. French `nous` and `vous` are exceptions, because `FILTER-20` would send them to `le` |
| Feminine nouns still merge | es `señora` counts for `señor`, and fr `amie` for `ami`. That is how the lemma lists file them |
| English adjectives in `-ing` and `-ed` still merge | `interesting` counts for `interest` |
| Some participles hold their own entry | Italian `finita` counts for `finito`, which the list heads beside `finire` |

### German forms that the list heads

michmech heads `gesagt`, `kleinere` and `versuchte` beside `sagen`, `klein` and `versuchen`. By
`FILTER-3` alone, about 7,000 inflected forms hold an entry in German's list, which is about one
word in seven from B1 to C2. `FILTER-23` merges such a form into its base word.

Scored on 2027-01-01 on the same treebank test, with the exceptions counted too:

| German | Without | With |
| --- | --- | --- |
| Share of uses filed rightly | 94.4% | 97.0% |
| Share of the common forms filed rightly | 86.2% | 93.1% |

| Load-bearing detail | Why |
| --- | --- |
| Wiktionary must not head the word | `verrückt` and `bekannt` are adjectives of their own. A reader looks them up as such |
| The base word is followed to its end | `versuchte` is filed under `versucht`, which is itself a form of `versuchen` |
| A noun made from the adjective is no second base word | `falsche` is filed under `falsch` and under the noun `Falscher` |
| The base word must be written `FOLD_MIN_RATIO` times as often as the next one | `getroffen` is filed under `treffen` and the rare `triefen`. With a smaller ratio, `verbracht` would go to `verbrechen` |
| Names and places keep their entry | `Bayern` is also the plural of `Bayer` |
| A word written `FORM_MAX_RATIO` times as often as its base keeps its entry, unless it starts with the base | `Tim` is filed under the verb `timen` |
| The spell checker must accept the base word | Wiktionary files `letzt` under `letzen` alone |
| The forms of an exception follow it | `gedachten` is filed under `gedacht`, which the exceptions send to `denken` |

| Known cost | Detail |
| --- | --- |
| A form with two likely base words keeps its entry | `besuchte` is a form of `besuchen` and of `besucht`. The common ones are exceptions |
| A participle that Wiktionary heads keeps its entry | `gemacht` and `verletzt` |

## Truncated lemma stems

michmech headwords some German determiners and adjectives on a bare stem — `jed` for
jede/jedem/jeden/jeder, `ander`, `beid`, `mehrer`. The own-entry rule (`FILTER-3`) then
hands every inflection to it. `FILTER-8` is the rule; the entry moves to whichever form the
corpus writes.

**The corpus cannot referee this on its own**, which is the trap. A German adjective is
nearly always written declined, so bare `afrikanisch` occurs twice in a million sentences
where `jed` occurs three times — and a rule reading only corpus counts "repairs"
`afrikanisch` to `afrikanischen`, replacing a real word with an inflected one. The
dictionary is what separates them, so a headword moves only when Hunspell says it is not
a word. That is why this needs `spellDict` rather than the casing corpus alone.

| Limit | Detail |
| --- | --- |
| The repair picks the corpus-dominant form | The citation form for `jed` → `jeder`, but not for `ander` → `anderen`. Both are real words, so the wart is cosmetic |
| A headword whose forms do not all extend it is left alone | A different defect: michmech maps *both* `Dach` and the past tense of `denken` onto `dachen`, and there is no splitting that from the list. The spell gate above drops `dachen` instead |

### A headword with a single form

michmech files some words alone under a headword that is no word. French `aujourd'hui` is
the one under `aujourd'huie`. The spell gate drops the headword, and the frequency summed
onto it went with it, so the list lost a word the subtitles hold over 100,000 times.

Such an entry moves to its form when three things hold. Hunspell refuses the headword.
Wiktionary heads the form. No other headword of the list claims the form.

The entry goes to another word in one case. The headword may be the lemma Wiktionary files
the form under, with its accents lost. The entry then goes to that lemma. pt `juniores` is
filed under `junior` alone, and Wiktionary files it under `júnior`, so its counts join
`júnior`.

| Detail | Why |
| --- | --- |
| Wiktionary has to head the form | Hunspell lacks many real singulars. Without this, es `biocombustible` and `ahorrista` would become their plurals |
| No other headword may claim the form | Otherwise a misspelt headword gives a plural an entry of its own beside its singular. it `servizo` would make `servizi` an entry beside `servizio`, and en `cooky` would do the same for `cookies` |
| Wiktionary's other lemma counts only when the headword is that lemma without accents | Wiktionary also files fr `mare`, a pond, as a form of the verb `marer`. Any other lemma would take `mare` there and drop it 2,400 places |
| Wiktionary's headwords are read with the straight apostrophe | The lists write `aujourd'hui`, and Wiktionary writes `aujourd’hui`. Read as it is written, no headword with an apostrophe would ever match |
| Most repairs are words used in the plural | it `mutande`, `esequie`, `fauci`; en `measles`, `memorabilia`, `tapas`; es `comicios`, `termas` |

| Measured and rejected | Why not |
| --- | --- |
| Every lone form | About 470 repairs across the six languages, many of them a real singular turned plural |
| Every lone form that does not extend its headword | It still takes misspelt headwords to plurals that sit beside their singulars, as with `servizi` and es `guiones` |

## Spellings of another orthography

German has two spellings beside the standard one. Switzerland writes `ss` for every `ß`, and
German itself wrote `ß` for some `ss` before 1996. The subtitles write both. Left alone,
`grosse` counted for `Gros`, whose form it also spells, and lifted it to rank 2,000.
`strasse` did the same for `Strass`, a rhinestone. And `Grossvater` and `bewußt` held
entries beside `Großvater` and `bewusst`.

French writes `oe` for `œ`, since no keyboard has the ligature, and the subtitles write both.
`coeur` and `cœur` held two entries, and so did about 40 other words, `œil`, `sœur` and
`belle-sœur` among them. Each now holds one, and `cœur` rises from rank 512 to 286.

`FILTER-15` is the rule, and `respell` names the pairs. A token the spell checker refuses
moves its counts to a spelling with `ss` and `ß` swapped, if the checker takes that one.
The lemma list's headwords move the same way, since it heads `blasse` and `blassen` under
`blaß`.

| Detail | Why |
| --- | --- |
| The spell checker decides, not the pair alone | It takes both `Busse` and `Buße`, and both `Masse` and `Maße`, so none of them moves. Each is a word. French `moelle` and `coexister` are written with `oe`, and stay |
| In German, the spelling moved into must be written at least as often, or not at all (`rarer`) | A respelling is the rarer way to write a German word. The subtitles write the name `Russ` nearly five times as often as `Ruß`, and moving it lifted `Ruß` about 12,000 places |
| A spelling nobody writes may take the counts | The limit keeps a token out of another word in use, and a spelling nobody writes is none. Switzerland writes no `ß`, so a word only Swiss sources use has no `ß` spelling to outnumber its `ss` one. `ostpreussische` makes `ostpreußisch` an entry, and `geschweisst` lifts `geschweißt` nearly 5,000 places. Austrian `dreigeschoßige` lifts `dreigeschossig` too |
| Not in French | No keyboard has `œ`, so `belle-soeur` and `écoeurant` are written more often than their ligature spellings. Held to `rarer`, they stay apart, and the spell gate drops them with their counts. `belle-sœur` then falls from rank 6,941 to 10,276 |
| The check also stops a wrong turn of the checker's | It refuses the current `Gutenachtkuss` and takes the old `Gutenachtkuß`. The old one is hardly written, so nothing moves |
| It runs before the merge | A respelt form then counts for its own word. Run after, `grosse` would already sit under `Gros` |

| Measured and rejected | Why not |
| --- | --- |
| French `ae` for `æ` | French writes `supernovae`, `personae` and `ex aequo`, though its checker takes only the ligature. The pair also moved the bare token `ae` and the name `Laetitia` |

| Known cost | Detail |
| --- | --- |
| A street name can move into a Swiss spelling | The checker refuses `Müllerstraße` and takes `Müllerstrasse` as `Müllers` and `Trasse`, a route. No such move reaches the list, since the gate past rank 25,000 drops each one |
| A word only Swiss sources write can still be missing | `großherzoglich` and `Korngröße` take the Swiss counts. Past the gate nothing vouches for either, so neither holds an entry |
| `russes` counts for `Ruß` | It may be the name `Russ` or French, as well as a Swiss form of `Ruß`. It lifts `Ruß` about 600 places |

## Personal names

Names like "Ahmed", "Moretti" and "Kendra" crowd subtitle corpora without being
vocabulary. A word is dropped only when all four tests agree.

| Test | Spares |
| --- | --- |
| In the `names.txt` gazetteer | |
| Absent from the language's lemma list | Surnames that are also words: "Koch", "Berg" |
| Capitalized mid-sentence | Lowercase function words that collide with short names: "in", "von", "man" |
| Rarely preceded by a determiner | Ordinary nouns michmech lacks, which surname lists are full of: "Kuss", "Fass", "Geduld", "Sheriff" |

The top `NAME_RANK_FLOOR` (1,000) is exempt, because a hit there is likelier a loanword
noun than a name. A language without a `casingFile` is skipped, since the gazetteer alone
would eat "que", "por", "he" and "she".

The name filter also spares a place (`FILTER-14`). The surname list holds country names:
`england`, `france` and `india` (en), `españa` and `francia` (es), `italia` and
`inghilterra` (it). English writes `France` and `India` without an article, so the
determiner test cannot spare them. `build:lexicon` reads which names each Wiktionary files
as a place and which as a person. The name filter keeps a country or a continent. It also
keeps a place that Wiktionary never files as a person.

| Detail | Why |
| --- | --- |
| A country or a continent counts even where it is also a person's name | Spanish Wiktionary files `España` and `Francia` as surnames too, and English files `France` and `India` as given names |
| A city that is also a person's name is still dropped | `Washington` and `Jackson`. Nothing in the entry says which reading a list means |
| Italian's "Nomi propri" marks no one as a person | The Italian edition files every proper noun there, `Italia` included |
| Portuguese has no places | Its edition files names as plain nouns, `Joaçaba` as much as `Lisboa`. The determiner test already spares Portuguese countries |
| The name test reads the lemma list alone | Wiktionary files many surnames as rare common words, `granger` and `galloway`, which would spare them |

## Display casing

Measuring mid-sentence capitalization needs no per-language rules and gets the right
answer in every language.

| Outcome | Examples |
| --- | --- |
| Capitalized | German nouns and names: `Wasser`, `Berlin`. Proper nouns anywhere: `Roma`, `Lisboa`, `London`, `Dios` |
| Lowercase | Verbs and pronouns. es `lunes`, `enero`, `español`; it `lunedì`, `gennaio` |

The lemma list is the authoritative fallback for the rare tail. The stored `ranked` words
carry display casing, and every lookup in `bands.ts` keys on lowercase, so search and
typeahead stay case-insensitive. A language without a `casingFile` stays lowercase; all
six have one.

## CEFR bands

The thresholds are `BAND-1`, and `BAND-2` is that every language uses them unchanged. No graph
and no external dictionary is involved. Past C2 sits `rare` ("Rare · beyond C2"), open-ended
at `max: null`.

| Detail | Why |
| --- | --- |
| Tops roughly double, so C2 ends at 50k | Rather than running open-ended to the end of the list |
| `rare` past it is open-ended | It is what lets `getWord` assert a band exists at every rank — keep `max: null` on whichever band is last |
| **No list reaches it** | Every list ends at rank 50,000 (`BAND-16`). German's compounds and English's written tail would otherwise run far past it |

**No language has a CEFR source of its own.** The whole calibration is one English
measurement, and the rest is reuse:

| Element | Where it comes from |
| --- | --- |
| The A1 to B2 medians, A1≈635 A2≈2275 B1≈4692 B2≈8394 | The CEFR-J Wordlist, English. Which version was used at calibration time was not recorded |
| The C1 and C2 tops | Nothing external. CEFR-J stops at B2, so 25k and 50k extrapolate the doubling trend |
| CEFR itself | No vocabulary at all. The framework specifies ability, not words, so every CEFR word list is a third party's construction and there is no ground truth under the labels |

**How far the reuse holds was measured once**, against the CEFR-J Wordlist 1.5 plus the
Octanove C1/C2 profile 1.0 (`openlanguageprofiles/olp-en-cefrj`), on the 8,259 of its 8,690
single-word headwords that the English artifact holds:

| Measure | Value |
| --- | --- |
| Spearman ρ (frequency rank, profile level) | 0.71 |
| The band `BAND-1` assigns is the profile's | 38% |
| Within one band | 84% |
| Ceiling for any one-band-per-word scheme, scored per (headword, pos) sense | 92% |
| Refitting all five thresholds to the profile | 38% → 43%, and A2 and C1 collapse to slivers |

So the thresholds are leaving almost nothing on the table — the ceiling is the signal, not
the calibration. Both figures are floors, since error in either variable attenuates the
correlation, and neither variable is ground truth: the rank is exact about the artifact and
an estimate about the language. The misses are register, in both directions. The profile
calls `volleyball`, `aeroplane`, `jewellery` and `seventy` A1 where the corpus ranks them
past 7,000, and calls `corpse`, `convict` and `trauma` C1 where subtitles put them inside
3,000. A1 words carrying one of the profile's syllabus-topic tags have median rank 1,154
against 449 for the untagged, which is that difference made countable.

The profiles are not committed, so this run is not reproducible from the repo. It predates
the spell gate.

On 2026-11-21 the profiles were scored again, counting a word the list lacks as past C2
rather than leaving it out, so the figures are lower than the ones above. The subtitles alone
give ρ 0.73, 34.7% exact and 79.9% within one band. Both sources give 0.74, 35.9% and 81.5%.
The median rank of each level's words:

| | A1 | A2 | B1 | B2 | C1 | C2 |
| --- | --- | --- | --- | --- | --- | --- |
| Subtitles alone | 767 | 2,135 | 4,114 | 7,441 | 12,201 | 18,451 |
| Both sources | 779 | 2,030 | 3,723 | 6,687 | 11,517 | 17,751 |
| Top of the band | 1,000 | 3,000 | 6,000 | 12,000 | 25,000 | 50,000 |

Octanove's C2 words sit inside our C1 either way. The C1 and C2 tops are the extrapolated
ones, and moving them is a decision of its own.

Comparing one language against another through the bands is the weaker reading. The six
agree almost everywhere, and where they disagree it is usually a word within 20% of a
threshold: en "green" sits just inside A1, and es "verde" just past it in A2. The rank in the
tooltip is what tells that apart from a real difference, like it "parete" well inside A2.
