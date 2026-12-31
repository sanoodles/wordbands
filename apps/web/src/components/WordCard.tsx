"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import CefrBadge from "@/components/CefrBadge";
import LangSelect from "@/components/LangSelect";
import Loading from "@/components/Loading";
// The workspace renders the sentence, since the etymology link outside the card shares it.
import { NEW_TAB_HELP } from "@/components/NewTabHelp";
import { PANEL, PANEL_LANG, PILL, SECTION_HEADING } from "@/components/panel";
import {
  englishName,
  hasDefinitions,
  hasWiktionary,
  hasWiktionaryFallback,
  latinEntryHref,
  wiktionaryHref,
  type SourceLang,
  type TargetLang,
} from "@/lib/languages";
import type { Definition, WordLevel } from "@/lib/types";
import { baseLang, type SenseGroup } from "@/lib/translate";

// Offered in the picker; the reader's browser language and current pick are merged in.
const COMMON_LANGS = [
  "ar", "de", "en", "es", "fr", "hi", "id", "it", "ja",
  "ko", "la", "nl", "pl", "pt", "ru", "tr", "uk", "vi", "zh",
];

function browserLang() {
  return baseLang(typeof navigator !== "undefined" ? navigator.language : "en");
}

// Each language named in its own tongue (endonym), so any reader recognizes theirs.
function endonym(code: string) {
  // Intl has no Latin names, so it would answer in the browser's language. @spec LANG-4
  if (code === "la") return "Latina";
  try {
    return new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

// Google Translate UI link — the escape hatch for what we don't do inline:
// pronunciation audio, example sentences, alternate senses. Always a new tab.
function translateHref(word: string, source: string, target: TargetLang) {
  const p = new URLSearchParams({ sl: source, tl: target, text: word, op: "translate" });
  return `https://translate.google.com/?${p}`;
}

/** Each translated term's CEFR level in the target language, keyed by the term. */
type Levels = Record<string, WordLevel>;

// Session cache: learners check dozens of words and revisit some, so don't refetch.
const glossCache = new Map<string, { text: string; groups: SenseGroup[]; levels: Levels }>();

const NO_GROUPS: SenseGroup[] = [];
const NO_LEVELS: Levels = {};
const PENDING = { status: "loading", text: "", groups: NO_GROUPS, levels: NO_LEVELS } as const;

type Gloss = {
  status: "loading" | "done" | "error";
  text: string;
  groups: SenseGroup[];
  levels: Levels;
};

// Dict mode: it carries the per-part-of-speech readings.
function useGloss(word: string, source: string, target: TargetLang, enabled: boolean): Gloss {
  const [gloss, setGloss] = useState<Gloss>(PENDING);
  useEffect(() => {
    if (!enabled) return;
    const key = `${source}:${target}:${word}`;
    const cached = glossCache.get(key);
    if (cached !== undefined) {
      setGloss({ status: "done", ...cached });
      return;
    }
    setGloss(PENDING);
    const ac = new AbortController();
    fetch(`/api/translate/${encodeURIComponent(word)}?source=${source}&target=${target}&dict=1`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { translation: string; groups?: SenseGroup[]; levels?: Levels }) => {
        const entry = {
          text: d.translation,
          groups: d.groups ?? NO_GROUPS,
          levels: d.levels ?? NO_LEVELS,
        };
        glossCache.set(key, entry);
        setGloss({ status: "done", ...entry });
      })
      .catch(() => {
        if (!ac.signal.aborted) setGloss({ ...PENDING, status: "error" });
      });
    return () => ac.abort();
  }, [word, source, target, enabled]);
  return gloss;
}

type Wikt = {
  status: "loading" | "done" | "error";
  terms: string[];
  /** The source edition's page for the word, or null where it has none. */
  title: string | null;
  levels: Levels;
};

const wiktCache = new Map<string, Omit<Wikt, "status">>();
const WIKT_PENDING: Wikt = { status: "loading", terms: [], title: null, levels: NO_LEVELS };

function useWiktionary(word: string, source: string, target: TargetLang, enabled: boolean): Wikt {
  const key = `${source}:${target}:${word.toLowerCase()}`;
  const [wikt, setWikt] = useState<Wikt & { key: string }>({ ...WIKT_PENDING, key: "" });
  useEffect(() => {
    if (!enabled) return;
    const cached = wiktCache.get(key);
    if (cached !== undefined) {
      setWikt({ status: "done", ...cached, key });
      return;
    }
    setWikt({ ...WIKT_PENDING, key });
    const ac = new AbortController();
    fetch(`/api/wiktionary/${encodeURIComponent(word)}?source=${source}&target=${target}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { terms: string[]; title: string | null; levels?: Levels }) => {
        const entry = { terms: d.terms, title: d.title, levels: d.levels ?? NO_LEVELS };
        wiktCache.set(key, entry);
        setWikt({ status: "done", ...entry, key });
      })
      .catch(() => {
        if (!ac.signal.aborted) setWikt({ ...WIKT_PENDING, status: "error", key });
      });
    return () => ac.abort();
  }, [key, word, source, target, enabled]);
  // Another word's answer, kept from before, is not this one's: the fallback can switch on
  // within one word, in the very render Google's line comes back empty.
  return wikt.key === key ? wikt : WIKT_PENDING;
}

/** One listed line: a label — a source-language casing, or a part of speech — and its terms. */
type GlossLine = { label: string; terms: string[] };
type Forms = { status: "loading" | "done" | "error"; items: GlossLine[]; levels: Levels };

// Translations for a case-homograph: translate each casing on its own (dict mode, which
// is casing-sensitive), then keep only casings whose meaning is distinct — so a spurious
// pairing ("wer"/"Wer" → both "who") collapses back to a single line.
function useForms(forms: string[], source: string, target: TargetLang, enabled: boolean): Forms {
  const [state, setState] = useState<Forms>({ status: "loading", items: [], levels: NO_LEVELS });
  const key = `${source}:${target}:${forms.join("|")}`;
  useEffect(() => {
    if (!enabled) return;
    setState({ status: "loading", items: [], levels: NO_LEVELS });
    const ac = new AbortController();
    Promise.all(
      forms.map((form) =>
        fetch(`/api/translate/${encodeURIComponent(form)}?source=${source}&target=${target}&dict=1`, { signal: ac.signal })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((d: { translation: string; senses: string[]; levels?: Levels }) => ({
            line: {
              label: form,
              terms: (d.senses.length ? d.senses : [d.translation]).filter(Boolean),
            },
            levels: d.levels ?? NO_LEVELS,
          })),
      ),
    )
      .then((all) => {
        const seen = new Set<string>();
        const items: GlossLine[] = [];
        const levels: Levels = {};
        for (const { line, levels: own } of all) {
          Object.assign(levels, own);
          const text = line.terms.join(", ").toLowerCase();
          if (text && !seen.has(text)) {
            seen.add(text);
            items.push(line);
          }
        }
        setState({ status: "done", items, levels });
      })
      .catch(() => {
        if (!ac.signal.aborted) setState({ status: "error", items: [], levels: NO_LEVELS });
      });
    return () => ac.abort();
  }, [key, enabled]); // forms is captured via `key`
  return state;
}

function TargetSelect({
  value,
  onChange,
}: {
  value: TargetLang;
  onChange: (l: TargetLang) => void;
}) {
  const options = [...new Set([...COMMON_LANGS, browserLang(), value])].map((code) => ({
    code,
    name: endonym(code),
  }));
  return (
    <LangSelect label="Target language" value={value} options={options} onChange={onChange} />
  );
}

// Body size, on a line one and a half times its height, so two sources' lines still read
// apart when they wrap (WCAG 1.4.8). Inline, because Fondue's typography utilities are
// emitted last and a class cannot override them. `block` pins the line to its own
// line-height; inline, it unions with the parent strut.
const GLOSS_TYPE = {
  display: "block",
  lineHeight: "var(--typography-line-height-loose)",
};

// The translation's line box — else each translation resizes the card.
const STATUS_TYPE = { display: GLOSS_TYPE.display, lineHeight: GLOSS_TYPE.lineHeight };

// Google's link where its line has nothing. It is then the way to a translation, so the loudest.
const FALLBACK_LINK = `${PILL} tw-border-line-strong tw-font-medium tw-text-primary hover:tw-bg-surface-hover`;

// A line's source trails its terms, quieter than they are: the line is a translation first.
// Unselectable, like the badges, so a copied line is the translation and nothing else.
const SOURCE = "tw-ml-3 tw-select-none tw-whitespace-nowrap tw-body-medium text-muted-aaa";
const SOURCE_LINK = `${SOURCE} tw-no-underline tw-underline-offset-4 hover:tw-text-primary hover:tw-underline`;

/** The name of the source a line came from, linked to its page for the word. */
function SourceLink({
  href,
  name,
  hrefLang,
  describedBy,
  className = SOURCE_LINK,
  children,
}: {
  href: string;
  /** Leads with the visible text, so speech input still reaches it (2.5.3). */
  name: string;
  hrefLang?: string;
  describedBy: string;
  className?: string;
  children: string;
}) {
  return (
    <a
      href={href}
      hrefLang={hrefLang}
      target="_blank"
      rel="noopener noreferrer"
      // English inside a line marked as the target language.
      lang="en"
      aria-label={name}
      aria-describedby={describedBy}
      className={className}
    >
      {children} <span aria-hidden="true">↗</span>
    </a>
  );
}

// Underlined on hover only: the line is a translation first, and six standing underlines
// would read as a row of links rather than as the meaning of the word.
const PICK =
  "tw-cursor-pointer tw-underline-offset-4 tw-decoration-dotted hover:tw-underline";

/**
 * One reading's alternatives, each trailed by its own CEFR level where the target language
 * is one we index. The separators are plain text, so the line reads as the translation.
 *
 * A badged term is wrapped so its badge can point at it — see `CefrBadge`. Only a badged
 * one: the wrapper exists to be pointed at, and a span carries no text of its own either
 * way.
 *
 * That wrapper is a button where `onPick` is given. A level is the target language's own
 * list vouching for the term, so a badged term is a word that language has — which is
 * exactly the condition for studying it, and why nothing here has to ask first.
 */
function Terms({
  terms,
  levels,
  target,
  onPick,
  pickHelp,
  trailing,
}: {
  terms: string[];
  levels: Levels;
  target: TargetLang;
  /** Study this term's language, starting from it. Absent where that language has no list. */
  onPick?: ((term: string) => void) | undefined;
  /** Id of the one element saying what picking a term does. */
  pickHelp?: string | undefined;
  /** After the last term, in the same run of text. */
  trailing?: ReactNode;
}) {
  const base = useId();
  return (
    <span lang={target} className="tw-body-large tw-text-primary" style={GLOSS_TYPE}>
      {terms.map((term, i) => {
        const level = levels[term];
        const termId = `${base}-${i}`;
        return (
          <Fragment key={`${i}:${term}`}>
            {i > 0 && ", "}
            {level ? (
              // One unbreakable run: a button is an atomic inline, which a line may break after.
              <span className="tw-whitespace-nowrap">
                {onPick ? (
                  <button
                    type="button"
                    id={termId}
                    // Named by the term itself, never by a label saying what the click does:
                    // a name would replace the word and the line would stop reading as the
                    // translation. The purpose is a description, announced on focus alone.
                    aria-describedby={pickHelp}
                    className={PICK}
                    onClick={() => onPick(term)}
                  >
                    {term}
                  </button>
                ) : (
                  <span id={termId}>{term}</span>
                )}
                <CefrBadge level={level} describedBy={termId} />
              </span>
            ) : (
              term
            )}
          </Fragment>
        );
      })}
      {trailing}
    </span>
  );
}

/**
 * A dictionary's English definitions, a line per entry of the word. The part of speech leads
 * its line only where there is more than one, as on Google's lines.
 * @spec WIKT-8
 */
function Definitions({ lines, trailing }: { lines: Definition[]; trailing: ReactNode }) {
  return (
    <ul lang="en" className="tw-flex tw-flex-col tw-gap-1.5">
      {lines.map(({ pos, text }, i) => (
        <li key={text} className="tw-body-large tw-text-primary" style={GLOSS_TYPE}>
          {lines.length > 1 && (
            <span className="tw-mr-2 tw-body-medium text-muted-aaa">{pos}</span>
          )}
          {text}
          {i === lines.length - 1 && trailing}
        </li>
      ))}
    </ul>
  );
}

/** The word a swap into English lands on: "to seek, look for" -> "seek". */
const leadingWord = (definition: string) =>
  definition.split(/[,;:(]/)[0]!.trim().replace(/^(to|an?|the) /i, "");

/** The looked-up word and its translation. */
export default function WordCard({
  word: given,
  level,
  forms,
  definitions,
  source,
  target,
  onTargetChange,
  onGloss,
  onPickTerm,
}: {
  /** Null before any word is looked up. The card then holds only the target select. */
  word: string | null;
  /**
   * The word's own CEFR level, shown beside the heading. Passed only where the search
   * field cannot show it, so the level is never printed twice (WCAG 1.4.10).
   */
  level?: WordLevel | undefined;
  /**
   * The word's casings, or null while the lookup is still in flight — which
   * renders this exact frame with the translation pending, so the card is already
   * its settled height on first paint and the page below it never jumps. Null with no word.
   */
  forms: string[] | null;
  /** The word's meanings in English, in a language that shows them in place of translations. */
  definitions?: Definition[] | undefined;
  /** Source language the word is in. */
  source: SourceLang;
  /** Target language, owned by the workspace so it can ride in the URL. */
  target: TargetLang;
  onTargetChange: (l: TargetLang) => void;
  /** The translation's leading term, so a language swap can land on it. */
  onGloss?: (term: string) => void;
  /**
   * Study the target language, starting from the term that was clicked. Absent where that
   * language has no word list of ours, which is also where no term carries a level.
   */
  onPickTerm?: ((term: string) => void) | undefined;
}) {
  const empty = given === null;
  const word = given ?? "";
  const defined = hasDefinitions(source);
  // No point translating a word into its own language.
  const translate = target !== source && !defined;
  const pending = forms === null;
  // A case-homograph translates each casing separately; everything else is one line.
  const casings = forms ?? [word];
  const homograph = casings.length > 1;
  const single = useGloss(word, source, target, translate && !homograph && !pending);
  const multi = useForms(casings, source, target, translate && homograph && !pending);
  // One id for the sentence every term button points at.
  const pickHelp = useId();
  const headingId = useId();
  const wordId = `${headingId}-word`;

  // Both hooks park on "loading" until enabled, which is the pending frame's state.
  const status = homograph ? multi.status : single.status;
  // Separate readings get a line each: per casing for a homograph, else per part of speech.
  const lines: GlossLine[] = homograph
    ? multi.items
    : single.groups.length > 1
      ? single.groups.map((g) => ({ label: g.pos, terms: g.terms }))
      : [];
  const showLines = lines.length > 1;
  const levels = homograph ? multi.levels : single.levels;
  // Dictionary terms beat the plain translation, which alone can be wrong ("acqua" → "waterfall").
  const heroTerms = homograph
    ? (multi.items[0]?.terms ?? [])
    : single.groups.length === 1
      ? single.groups[0]!.terms
      : single.text
        ? [single.text]
        : [];
  // What Google's line shows, which Wiktionary's is weighed against.
  const googleTerms = showLines ? lines.flatMap((l) => l.terms) : heroTerms;
  const googleShows = status === "done" && googleTerms.length > 0;

  // @spec WIKT-1, WIKT-3, WIKT-6
  // Wiktionary's line, for the pairs it is built for, and only where it adds a term. A pair
  // with English asks for it only once Google's line has come back with nothing.
  const wiktOn =
    translate &&
    (hasWiktionary(source, target) ||
      (hasWiktionaryFallback(source, target) && status !== "loading" && !googleShows));
  const wikt = useWiktionary(word, source, target, wiktOn && !pending);
  const onGoogle = new Set(googleTerms.map((t) => t.toLowerCase()));
  const wiktShows =
    wiktOn && wikt.status === "done" && wikt.terms.some((t) => !onGoogle.has(t.toLowerCase()));
  // The lines land together, so the card changes height once.
  const settled = status !== "loading" && !(wiktOn && wikt.status === "loading");

  // "water, aqua" -> "water": the term a swap into this language would look up.
  const heroTerm =
    (googleShows ? heroTerms[0] : wiktShows ? wikt.terms[0] : undefined)?.split(",")[0]?.trim() ?? "";
  useEffect(() => {
    if (settled && heroTerm) onGloss?.(heroTerm);
  }, [settled, heroTerm, onGloss]);
  // The definitions are English, so they name a word to land on only there. Anywhere else the
  // empty term clears the one an earlier word left.
  const definedTerm = target === "en" ? leadingWord(definitions?.[0]?.text ?? "") : "";
  useEffect(() => {
    if (defined && !pending) onGloss?.(definedTerm);
  }, [defined, pending, definedTerm, onGloss]);

  // A picked term's own button is removed by the re-render its pick causes, so focus
  // falls to <body> (WCAG 2.4.3). Take it to the card, which is named for the word —
  // and only once that word has landed, or the name announced is the one left behind.
  const cardRef = useRef<HTMLElement>(null);
  const picked = useRef<string | null>(null);
  const pickTerm = onPickTerm
    ? (term: string) => {
        picked.current = term;
        onPickTerm(term);
      }
    : undefined;
  useEffect(() => {
    if (picked.current === null) return;
    // A lookup that never landed on the picked word leaves the move unowed, and
    // clearing here is what keeps a stale pick from taking focus later.
    const landed = picked.current.toLowerCase() === word.toLowerCase();
    picked.current = null;
    // Somewhere real already: a Tab in the meantime, or a browser that never focused
    // the button. Either way the pick is not what put focus there.
    if (landed && document.activeElement === document.body) cardRef.current?.focus();
  }, [word]);

  const googleHref = translateHref(word, source, target);
  // The word and the language behind it are what the link is for (2.4.9).
  const googleName = `Google Translate: ${word} in ${englishName(target)}`;
  const googleLink = (
    <SourceLink href={googleHref} name={googleName} describedBy={NEW_TAB_HELP}>
      Google
    </SourceLink>
  );
  // A failure names no source: Google's own page still works.
  const googleStatus = status === "error" ? "couldn’t translate" : "no translation";
  // Nothing on the card translates the word, so Google's page is the way left.
  const pillShows = translate && settled && !googleShows && !wiktShows;
  const wiktLink = wikt.title ? (
    <SourceLink
      href={wiktionaryHref(wikt.title, source)}
      hrefLang={source}
      name={`Wiktionary entry for ${word}`}
      describedBy={NEW_TAB_HELP}
    >
      Wiktionary
    </SourceLink>
  ) : (
    <span lang="en" className={SOURCE}>
      Wiktionary
    </span>
  );

  return (
    // The heading is the name: without it the card is an unlabelled box, and its live
    // region would announce a translation with no subject. It carries the word for the
    // same reason, and visibly so the card's row starts level with the panel facing it.
    <section
      ref={cardRef}
      aria-labelledby={headingId}
      // Focusable only as a landing place for the recovery above, never in the tab order.
      tabIndex={-1}
      className={`WordCard ${PANEL}`}
    >
      {/* The badge sits beside the heading, never inside it: the heading is the card's
          name, and the level belongs to the word rather than to the card. */}
      <div className="tw-flex tw-items-baseline tw-gap-1">
        <h2 id={headingId} className={SECTION_HEADING}>
          {empty ? (
            "Meaning"
          ) : (
            <>
              Meaning of{" "}
              <span id={wordId} lang={source}>
                {word}
              </span>
            </>
          )}
        </h2>
        {level && <CefrBadge level={level} describedBy={wordId} />}
      </div>
      {/* Leads the row, since it decides what the translation says, and keeps it at every
          width. */}
      <div className="tw-flex tw-items-start tw-gap-2 min-[700px]:tw-gap-4">
        <div className={PANEL_LANG}>
          <TargetSelect value={target} onChange={onTargetChange} />
        </div>
        {/* The card is only the meaning now — the word itself is in the search box
            and spotlighted in the cloud, so printing it a third time said nothing. */}
        {/* Padded so the first line sits level with the select's text, at any number of
            lines, and a single line is the 44px of the field facing it. Google's pill
            is 44px already, so it leads unpadded. */}
        <div className={`tw-min-w-0 tw-grow ${pillShows ? "" : "tw-py-2.5"}`}>
          {/* Announce translation state changes to assistive tech (WCAG 4.1.3). There even
              with no word, so the first word's translation is announced too. */}
          <div aria-live="polite">
            {/* Nothing to translate, but Google's page still has the word's pronunciation. */}
            {!empty && !translate && !defined && <span style={STATUS_TYPE}>{googleLink}</span>}
            {!empty && defined && !pending && (
              <div className="tw-flex tw-flex-col tw-gap-1.5">
                <Definitions
                  lines={definitions ?? []}
                  trailing={
                    <SourceLink
                      href={latinEntryHref(word)}
                      hrefLang="en"
                      name={`Wiktionary entry for ${word}`}
                      describedBy={NEW_TAB_HELP}
                    >
                      Wiktionary
                    </SourceLink>
                  }
                />
                {target !== "en" && target !== source && (
                  <span className="tw-body-medium text-muted-aaa" style={STATUS_TYPE}>
                    in {englishName(target)}
                    {googleLink}
                  </span>
                )}
              </div>
            )}
            {!empty && (defined ? pending : translate && !settled) && (
              // Reserves the translation's line box, so the card doesn't resize when it lands.
              // The wrapper is already the live region, so don't nest another.
              <Loading
                size="x-small"
                announce={false}
                label="Translating…"
                className="tw-min-h-[var(--typography-line-height-loose)]"
              />
            )}
            {!empty && translate && settled && (
              // @spec WIKT-2
              <div className="tw-flex tw-flex-col tw-gap-1.5">
                {googleShows && showLines ? (
                  <ul className="tw-flex tw-flex-col tw-gap-1.5">
                    {lines.map((l, i) => (
                      <li
                        key={`${l.label}:${l.terms.join(",")}`}
                        className="tw-flex tw-flex-wrap tw-items-baseline tw-gap-x-2"
                      >
                        {l.label && (
                          // A casing is source-language; a POS label comes back in the reader's.
                          <span
                            lang={homograph ? source : target}
                            className="tw-body-medium text-muted-aaa"
                          >
                            {l.label}
                          </span>
                        )}
                        <Terms
                          terms={l.terms}
                          levels={levels}
                          target={target}
                          onPick={pickTerm}
                          pickHelp={pickHelp}
                          trailing={i === lines.length - 1 ? googleLink : null}
                        />
                      </li>
                    ))}
                  </ul>
                ) : googleShows ? (
                  <Terms
                    terms={heroTerms}
                    levels={levels}
                    target={target}
                    onPick={pickTerm}
                    pickHelp={pickHelp}
                    trailing={googleLink}
                  />
                ) : pillShows ? (
                  <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-3 tw-gap-y-2">
                    {/* 44px, so it stays level with the select where the pill wraps below. */}
                    <span className="tw-flex tw-min-h-[44px] tw-items-center tw-body-medium text-muted-aaa">
                      {googleStatus}
                    </span>
                    <SourceLink
                      href={googleHref}
                      name={googleName}
                      describedBy={NEW_TAB_HELP}
                      className={FALLBACK_LINK}
                    >
                      Google Translate
                    </SourceLink>
                  </div>
                ) : null}
                {wiktShows && (
                  <Terms
                    terms={wikt.terms}
                    levels={wikt.levels}
                    target={target}
                    onPick={pickTerm}
                    pickHelp={pickHelp}
                    trailing={wiktLink}
                  />
                )}
                {/* @spec WIKT-1
                    After the line that translates, so the meaning comes first. */}
                {!googleShows && wiktShows && (
                  <span className="tw-body-medium text-muted-aaa" style={STATUS_TYPE}>
                    {googleStatus}
                    {googleLink}
                  </span>
                )}
              </div>
            )}
          </div>
          {/* One description shared by every term button — the string is said once, and a
              name holding it would replace the word and stop the line reading as the
              translation. Outside the live region: it must not be announced as new text.
              aria-hidden so browse mode does not meet it again as loose content. */}
          {onPickTerm && (
            <p id={pickHelp} className="visually-hidden" aria-hidden="true">
              Look this word up in {englishName(target)}, swapping the two languages.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
