"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { LoadingCircle, TextInput } from "@frontify/fondue/components";
import { SEARCH_FIELD } from "@/components/panel";
import { asListed, type SourceLang } from "@/lib/languages";

// A typeahead <li role="option">, painted with Fondue tokens (per the ARIA combobox
// pattern the options carry the click handlers directly, not a nested control).
const OPTION =
  "tw-flex tw-min-h-[44px] tw-w-full tw-items-center tw-px-3 tw-py-1.5 tw-text-x-large tw-text-left tw-transition-colors";
const SUGGEST_DEBOUNCE_MS = 500;

// Where the field's text begins, from the wrapper's edge: the root's 1px border plus the
// input's 12px padding. Both belong to Fondue's CSS module, whose class is a build hash,
// so the overlay mirrors the numbers rather than reading them.
const TEXT_INSET = 13;

/**
 * Whether the reader has forced colours on, such as Windows High Contrast. They give the
 * badge's overlay a solid fill, which would cover the word. So the overlay is not rendered
 * then, and the card shows the level. `getComputedStyle` still reports a transparent fill.
 *
 * Three ways of keeping the overlay were rejected:
 *
 *   - `background-color: transparent !important` works, but only with `!important`
 *   - `forced-color-adjust: none` takes the badge out of the colours that the reader asked for
 *   - behind the input, the badge is covered by the input's own solid fill
 */
function useForcedColors() {
  const [forced, setForced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(forced-colors: active)");
    if (!mq) return;
    const read = () => setForced(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return forced;
}

/**
 * The search field, with suggestions from /api/suggest. The parent owns the text. `onSubmit`
 * fires on a picked suggestion, on Enter, on a form submit, and when the typed text is a word
 * in the list.
 */
export default function WordSearchBox({
  value,
  onValueChange,
  onSubmit,
  source,
  labelledBy,
  describedBy,
  placeholder,
  busy = false,
  autoFocus = false,
  refocused = 0,
  carriesOn = false,
  badge,
  onBadgeFit,
  invalid = false,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: (word: string) => void;
  /** Source language whose vocabulary to suggest from. */
  source: SourceLang;
  /** Id of the element naming the field — its section heading, rather than a second copy. */
  labelledBy: string;
  describedBy?: string;
  placeholder: string;
  /** Lookup in flight: shows the field's spinner. */
  busy?: boolean;
  /** Take focus on mount, with the current value selected. */
  autoFocus?: boolean;
  /**
   * Bumped by the caller after a language switch. The field then takes focus with the caret
   * at the end, so typing carries on from the word it kept, or starts in an emptied field.
   */
  refocused?: number;
  /** The value was typed before the page was ready, so the field carries on from it. */
  carriesOn?: boolean;
  /**
   * Shown just after the field's text. Pass it only while it describes that text. It is called
   * with the id of the element that holds the word, so that a badge can name its word.
   */
  badge?: ((describedBy: string) => ReactNode) | undefined;
  /** Whether that badge fits beside the word. A long word in a narrow field leaves no room. */
  onBadgeFit?: ((fits: boolean) => void) | undefined;
  /** The last lookup found nothing, so the field holds a word this dictionary lacks. */
  invalid?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped on every suggest/commit so a slow in-flight response can't clobber
  // the dropdown after the user has moved on.
  const suggestSeq = useRef(0);
  const listboxId = useId();
  const optionId = (i: number) => `${listboxId}-opt-${i}`;
  // The id of the invisible copy of the word below, which the badge points at.
  const wordId = `${listboxId}-word`;

  // The badge is laid out after a hidden copy of the text, so it lands where the text
  // ends without anything being measured — and re-flows by itself when the webfont
  // arrives. A long word can still leave it no room; `fits` is what notices.
  const wrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(true);
  const forced = useForcedColors();
  // The overlay is gone under forced colours, so there is no room for the badge there
  // whatever the measurement below last said.
  const showBadge = fits && !forced;
  // Hidden, the badge keeps its slot, so the measurement can't oscillate with the answer.
  const measure = useCallback(() => {
    const el = overlayRef.current;
    if (el) setFits(el.scrollWidth <= el.clientWidth);
  }, []);
  useLayoutEffect(measure, [measure, value, !!badge]);
  // Every glyph is wider once Diatype replaces the fallback, which can be the difference.
  useEffect(() => {
    void document.fonts?.ready.then(measure);
  }, [measure]);
  // The field's own width is the other half of the answer, and it moves with the viewport.
  useEffect(() => {
    const el = overlayRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, badge]);
  // So the level can be shown elsewhere while there is no room for it here (WCAG 1.4.10).
  useEffect(() => {
    onBadgeFit?.(showBadge);
  }, [showBadge, onBadgeFit]);

  // Fondue paints the placeholder into a sibling div (see globals.css) and does not
  // hide it, so a screen reader would read it as loose text. It is matched by structure, as in
  // the stylesheet, because the CSS module's class is a build hash.
  useLayoutEffect(() => {
    wrapRef.current
      ?.querySelector("div:has(> input) > div:first-child")
      ?.setAttribute("aria-hidden", "true");
  });

  // A click on the badge is a click just past the word, so it puts the caret at the end.
  const caretToEnd = () => {
    const input = wrapRef.current?.querySelector("input");
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  };

  // Select a link's word, so that the first key replaces it. Select it again after the lookup
  // changes its casing ("wasser" → "Wasser"), which clears the selection. Stop once the reader
  // types or leaves.
  const seeded = useRef(value);
  const grab = useRef<"pending" | "held" | "released">(carriesOn ? "released" : "pending");
  useEffect(() => {
    if (!autoFocus || grab.current === "released") return;
    const input = wrapRef.current?.querySelector("input");
    if (!input) return;
    // After the first grab the field is only taken back while it still holds that word.
    const mine =
      value.toLowerCase() === seeded.current.toLowerCase() &&
      (grab.current === "pending" || document.activeElement === input);
    // Released for good, so retyping that word later can't select it again.
    if (!mine) {
      grab.current = "released";
      return;
    }
    grab.current = "held";
    input.focus();
    input.select();
  }, [autoFocus, value]);

  // The caret rather than a selection: a kept word may be half-typed, and a selection would
  // let the next keystroke erase it.
  const refocuses = useRef(refocused);
  useEffect(() => {
    if (refocused === refocuses.current) return;
    refocuses.current = refocused;
    caretToEnd();
  }, [refocused]);

  // Clicking into the field means a new word far more often than an edit inside the one
  // it holds, so the click that focuses it takes the whole value. Armed on mousedown and
  // spent on mouseup: selecting any earlier is undone by the caret the click places.
  const takeAll = useRef(false);
  const onInputMouseDown = (e: MouseEvent<HTMLInputElement>) => {
    takeAll.current = document.activeElement !== e.currentTarget;
  };
  const onInputMouseUp = (e: MouseEvent<HTMLInputElement>) => {
    if (!takeAll.current) return;
    takeAll.current = false;
    // A drag has already picked a range, and that one was asked for by hand.
    if (e.currentTarget.selectionStart === e.currentTarget.selectionEnd) e.currentTarget.select();
  };

  const closeSuggestions = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    suggestSeq.current++;
    setSuggestions([]);
    setOpen(false);
    setLoading(false);
    setActiveIndex(-1);
  }, []);

  const fetchSuggestions = useCallback(
    async (raw: string) => {
      const term = raw.trim();
      if (!term) return closeSuggestions();
      const reqId = ++suggestSeq.current;
      setLoading(true);
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(term)}&source=${source}`);
        if (!res.ok || reqId !== suggestSeq.current) return;
        const words = (await res.json()) as string[];
        if (reqId !== suggestSeq.current) return; // superseded while fetching
        setSuggestions(words);
        setActiveIndex(-1);
        setOpen(words.length > 0);
        // The typed text is a word in the list, so look it up without waiting for Enter. The
        // suggestions stay open, because the reader may be on the way from "water" to
        // "waterfall". Any other first word may be wrong: for `busse`, buses, it is `büßen`.
        // @spec BAND-19, BAND-23
        if (words[0] && words[0].toLowerCase() === asListed(term, source).toLowerCase()) onSubmit(words[0]);
      } catch {
        /* a failed suggest fetch just leaves the dropdown as-is */
      } finally {
        // Only the latest request owns the spinner; a superseded one leaves it on.
        if (reqId === suggestSeq.current) setLoading(false);
      }
    },
    [closeSuggestions, source, onSubmit],
  );

  const onQueryChange = useCallback(
    (next: string) => {
      onValueChange(next);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (!next.trim()) return closeSuggestions();
      debounceRef.current = setTimeout(() => void fetchSuggestions(next), SUGGEST_DEBOUNCE_MS);
    },
    [onValueChange, fetchSuggestions, closeSuggestions],
  );

  // Asking for a word outright, as opposed to the auto-lookup above: the field takes
  // the word straight away rather than waiting on the fetch, and the list is done.
  const commit = useCallback(
    (word: string) => {
      onValueChange(word);
      closeSuggestions();
      onSubmit(word);
    },
    [onValueChange, closeSuggestions, onSubmit],
  );

  const onInputKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowDown") {
        if (!open && suggestions.length > 0) setOpen(true);
        else if (open) setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
        e.preventDefault();
      } else if (e.key === "ArrowUp") {
        if (open) {
          setActiveIndex((i) => Math.max(i - 1, 0));
          e.preventDefault();
        }
      } else if (e.key === "Enter") {
        // Pick the highlighted suggestion; otherwise let the form submit `value`.
        if (open && activeIndex >= 0 && suggestions[activeIndex]) {
          e.preventDefault();
          commit(suggestions[activeIndex]);
        }
      } else if (e.key === "Escape" && open) {
        closeSuggestions();
      }
    },
    [open, activeIndex, suggestions, commit, closeSuggestions],
  );

  // Cancel a pending debounce if the box unmounts mid-type (e.g. a tab switch).
  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  // A language switch drops whatever the last keystroke asked for: those suggestions
  // come from the vocabulary just left, and the lookup they would trigger with them.
  // A no-op on mount, where there is nothing pending.
  useEffect(() => {
    closeSuggestions();
  }, [source, closeSuggestions]);

  // Text typed before the page was ready gets its suggestions now. This effect must come after
  // the one above, which would cancel it.
  // @spec LOAD-4
  const carried = useRef(!carriesOn);
  useEffect(() => {
    if (carried.current) return;
    carried.current = true;
    caretToEnd();
    onQueryChange(value);
  }, [onQueryChange, value]);

  return (
    // No submit button: typing that settles on a word looks it up, and Enter still
    // submits implicitly for the rest. `flex` so the field shrinks below its
    // 40-character intrinsic width on a narrow panel instead of overflowing.
    <form
      className="tw-flex"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        commit(value);
      }}
    >
      <div ref={wrapRef} className={SEARCH_FIELD}>
        <TextInput.Root
          // Fondue's own error state, because it hard-codes aria-invalid from it — and
          // it stands down whenever the spinner is up, as the badge does, since the two
          // share that strip of the box and a word in flight is not yet a miss.
          status={invalid && !loading && !busy ? "error" : "neutral"}
          // TextInput.Root forwards unknown props to its <input> but omits the
          // combobox ARIA from its typed surface; attach them via a plain spread.
          {...({
            role: "combobox",
            "aria-autocomplete": "list",
            "aria-expanded": open,
            "aria-controls": listboxId,
            "aria-describedby": describedBy,
            "aria-activedescendant": open && activeIndex >= 0 ? optionId(activeIndex) : undefined,
            // Size the field to hold ~40 characters (HTML `size` → intrinsic width);
            // the tw-w-fit wrapper then hugs it instead of stretching to the row.
            // `size` is forwarded to the <input> at runtime but absent from Fondue's types.
            size: 40,
            // The word in the field is the source language's, not the page's.
            lang: source,
            onMouseDown: onInputMouseDown,
            onMouseUp: onInputMouseUp,
          } as object)}
          aria-labelledby={labelledBy}
          value={value}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onInputKeyDown}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onBlur={() => setOpen(false)}
          autoComplete="off"
          placeholder={placeholder}
          spellCheck={false}
        />
        {/* Trails the word inside the field. Stood down whenever the spinner is up: the
            two share the same strip of the box, and mid-lookup the level is unknown
            anyway. The mirror is `invisible` rather than hidden text, so it takes the
            text's exact width while staying out of the accessibility tree. */}
        {badge && !loading && !busy && !forced && (
          <div
            ref={overlayRef}
            className="tw-pointer-events-none tw-absolute tw-inset-y-0 tw-flex tw-items-center tw-overflow-hidden tw-text-x-large"
            style={{ left: 0, right: TEXT_INSET, paddingLeft: TEXT_INSET }}
          >
            {/* One inline run, so the badge takes the word's baseline rather than being
                centred against it on its own — the flex row only centres the run. */}
            <div className="tw-whitespace-pre">
              <span id={wordId} className="tw-invisible">
                {value}
              </span>
              {/* A mouse affordance over a native input, not a control: it puts the
                  caret where a click past the word means. The keyboard has End. */}
              {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
              <span
                className={`tw-pointer-events-auto ${showBadge ? "" : "tw-invisible"}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  caretToEnd();
                }}
              >
                {badge(wordId)}
              </span>
            </div>
          </div>
        )}
        {/* One spinner for both waits — suggesting and looking up run into each other,
            and which one you are in is not a distinction worth drawing. Decorative:
            the result is what gets announced, by the card's live region. */}
        {(loading || busy) && (
          <div
            aria-hidden="true"
            className="tw-pointer-events-none tw-absolute tw-inset-y-0 tw-right-3 tw-flex tw-items-center"
          >
            <LoadingCircle size="x-small" />
          </div>
        )}
        {open && suggestions.length > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            aria-label="Word suggestions"
            className="tw-absolute tw-inset-x-0 tw-top-full tw-z-20 tw-mt-1 tw-max-h-64 tw-overflow-auto tw-rounded-large tw-border tw-border-line-subtle tw-bg-surface tw-py-1 tw-shadow-mid"
          >
            {suggestions.map((w, i) => (
              // The combobox pattern keeps the keys on the input and points
              // aria-activedescendant here, so an option needs no listener of its own.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={w}
                id={optionId(i)}
                role="option"
                aria-selected={i === activeIndex}
                // On the option, not on the listbox, whose own name is English (3.1.2).
                lang={source}
                // The fill alone changes by 1.14:1 in light, so the outline is what
                // carries the highlight (1.4.11). Inset, so the row keeps its size.
                className={`${OPTION} tw-cursor-pointer ${
                  i === activeIndex
                    ? "tw-bg-surface-hover tw-text-primary tw-outline tw-outline-[length:2px] " +
                      "tw-outline-offset-[-2px] tw-outline-[color:var(--cue-line)]"
                    : "tw-text-secondary hover:tw-bg-surface-hover hover:tw-text-primary"
                }`}
                // Keep focus on the input so onBlur doesn't close us before onClick.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => commit(w)}
              >
                {w}
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
}
