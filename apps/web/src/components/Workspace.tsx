"use client";

import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { SegmentedControl, Tooltip } from "@frontify/fondue/components";
import BandBrowser from "@/components/BandBrowser";
import CefrBadge from "@/components/CefrBadge";
import DefiningScatter from "@/components/DefiningScatter";
import LangSelect from "@/components/LangSelect";
import NewTabHelp, { NEW_TAB_HELP } from "@/components/NewTabHelp";
import WordCard from "@/components/WordCard";
import WordSearchBox from "@/components/WordSearchBox";
import type { BandView, WordBands } from "@/lib/types";
import {
  DEFAULT_SOURCE,
  DEFINING_LEVEL_COUNT,
  englishName,
  etymologyHref,
  etymologyLang,
  hasDefining,
  hasWiktionary,
  hasWiktionaryFallback,
  isSourceLang,
  lettersStoodIn,
  SOURCE_LANGS,
  SOURCE_LANG_META,
  type DefiningLang,
  type SourceLang,
  type TargetLang,
} from "@/lib/languages";
import { sourceLang, targetLang } from "@/lib/geo";
import { baseLang } from "@/lib/translate";
import { pageTitle, readScenario, writeScenario } from "@/lib/scenario";
import {
  HERO,
  HERO_ROW,
  OUT_LINK,
  PANEL,
  PANEL_LANG,
  SEARCH_PLACEHOLDER,
  SEARCH_SECTION,
  SECTION_HEADING,
} from "@/components/panel";

// Expanded forms for the abbreviations we show (WCAG 3.1.4). Each reads inside the
// sentence right after its abbreviation, so none of them repeats it or its version.
const CEFR_TITLE = "Common European Framework of Reference for Languages";
const CEFRJ_TITLE = "a Japanese version, which splits the levels more finely";
const CC_BY_SA_TITLE = "Creative Commons Attribution-ShareAlike";
const ODBL_TITLE = "Open Database License";

// Ancillary data sources not tied to one language's frequency list.
const LEMMA_URL = "https://github.com/michmech/lemmatization-lists";
const LEIPZIG_URL = "https://wortschatz.uni-leipzig.de/en/download";
const LATINISE_URL = SOURCE_LANG_META.la.corpus.url;
const TRANSLATE_URL = "https://translate.google.com/";
const WIKTEXTRACT_URL = "https://kaikki.org/";
const CC_BY_SA_URL = "https://creativecommons.org/licenses/by-sa/4.0/";
const ODBL_URL = "https://opendatacommons.org/licenses/odbl/1-0/";
const WORDFREQ_URL = "https://github.com/rspeer/wordfreq";
// wordfreq's terms ask for Google Books Ngram's acknowledgement with this link.
const NGRAM_URL = "https://books.google.com/ngrams";

// The works the defining levels' method follows.
const BLONDIN_MASSE_URL = "https://aclanthology.org/W08-2003/";
const VINCENT_LAMARRE_URL = "https://doi.org/10.1111/tops.12211";
const SEIDMAN_URL = "https://doi.org/10.1016/0378-8733(83)90028-X";

// Persisted picks, so a returning learner lands back where they left off. A shareable
// URL (see lib/scenario) takes precedence over these when present; where neither says
// anything, the client's country seeds the source language (see lib/geo).
const SOURCE_KEY = "wordbands:source";
const TARGET_KEY = "wordbands:target";

// What the typeahead would have offered for a word the dictionary does not hold. The
// suggest index folds diacritics, so this is what answers a spelling typed without them.
async function nearestWord(term: string, source: SourceLang): Promise<string | null> {
  try {
    const res = await fetch(`/api/suggest?q=${encodeURIComponent(term)}&source=${source}`);
    if (!res.ok) return null;
    const words = (await res.json()) as string[];
    const first = words[0];
    return first && first.toLowerCase() !== term ? first : null;
  } catch {
    return null; // offline: the message stands on its own
  }
}

const browserLang = () =>
  baseLang(typeof navigator !== "undefined" ? navigator.language : "en");

// The workspace is client-only (see WorkspaceClient), so localStorage is available at
// first render — read it in the state initializers to avoid a default-value flash.
function storedSource(): SourceLang | null {
  try {
    const s = window.localStorage.getItem(SOURCE_KEY);
    if (s && isSourceLang(s)) return s;
  } catch {
    /* storage unavailable */
  }
  return null;
}
function storedTarget(): TargetLang | null {
  try {
    const s = window.localStorage.getItem(TARGET_KEY);
    if (s) return baseLang(s);
  } catch {
    /* storage unavailable */
  }
  return null;
}

const SOURCE_OPTIONS = SOURCE_LANGS.map((code) => ({
  code,
  name: SOURCE_LANG_META[code].name,
}));

// A dropdown, not a segmented control: the language is picked once and then left
// alone, so it doesn't deserve a row of always-visible buttons.
function SourceSelect({
  value,
  onChange,
}: {
  value: SourceLang;
  onChange: (l: SourceLang) => void;
}) {
  return (
    <LangSelect
      label="Source language"
      // A pick moves focus into the search field, which WCAG 3.2.2 allows only where the
      // move was advised beforehand. A description is read on focus, so it arrives while
      // the menu is still closed; the field itself is read after the move has happened.
      describedBy="lang-help"
      value={value}
      options={SOURCE_OPTIONS}
      onChange={onChange}
    />
  );
}

// Sits between the two panels: a vertical divider control on a wide screen, a
// horizontal one where they stack — hence the arrow turning with the breakpoint.
const SWAP =
  "tw-flex tw-h-11 tw-w-11 tw-items-center tw-justify-center tw-rounded-full tw-border " +
  "tw-border-line-subtle tw-bg-surface tw-text-large tw-text-secondary tw-transition-colors " +
  "hover:tw-border-line hover:tw-text-primary " +
  "aria-disabled:tw-cursor-not-allowed aria-disabled:tw-opacity-40 " +
  "aria-disabled:hover:tw-border-line-subtle aria-disabled:hover:tw-text-secondary";

const SOURCE_NAMES = SOURCE_LANGS.map((c) => SOURCE_LANG_META[c].name).join(", ");

// Underlined standing, unlike a term on the card: this one is the only way out of the
// message it sits in, so it has to read as something to press.
const NEAR_MATCH = "tw-cursor-pointer tw-font-medium tw-underline tw-underline-offset-4";

/**
 * Study what you were translating into. Only the indexed languages can be a source,
 * so a target outside them leaves this inert rather than absent — a control that vanishes
 * as the target changes is harder to understand than one that explains.
 */
function SwapButton({ enabled, onSwap }: { enabled: boolean; onSwap: () => void }) {
  const reason = `Only ${SOURCE_NAMES} can be a source language`;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        {/* A wrapper for the reason CefrBadge gives: the tooltip would join the button's
            description, and it only repeats the name. */}
        <span className="tw-flex">
          {/* aria-disabled, not disabled: it stays focusable, so the reason is reachable. */}
          <button
            type="button"
            aria-disabled={!enabled}
            // The reason rides in the name, the one channel that survives browse mode —
            // the same trade CefrBadge makes.
            aria-label={
              enabled ? "Swap the source and target languages" : `Swap languages — ${reason}`
            }
            className={SWAP}
            onClick={() => enabled && onSwap()}
          >
            <span aria-hidden="true" className="tw-rotate-90 min-[860px]:tw-rotate-0">
              ⇄
            </span>
          </button>
        </span>
      </Tooltip.Trigger>
      <Tooltip.Content>{enabled ? "Swap languages" : reason}</Tooltip.Content>
    </Tooltip.Root>
  );
}

function ViewToggle({
  view,
  source,
  onChange,
}: {
  view: BandView;
  source: SourceLang;
  onChange: (v: BandView) => void;
}) {
  return (
    <div>
      <SegmentedControl.Root aria-label="Band view" value={view} onValueChange={(v) => onChange(v as BandView)}>
        {/* Tooltip wraps the item itself — nesting a focusable inside the radio would
            be invalid, so we follow Fondue's SegmentedControl + Tooltip pattern.
            `aria-label` is not on Item's typed surface but is spread onto the button;
            without it the name doubles, since Fondue stacks an active and an inactive
            copy of the label to reserve the bold width and hides neither from AT. */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <SegmentedControl.Item value="cefr" {...({ "aria-label": "CEFR" } as object)}>
              CEFR
            </SegmentedControl.Item>
          </Tooltip.Trigger>
          <Tooltip.Content>{`${CEFR_TITLE} (CEFR) level`}</Tooltip.Content>
        </Tooltip.Root>
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <SegmentedControl.Item value="freq" {...({ "aria-label": "Frequency" } as object)}>
              Frequency
            </SegmentedControl.Item>
          </Tooltip.Trigger>
          <Tooltip.Content>
            How often the word appears in{" "}
            {source === "la" ? "Latin texts of every period" : "subtitles, books, news and web pages"}
          </Tooltip.Content>
        </Tooltip.Root>
        {/* @spec BAND-11 */}
        {hasDefining(source) && (
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <SegmentedControl.Item value="defining" {...({ "aria-label": "Defining level" } as object)}>
                Defining level
              </SegmentedControl.Item>
            </Tooltip.Trigger>
            <Tooltip.Content>
              How often the dictionary uses the word to explain other words
            </Tooltip.Content>
          </Tooltip.Root>
        )}
      </SegmentedControl.Root>
    </div>
  );
}

// Data sources credited beneath the browser. All of them, in full, so the attribution
// stays complete regardless of the active view — the ranking (frequency +
// lemmatization), the CEFR calibration, display casing, the defining levels with
// the works their method follows, and the word translations.
// Same tab, not a new one: the whole scenario rides in the query string, so Back
// restores the word, view and band the reader left.
const CORPUS_LINK = "tw-underline hover:tw-text-primary";

function DefiningTerms({ source }: { source: DefiningLang }) {
  const levelCount = DEFINING_LEVEL_COUNT[source];
  return (
    <>
      <dt className="tw-font-medium">Defining vocabulary</dt>
      <dd className="tw-mb-2 tw-ml-0">
        The words a dictionary uses to write its own entries. D1 is the core of that set.
        D{levelCount} is never used to explain a word outside D{levelCount}.
      </dd>
      <dt className="tw-font-medium">K-core decomposition</dt>
      <dd className="tw-mb-2 tw-ml-0">
        How the {levelCount} levels are worked out. It reads the dictionary as a network of
        which word explains which, then peels it one layer at a time. Each layer is one
        level.
      </dd>
    </>
  );
}

/**
 * The terms the page uses that a learner has no reason to know (WCAG 3.1.3). Folded,
 * because it answers a question most readers never ask, and sitting under the credits
 * because that is the block the terms come from.
 */
function Glossary({ source }: { source: SourceLang }) {
  // Line height inline, on the whole block: Fondue's x-small token sets 1.33 and a
  // utility class loses to it — which is 1.4.8 for the prose, and 2px off the summary's
  // 44px target for the control.
  return (
    <details
      className="tw-mt-1 tw-max-w-[65ch] tw-body-x-small text-muted-aaa"
      style={{ lineHeight: 1.5 }}
    >
      {/* 13px of padding on an 18px line is the 44px target of WCAG 2.5.5. */}
      <summary className="tw-cursor-pointer tw-py-[13px] marker:tw-text-current">
        What these words mean
      </summary>
      <dl className="tw-m-0">
        {source !== "la" && (
          <>
            <dt className="tw-font-medium">Lemmatization list</dt>
            <dd className="tw-mb-2 tw-ml-0">
              A list of which words are forms of which. It is what puts “ran” under “run”, so
              the two count as one word here.
            </dd>
            <dt className="tw-font-medium">Display casing</dt>
            <dd className="tw-mb-2 tw-ml-0">
              Whether a word takes a capital letter. We measure it from how the corpus writes
              the word in the middle of a sentence.
            </dd>
          </>
        )}
        <dt className="tw-font-medium">Frequency rank</dt>
        <dd className="tw-mb-2 tw-ml-0">
          A word’s place in the list, most common first. Rank 1 is the commonest word.
        </dd>
        {hasDefining(source) && <DefiningTerms source={source} />}
      </dl>
    </details>
  );
}

/** How the levels are estimated, which every language shares. */
function CefrCredit({ source }: { source: SourceLang }) {
  return (
    <>
      CEFR ({CEFR_TITLE}) levels are estimated from frequency. The band boundaries are calibrated to the{" "}
      <a className={CORPUS_LINK} href="https://www.cefr-j.org/">
        CEFR-J
      </a>{" "}
      ({CEFRJ_TITLE}) wordlist up to B2
      {source === "la" ? null : " and extrapolated above it"}
      .{" "}
      {source === "en" ? null : <>The boundaries were measured for English and reused for {englishName(source)}. </>}
    </>
  );
}

/** @spec CREDIT-7 */
function LatinCredit() {
  const { corpus } = SOURCE_LANG_META.la;
  return (
    <>
      Word frequencies and base forms come from the{" "}
      <a className={CORPUS_LINK} href={corpus.url}>
        {corpus.name}
      </a>{" "}
      (McGillivray, 2026), which holds Latin texts of every period. <CefrCredit source="la" />
      The list of words, their forms and their definitions come from the Latin entries of the{" "}
      <a className={CORPUS_LINK} href="https://en.wiktionary.org/">
        English Wiktionary
      </a>
      , extracted by{" "}
      <a className={CORPUS_LINK} href={WIKTEXTRACT_URL}>
        Wiktextract
      </a>{" "}
      (Ylonen, 2022), with long definitions shortened. Both sources are under the{" "}
      <a className={CORPUS_LINK} href={CC_BY_SA_URL}>
        CC BY-SA 4.0
      </a>{" "}
      license ({CC_BY_SA_TITLE}).
    </>
  );
}

function CorpusCredit({ source, target }: { source: SourceLang; target: TargetLang }) {
  const { corpus } = SOURCE_LANG_META[source];
  const name = englishName(source);
  return (
    <>
      {/* Every abbreviation here expands in the sentence itself (WCAG 3.1.4). A title on
          an <abbr> reaches neither touch nor the keyboard, and Chrome leaves it out of
          the link's name — so it was a mechanism for nobody. */}
      Word frequencies are the mean of{" "}
      <a className={CORPUS_LINK} href={corpus.url}>
        {source === "en" ? "SUBTLEX-US" : corpus.name}
      </a>
      {source === "en" ? " (US-English word frequencies from film subtitles; Brysbaert & New, 2009)" : " from film and TV subtitles"}{" "}
      and{" "}
      {/* @spec CREDIT-6
          wordfreq's terms: its data is CC BY-SA 4.0, the SUBTLEX authors are credited and
          SUBTLEX is said to be freely available, and Google Books Ngram is linked. */}
      <a className={CORPUS_LINK} href={WORDFREQ_URL}>
        wordfreq
      </a>{" "}
      (Speer, 2022). wordfreq blends Wikipedia, news, web text, subtitles and books from{" "}
      <a className={CORPUS_LINK} href={NGRAM_URL}>
        Google Books Ngram
      </a>
      . Its subtitles include the freely available SUBTLEX lists of Brysbaert et al. Its data is
      under the {CC_BY_SA_TITLE} 4.0 license. Inflections are merged onto their base form via a{" "}
      {/* @spec CREDIT-4 */}
      <a className={CORPUS_LINK} href={LEMMA_URL}>
        lemmatization list
      </a>{" "}
      (
      <a className={CORPUS_LINK} href={ODBL_URL}>
        ODbL 1.0
      </a>
      , the {ODBL_TITLE}) and the {name} Wiktionary. <CefrCredit source={source} />
      {/* @spec CREDIT-3 */}
      Display casing is measured from the{" "}
      <a className={CORPUS_LINK} href={LEIPZIG_URL}>
        Leipzig Corpora
      </a>
      .{" "}
      {/* @spec CREDIT-1, CREDIT-2 */}
      Defining levels are computed from the{" "}
      <a className={CORPUS_LINK} href={`https://${source}.wiktionary.org/`}>
        {name} Wiktionary
      </a>{" "}
      (
      <a className={CORPUS_LINK} href={CC_BY_SA_URL}>
        CC BY-SA 4.0
      </a>
      , {CC_BY_SA_TITLE}), extracted by{" "}
      <a className={CORPUS_LINK} href={WIKTEXTRACT_URL}>
        Wiktextract
      </a>{" "}
      (Ylonen, 2022). The definitions are read as a graph of which word defines which, as in{" "}
      <a className={CORPUS_LINK} href={BLONDIN_MASSE_URL}>
        Blondin Massé et al. (2008)
      </a>{" "}
      and{" "}
      <a className={CORPUS_LINK} href={VINCENT_LAMARRE_URL}>
        Vincent-Lamarre et al. (2016)
      </a>
      . The levels come from that graph&rsquo;s k-core decomposition (
      <a className={CORPUS_LINK} href={SEIDMAN_URL}>
        Seidman, 1983
      </a>
      ). Restricted defining vocabularies go back to West &amp; Endicott (1935) and the{" "}
      <cite>Longman Dictionary of Contemporary English</cite> (1978).{" "}
      Word translations come from{" "}
      <a className={CORPUS_LINK} href={TRANSLATE_URL}>
        Google Translate
      </a>
      {/* @spec CREDIT-5
          The source edition and the license are credited above, with the defining levels. */}
      {hasWiktionary(source, target) || hasWiktionaryFallback(source, target) ? (
        <>
          {hasWiktionary(source, target) ? ", and from" : ", and where it has none, from"} the
          translation tables of the {name} Wiktionary
          {target === "la" ? (
            <>
              , extracted and licensed the same way. The Latin terms are checked against the{" "}
              <a className={CORPUS_LINK} href={LATINISE_URL}>
                LatinISE corpus
              </a>{" "}
              (McGillivray, 2026), under the same license
            </>
          ) : (
            <>
              {" "}
              and the{" "}
              <a className={CORPUS_LINK} href={`https://${target}.wiktionary.org/`}>
                {englishName(target)} Wiktionary
              </a>
              , extracted and licensed the same way
            </>
          )}
        </>
      ) : null}
      .
    </>
  );
}

export default function Workspace({
  country,
  typedBefore = null,
}: {
  country?: string | null;
  /** What the reader typed into the server's field before this mounted, if anything. */
  typedBefore?: string | null;
}) {
  // A scenario carried in the URL wins over stored/default picks, so a shared deeplink
  // restores exactly what the sender saw. Read once, on mount.
  // @spec URL-5
  const initial = useRef(readScenario()).current;
  const browser = browserLang();

  const [source, setSourceState] = useState<SourceLang>(
    () => initial.source ?? storedSource() ?? sourceLang(country, browser) ?? DEFAULT_SOURCE,
  );
  const setSource = (l: SourceLang) => {
    setSourceState(l);
    try {
      window.localStorage.setItem(SOURCE_KEY, l);
    } catch {
      /* private mode / storage disabled — selection still applies for the session */
    }
  };

  // Target language, lifted out of the word card so it too rides in the URL. Only the
  // derived value steps aside from the source — an explicit pick is honoured as given.
  // Reading `source` here is safe: the initializer runs on the first render only.
  const [target, setTargetState] = useState<TargetLang>(
    () => initial.target ?? storedTarget() ?? targetLang(source, browser),
  );
  const setTarget = (l: TargetLang) => {
    setTargetState(l);
    try {
      window.localStorage.setItem(TARGET_KEY, l);
    } catch {
      /* private mode / storage disabled — selection still applies for the session */
    }
  };

  // The searched word drives the whole view, so its lookup lives here, above it. Only a link
  // names a word to open on. Without one the field opens empty.
  // @spec URL-13
  const openingWord = useRef(initial.word ?? "").current;
  const [query, setQueryState] = useState(typedBefore ?? openingWord);
  // Whether the field holds what the user typed, which a switch of language keeps.
  const typed = useRef(typedBefore !== null);
  const setQuery = (word: string) => {
    typed.current = false;
    setQueryState(word);
  };
  // With the language it was found in: the URL never pairs a word with another.
  const [info, setInfo] = useState<(WordBands & { source: SourceLang }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The nearest word the corpus does hold, offered inside a failed lookup's message
  // (WCAG 3.3.3). Typing folds diacritics, so "cordon" reaches "cordón" — Enter does not,
  // which is exactly the miss this answers.
  const [nearMatch, setNearMatch] = useState<string | null>(null);
  // True from the start where a link names a word, since the effect below looks it up on mount.
  const [loading, setLoading] = useState(() => openingWord.trim() !== "");
  // CEFR by default: a level is what a learner acts on, frequency the detail behind it.
  const [pickedView, setView] = useState<BandView>(() => initial.view ?? "cefr");
  // A language without defining levels shows CEFR, and the pick waits for one that has them.
  // @spec BAND-11
  const view = pickedView === "defining" && !hasDefining(source) ? "cefr" : pickedView;
  // The band tab the user explicitly picked; null follows the looked-up word's band.
  const [pickedBand, setBand] = useState<string | null>(() => initial.band ?? null);
  const band = view === pickedView ? pickedBand : null;
  // Bumped by a language switch: focus returns to the field, with the caret at the end.
  const [refocused, setRefocused] = useState(0);
  // The translation's leading term, reported by the card — what a swap lands on.
  const [glossTerm, setGlossTerm] = useState<string | null>(null);

  // Bumped by every lookup, so one that answers late cannot land over a newer one.
  // @spec URL-11
  const lookups = useRef(0);

  // The source is passed explicitly so a language switch looks up the right dictionary
  // without waiting for the state update to settle — hence the shadowing. `bandOverride`
  // restores a pinned band from a shared link; a normal lookup follows the word's own (null).
  // `onMiss` takes over from the error where the language lacks the word.
  const lookup = useCallback(
    async (
      raw: string,
      source: SourceLang,
      bandOverride: string | null = null,
      onMiss?: () => void,
    ) => {
      const id = ++lookups.current;
      const term = raw.trim().toLowerCase();
      // Nothing to look up is not a wait: `?word=%20` would otherwise leave the
      // card pending and the button disabled for good.
      if (!term) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/word/${encodeURIComponent(term)}?source=${source}`);
        if (id !== lookups.current) return;
        if (res.status === 404 && onMiss) {
          onMiss();
          return;
        }
        if (!res.ok) {
          setError(`"${term}" is not in the ${englishName(source)} word list`);
          const near = await nearestWord(term, source);
          if (id === lookups.current) setNearMatch(near);
          return;
        }
        const found = (await res.json()) as WordBands;
        if (id !== lookups.current) return;
        setError(null);
        setNearMatch(null);
        setInfo({ ...found, source });
        // Echo the corpus's display casing ("Plädoyer"), not the lowercased lookup key
        // — but only onto the word that was asked for. Typing carries on while a
        // lookup is in flight, and the field is the one thing the user is holding.
        setQueryState((q) => (q.trim().toLowerCase() === term ? found.word : q));
        setBand(bandOverride);
      } finally {
        if (id === lookups.current) setLoading(false);
      }
    },
    [],
  );

  // The word a link names, looked up once, with the band the link pinned.
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    if (openingWord) void lookup(openingWord, source, initial.band ?? null);
  }, [lookup, source, openingWord, initial.band]);

  // No word on the card, and nothing in flight that could land on it.
  const clear = () => {
    lookups.current++;
    setInfo(null);
    setError(null);
    setNearMatch(null);
    setLoading(false);
    setBand(null);
    setGlossTerm(null);
  };

  // The first write replaces the entry the page opened on, rather than adding one.
  // @spec URL-10
  const opening = useRef(true);
  // The query string of the entry on screen.
  const shown = useRef(window.location.search);

  // Mirror the scenario into the URL so learners can exchange deeplinks and step back
  // through it. Keyed on the looked-up word (not the in-progress query), and only pins a
  // band when it differs from the word's own — an unchanged band is already implied by
  // the word + view.
  // @spec URL-8, URL-12
  useEffect(() => {
    // Mid-lookup, the params pair a new choice with the old word: a page nobody saw.
    if (loading) return;
    // The card still holds a word of the language just left. With no word found at all, a
    // miss keeps the URL that asked for it.
    if (info ? info.source !== source : error) return;
    const anchor = info?.[view]?.key ?? null;
    writeScenario(
      { source, word: info?.word ?? "", target, view, band: band && band !== anchor ? band : null },
      opening.current ? "replace" : "push",
    );
    opening.current = false;
    shown.current = window.location.search;
  }, [source, target, view, band, info, loading, error]);

  // Name the word in the tab title too, so a pinned tab or a bookmark says which one.
  // After the URL above, since the browser titles whichever entry is current.
  useEffect(() => {
    document.title = pageTitle(info?.word);
  }, [info]);

  // Back and Forward land on an entry this page wrote, which names the whole scenario.
  // Once restored, the URL the page writes is the one it landed on, so it adds no entry.
  // @spec URL-9
  const restore = useEffectEvent(() => {
    const { search } = window.location;
    // A fragment link, such as the skip link, adds an entry with the same scenario.
    if (search === shown.current) return;
    shown.current = search;
    const s = readScenario();
    const to = s.source ?? source;
    const word = s.word ?? "";
    setSource(to);
    if (s.target) setTarget(s.target);
    if (s.view) setView(s.view);
    setQuery(word);
    setError(null);
    setNearMatch(null);
    if (!word) {
      clear();
    } else if (info?.source === to && info.word.toLowerCase() === word.toLowerCase()) {
      // Already on screen: nothing to look up, and nothing in flight may land over it.
      lookups.current++;
      setLoading(false);
    } else {
      void lookup(word, to, s.band ?? null);
    }
    // After `clear`, which drops the band.
    setBand(s.band ?? null);
  });
  useEffect(() => {
    const onPopState = () => restore();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const chooseSource = (l: SourceLang) => {
    if (l === source) return;
    // Studying what you were translating into: the target takes the language just left,
    // rather than translating the new source language into itself.
    if (l === target) setTarget(source);
    setSource(l);
    // The switch is a prelude to looking a word up in the new language. A word nobody
    // typed for it goes, and the field takes focus empty.
    const land = () => {
      setQuery("");
      clear();
      setRefocused((n) => n + 1);
    };
    // @spec LANG-2, LANG-3
    const word = typed.current ? query.trim() : "";
    if (!word) return land();
    // A word the language just left found is kept only where the new one has it too.
    const found = info?.source === source && info.word.toLowerCase() === word.toLowerCase();
    setRefocused((n) => n + 1);
    void lookup(word, l, null, found ? land : undefined);
  };

  // Whether the search field has room for the word's level beside it. Where it has not,
  // the card shows the level instead, so a narrow screen never loses it (WCAG 1.4.10).
  const [badgeFits, setBadgeFits] = useState(true);
  const canSwap = isSourceLang(target) && target !== source;

  // Study `to`, translating back into the language just left. Both languages move with
  // the word, so no render shows a word beside the wrong pair. No word lands on an empty field.
  const study = async (to: SourceLang, from: TargetLang, word: string) => {
    setSource(to);
    setTarget(from);
    setQuery(word);
    if (word) await lookup(word, to);
    else clear();
  };

  // Study the target language, translating back into the one just left. The word carries
  // over as its own translation where that is a word in the new language — a translation
  // can be a phrase ("to eat"), and phrases are not in the dictionary. Otherwise the field
  // is left empty.
  const swap = async () => {
    if (!canSwap || !isSourceLang(target)) return;
    const to = target;
    const from = source;
    setLoading(true);
    const asked = lookups.current;
    let word = "";
    const seed = glossTerm?.trim().toLowerCase();
    if (seed && !seed.includes(" ")) {
      try {
        const res = await fetch(`/api/word/${encodeURIComponent(seed)}?source=${to}`);
        if (res.ok) word = seed;
      } catch {
        /* offline: an empty field is still a valid landing place */
      }
    }
    // Whatever was asked for during the probe is newer than the swap.
    if (lookups.current !== asked) return;
    await study(to, from, word);
  };

  // The same move, aimed: the alternative that was clicked becomes the word being studied.
  // Unlike the swap above this needs no probe — the card only offers a term the target
  // language's own list vouched for, which is what gave it a level to show.
  const pickTerm = (term: string) => {
    if (!canSwap || !isSourceLang(target)) return;
    void study(target, source, term);
  };

  // Switching view shows the word's band in the new view — drop any pinned tab.
  const chooseView = (v: BandView) => {
    setView(v);
    setBand(null);
  };

  const sourceName = englishName(source);
  // The card's word, in the language it was found in, which a switch still in flight is not.
  const etymWord = info?.word ?? query;
  const etymSource = info?.source ?? source;

  return (
    <div className="Workspace">
      {/* Hero: the word you ask for on the left, what it means on the right — two
          matching panels, each opening with its language. Stretched, not start-aligned,
          so the pair squares off. */}
      {/* Tighter above and below the card on a phone, where it is stacked, not beside. */}
      <div className={HERO}>
        <div className={PANEL}>
          <div className={HERO_ROW}>
            {/* Section headings (WCAG 2.4.10, 3.3.2). One heading over each control, so
                the heading is also the control's visible label — the selects show a
                code, which is their value, not their name. */}
            <section aria-labelledby="lang-heading">
              <h2 id="lang-heading" className={SECTION_HEADING}>
                Language
              </h2>
              <div className={PANEL_LANG}>
                <SourceSelect value={source} onChange={chooseSource} />
              </div>
              {/* aria-hidden, like the search help below: read once as the select's
                  description, rather than again as loose text in the section. */}
              <p id="lang-help" className="visually-hidden" aria-hidden="true">
                Choosing a language either looks up your typed word in that language or empties
                the search box. The search box then takes focus.
              </p>
            </section>

            <section aria-labelledby="search-heading" className={SEARCH_SECTION}>
              <h2 id="search-heading" className={SECTION_HEADING}>
                Look up a word
              </h2>
              <WordSearchBox
                value={query}
                onValueChange={(v) => {
                  typed.current = true;
                  setQueryState(v);
                }}
                onSubmit={(w) => void lookup(w, source)}
                source={source}
                // Named by the heading above it rather than by a second copy of the same
                // string, which would then be free to drift from it.
                labelledBy="search-heading"
                // The error's id leads, so the field says what is wrong before it says
                // what it is for (3.3.1).
                describedBy={error ? "lookup-error search-help" : "search-help"}
                invalid={!!error}
                placeholder={SEARCH_PLACEHOLDER}
                busy={loading}
                // The one thing the page is for: it opens ready to be typed into.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                refocused={refocused}
                carriesOn={typedBefore !== null}
                // Only while the field still holds the word this level belongs to.
                // Sitting against the text, it would otherwise read as a claim about
                // whatever is being typed over it.
                badge={
                  info && query.trim().toLowerCase() === info.word.toLowerCase()
                    ? (describedBy) => (
                        <CefrBadge
                          level={{ ...info.cefr, rank: info.rank }}
                          describedBy={describedBy}
                          // Alone in the field's own run, so no sentence exempts it.
                          padded
                        />
                      )
                    : undefined
                }
                onBadgeFit={setBadgeFits}
              />
              {/* Context-sensitive help for the field (WCAG 3.3.5). aria-hidden so it is
                  read once, as the field's description — a hidden paragraph referenced by
                  aria-describedby still contributes its text, but stops being page content
                  a browse-mode reader meets a second time on the way past. */}
              <p id="search-help" className="visually-hidden" aria-hidden="true">
                Type a {sourceName} word to see its frequency and CEFR level. It is looked
                up as soon as you stop typing; press Enter or choose a suggestion to look
                one up at once.
              </p>
              {/* The card's source links point at it too, so it stays when the link below goes. */}
              <NewTabHelp />
              {/* @spec ETYM-1, ETYM-4
                  The word's history rather than its meaning, so it sits with the word and not
                  on the card: no target changes it. It follows the card's word and goes while
                  an error says the field's word is not one. A new tab, like the card's source
                  links. hreflang says which language the dictionary is written in. */}
              {(info || loading) && !error && (
                // Flex, so the row is the pill's 44px with no line box under it.
                <div className="tw-mt-3 tw-flex">
                  <a
                    href={etymologyHref(etymWord, etymSource)}
                    hrefLang={etymologyLang(etymSource)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Etymology of ${etymWord}`}
                    aria-describedby={NEW_TAB_HELP}
                    className={OUT_LINK}
                  >
                    Etymology <span aria-hidden="true">↗</span>
                  </a>
                </div>
              )}
            </section>
          </div>

          {error && (
            <p id="lookup-error" className="tw-mt-3 tw-body-medium text-error-aaa" role="alert">
              {error}
              {nearMatch && (
                <>
                  {". Did you mean "}
                  {/* Named by the word alone; the sentence around it says what the click
                      does. Enter looks up what was typed, so this is the way to the
                      spelling the typeahead was offering. */}
                  <button
                    type="button"
                    lang={source}
                    className={NEAR_MATCH}
                    onClick={() => {
                      setQuery(nearMatch);
                      void lookup(nearMatch, source);
                    }}
                  >
                    {nearMatch}
                  </button>
                  {"?"}
                </>
              )}
            </p>
          )}
          {/* @spec FORM-5, FORM-6, FORM-8
              The field is rewritten to the word that was found, so without this the
              typed word would simply vanish. It also keeps a wrong redirect legible as
              a redirect: the lemma lists lump some pronouns, so es "usted" answers
              "tú", and that is worth showing rather than presenting as the answer.

              Always rendered, empty or not. A live region inserted in the same commit as
              its text is announced by some screen readers and not others, so the region
              has to be sitting there before the redirect happens. Preflight zeroes `p`
              margins, so the empty one takes no space, and the margin rides on the text.

              `status`, not `alert`: the card beside it is about to be read out anyway,
              and the word was found — there is nothing here to interrupt for. */}
          <p role="status">
            {!error && info?.from && (
              <span className="tw-mt-3 tw-block tw-body-medium tw-text-weak">
                {/* The two words are the source language inside an English sentence. */}
                {info.respelt ? (
                  <>
                    Showing <b lang={source}>{info.word}</b>, which is “
                    <span lang={source}>{info.from}</span>” written with{" "}
                    {lettersStoodIn(info.source, info.word, info.from).map((ch, i, all) => (
                      <Fragment key={ch}>
                        {i === 0 ? "" : i === all.length - 1 ? " and " : ", "}
                        <span lang={source}>{ch}</span>
                      </Fragment>
                    ))}
                    .
                  </>
                ) : (
                  <>
                    Showing <b lang={source}>{info.word}</b>, the base form of{" "}
                    “<span lang={source}>{info.from}</span>”.
                  </>
                )}
              </span>
            )}
          </p>
        </div>

        <div className="tw-self-center tw-justify-self-center">
          <SwapButton enabled={canSwap} onSwap={() => void swap()} />
        </div>

        {/* Always there, so the target can be picked before any word is, and the hero row
            keeps its height. With no word it is only that select. A word a link names is
            on it, pending, from the first paint. */}
        <WordCard
          word={info?.word ?? (loading ? query : null)}
          // Only where the field has no room for it, and only while it is this word's
          // level: the same condition the field's own badge is given under.
          level={
            info && !badgeFits && query.trim().toLowerCase() === info.word.toLowerCase()
              ? { ...info.cefr, rank: info.rank }
              : undefined
          }
          // Pending while the word on screen is from the language just left. @spec CALL-2
          forms={info && info.source === source ? info.forms : null}
          definitions={info?.definitions}
          source={source}
          target={target}
          onTargetChange={setTarget}
          onGloss={setGlossTerm}
          // Only the indexed languages can be studied, so only they are offered.
          onPickTerm={canSwap ? pickTerm : undefined}
        />
      </div>

      <section aria-labelledby="browse-heading">
        <h2 id="browse-heading" className={SECTION_HEADING}>
          Browse the vocabulary
        </h2>
        <BandBrowser
          view={view}
          source={source}
          anchorWord={info?.word ?? null}
          anchorBandKey={info?.[view]?.key ?? null}
          bandKey={band}
          onBandChange={setBand}
          // Into the field first, as every other way of picking a word does — the
          // lookup only corrects the casing on top of it.
          onSelect={(w) => {
            setQuery(w);
            void lookup(w, source);
          }}
          viewControl={<ViewToggle view={view} source={source} onChange={chooseView} />}
          // The figure only the defining view has: what the tabs below cannot show, which
          // is that frequency and defining level come apart.
          figure={
            view === "defining" && hasDefining(source) ? (
              <DefiningScatter
                source={source}
                anchorWord={info?.word ?? null}
                onSelect={(w) => {
                  setQuery(w);
                  void lookup(w, source);
                }}
              />
            ) : undefined
          }
        />

        {/* Data-source credits / CEFR disclaimer, under the data they describe. Line
            height 1.5 and 65ch for a block of text (WCAG 1.4.8) — `ch` is the width of
            "0", so 80ch measured 99 characters of ordinary prose. */}
        <p
          className="tw-mt-3 tw-max-w-[65ch] tw-body-x-small text-muted-aaa"
          style={{ lineHeight: 1.5 }}
        >
          Sources: {source === "la" ? <LatinCredit /> : <CorpusCredit source={source} target={target} />}
        </p>
        <Glossary source={source} />
      </section>
    </div>
  );
}
