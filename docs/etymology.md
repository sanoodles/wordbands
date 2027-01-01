# Why the etymology link opens the dictionary it does

`ETYM-1` to `ETYM-4` are the rules, and `ETYMOLOGY` in `languages.ts` holds one dictionary
per language.

Measured on 2026-10-03, on 10 random words per CEFR band from A1 to C2, 60 per language.
The last column is the same sample against English Wiktionary, the one source that covers
all six languages. Latin is not among them:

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
