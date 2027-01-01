// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import {
  DEFINING_LEVEL_COUNT,
  englishName,
  etymologyHref,
  hasDefining,
  SOURCE_LANGS,
  type SourceLang,
  WIKTIONARY_LANGS,
} from "@/lib/languages";
import Workspace from "./Workspace";

// Isolate the search box + lookup wiring from the data-fetching band browser, but
// still render the view toggle it hosts (Workspace owns it, via the viewControl slot).
// The "pick word" button stands in for the browser's chips and prev/next steppers, and
// "pick band" for its tabs.
vi.mock("./BandBrowser", () => ({
  default: ({
    viewControl,
    onSelect,
    bandKey,
    onBandChange,
  }: {
    viewControl?: ReactNode;
    onSelect: (word: string) => void;
    bandKey?: string | null;
    onBandChange?: (key: string) => void;
  }) => (
    <div>
      band browser{viewControl}
      <button type="button" onClick={() => onSelect("Plädoyer")}>
        pick word
      </button>
      <button type="button" onClick={() => onBandChange?.("B2")}>
        pick band
      </button>
      <p>pinned band: {bandKey ?? "none"}</p>
    </div>
  ),
}));

// Words the corpus stores capitalized — the API answers with that casing, not the
// lowercased lookup key.
const DISPLAY: Record<string, string> = {
  plädoyer: "Plädoyer",
  wasser: "Wasser",
  brot: "Brot",
  kind: "Kind",
};

// Words one language lacks, for what a switch of language keeps (LANG-2, LANG-3).
const LACKS: Record<string, string[]> = { en: ["brot"], es: ["water"], de: ["schmett"] };

type Level = { key: string; label: string; rank: number };

function mockFetch(levels?: Record<string, Level>) {
  return vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u.includes("/api/word/")) {
      const { pathname, searchParams } = new URL(u, "http://localhost");
      const word = decodeURIComponent(pathname.split("/api/word/")[1]!);
      // "cordon" is the accentless spelling: the typeahead reaches "cordón", Enter does not.
      if (word === "missing" || word === "cordon") return new Response("no", { status: 404 });
      if (LACKS[searchParams.get("source") ?? "en"]?.includes(word)) {
        return new Response("no", { status: 404 });
      }
      // An inflected form answers with its base word, and says which form was asked for.
      // `ss` written for `ß` answers with the ß spelling, and says so.
      const RESPELT: Record<string, string> = { strasse: "Straße", gruessen: "grüßen" };
      const respelt = word in RESPELT;
      const redirect = word === "branched" || respelt;
      const display = word === "branched" ? "branch" : RESPELT[word] ?? DISPLAY[word] ?? word;
      return new Response(
        JSON.stringify({
          word: display,
          forms: [display],
          rank: 1,
          freq: { key: "1", label: "Top 1,000" },
          cefr: { key: "A1", label: "A1 · Beginner" },
          ...(redirect ? { from: word } : {}),
          ...(respelt ? { respelt: true } : {}),
        }),
        { status: 200 },
      );
    }
    // The card's translation; its leading term is what a language swap carries over.
    // `levels` is what makes an alternative clickable, so only the tests about that pass any.
    if (u.includes("/api/translate/")) {
      return new Response(
        JSON.stringify({
          translation: "water",
          groups: [{ pos: "noun", terms: ["water", "aqua"] }],
          levels,
        }),
      );
    }
    if (u.includes("/api/suggest")) {
      const q = new URL(u, "http://localhost").searchParams.get("q") ?? "";
      // The real index folds diacritics off its entries, which is what lets a word
      // typed without them be found (BAND-14).
      // It also reads a typed `’` as `'` (BAND-19).
      const fold = (w: string) => w.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("’", "'").toLowerCase();
      const matches = ["care", "cat", "carbon", "cordón", "quelqu'un"].filter((w) =>
        fold(w).startsWith(fold(q)),
      );
      return new Response(JSON.stringify(matches), { status: 200 });
    }
    return new Response("no", { status: 404 });
  });
}

beforeEach(() => {
  localStorage.clear();
  // The workspace mirrors state into the URL; reset it so tests don't leak scenarios. The
  // page opens on no word, and most tests need one on the card, so each starts from a link
  // to "water". A test of the opening itself goes back to `/`.
  window.history.replaceState(null, "", "/?word=water");
  vi.stubGlobal("fetch", mockFetch());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Workspace", () => {
  it("puts a single search box, in a search landmark, above the view", () => {
    render(<Workspace />);
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /look up a word/i })).toBeInTheDocument();
    // one shared search box, not one per view
    expect(screen.getAllByRole("combobox", { name: /look up a word/i })).toHaveLength(1);
  });

  // The page opens ready to be typed into, on the one thing it is for, and holds no word
  // nobody asked for.
  // @spec URL-13
  it("opens on an empty search box with focus, and looks no word up", async () => {
    window.history.replaceState(null, "", "/");
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    // The card is there with no word, so the target can be picked first.
    const card = screen.getByRole("region", { name: "Meaning" });
    expect(within(card).getByRole("combobox", { name: /target language/i })).toBeInTheDocument();
    // Settled once it has written its URL.
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("source")).toBe("en"));
    expect(new URLSearchParams(window.location.search).has("word")).toBe(false);
    expect(document.title).toBe("wordbands");
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(asked.filter((url) => /\/api\/(word|translate)\//.test(url))).toEqual([]);
    // Typed without a click, which is the point: nothing was touched to get here.
    await userEvent.setup().keyboard("cat");
    expect(box).toHaveValue("cat");
  });

  // A link's word is one nobody typed here, so the first keystroke means a different one.
  it("opens with the search box focused and a link's word selected", async () => {
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    expect(box).toHaveFocus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    // Selected, so the first keystroke asks for a different word rather than editing this
    // one. Typed without a click, which is the point: nothing was touched to get here.
    await userEvent.setup().keyboard("cat");
    expect(box.value).toBe("cat");
  });

  // The lookup echoes the corpus's casing back into the field, which collapses the
  // selection; without re-selecting, half the languages would open only half-ready.
  describe("text typed into the server's field before the page was ready", () => {
    const asked = (path: string) =>
      vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((url) => url.includes(path));

    // @spec LOAD-4
    it("stays in the field, with the caret at its end, while the word a link names loads", async () => {
      render(<Workspace typedBefore="ca" />);
      const field = screen.getByRole<HTMLInputElement>("combobox", { name: /look up a word/i });
      expect(field).toHaveValue("ca");
      await screen.findByRole("heading", { name: /meaning of/i });
      await waitFor(() => expect(asked("/api/word/water")).toHaveLength(1));
      expect(field).toHaveValue("ca");
      expect(field).toHaveFocus();
      expect([field.selectionStart, field.selectionEnd]).toEqual([2, 2]);
    });

    // @spec LOAD-4
    it("goes on as typing, so suggestions come", async () => {
      render(<Workspace typedBefore="ca" />);
      expect(await screen.findByRole("option", { name: "cat" }, { timeout: 1500 })).toBeInTheDocument();
    });

    // @spec LOAD-4
    it("counts as typed, so a switch of language keeps it", async () => {
      render(<Workspace typedBefore="ca" />);
      await waitFor(() => expect(asked("/api/word/water")).toHaveLength(1));
      await userEvent.click(screen.getByRole("combobox", { name: "Source language" }));
      await userEvent.click(await screen.findByRole("option", { name: "Deutsch" }));
      await waitFor(() => expect(asked("/api/word/ca?source=de")).toHaveLength(1));
      expect(screen.getByRole("combobox", { name: /look up a word/i })).toHaveValue("ca");
    });
  });

  it("keeps the word selected across the lookup that recases it", async () => {
    window.history.replaceState(null, "", "/?source=de&word=plädoyer");
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    await waitFor(() => expect(box.value).toBe("Plädoyer"));
    expect(box).toHaveFocus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, "Plädoyer".length]);
  });

  // Clicking in asks for a different word far more often than it edits this one.
  it("selects the whole word when the field is clicked into", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    box.blur();
    box.setSelectionRange(2, 2);
    await user.click(box);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    // Only the click that focuses it. A second one leaves the caret alone, so the word
    // is still editable.
    box.setSelectionRange(2, 2);
    await user.click(box);
    expect(box.selectionStart).toEqual(box.selectionEnd);
  });

  it("renders the band browser beneath the search box", () => {
    render(<Workspace />);
    expect(screen.getByText("band browser")).toBeInTheDocument();
  });

  // The bands still steer the browser below; the card just doesn't restate them.
  // The card carries no visible word either, so it is found by its region label.
  it("renders a card for the looked-up word, without band metadata", async () => {
    render(<Workspace />);
    const card = await screen.findByRole("region", { name: /meaning of water/i });
    expect(within(card).queryByText("Top 1,000")).not.toBeInTheDocument();
    expect(within(card).queryByText(/A1 · Beginner/)).not.toBeInTheDocument();
  });

  // The level belongs beside the word, not in the card: in Frequency view it is the only
  // place a CEFR band shows at all, and it is what the translation's badges compare against.
  it("trails the looked-up word with its CEFR level, inside the search field", async () => {
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    const search = screen.getByRole("search");
    expect(within(search).getByRole("img", { name: "A1 · Beginner · rank 1" })).toBeInTheDocument();
  });

  // Forced colours fill every box at paint time, including the overlay the badge rides
  // in — which then covers the word it exists to measure. The overlay goes, and the level
  // takes the route a word too long for the field already takes.
  it("moves the level out of the field under forced colours", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({
      media,
      matches: media.includes("forced-colors"),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }));
    render(<Workspace />);
    const card = await screen.findByRole("region", { name: /meaning of water/i });
    const badge = { name: "A1 · Beginner · rank 1" };
    // Still said once, and still said.
    expect(within(card).getByRole("img", badge)).toBeInTheDocument();
    expect(within(screen.getByRole("search")).queryByRole("img", badge)).toBeNull();
  });

  // Sitting against the text, a stale level reads as a claim about what is being typed.
  it("withholds the level the moment the field stops holding that word", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("img", { name: /A1/ });

    await user.type(screen.getByRole("combobox", { name: /look up a word/i }), "x");
    expect(screen.queryByRole("img", { name: /A1/ })).not.toBeInTheDocument();
  });

  // Enter looks a word up exactly as typed, so an accentless spelling misses where the
  // typeahead would have reached the word (BAND-14). The miss is where the spelling gets
  // offered back (WCAG 3.3.3), and the field says it holds a word the list lacks (3.3.1).
  it("offers the near match inside the error, and looks it up when pressed", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    await screen.findByRole("region", { name: /meaning of water/i });
    await user.clear(box);
    await user.type(box, "cordon{Enter}");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent('"cordon" is not in the English word list. Did you mean cordón?');
    await waitFor(() => expect(box).toHaveAttribute("aria-invalid", "true"));
    expect(box.getAttribute("aria-describedby")).toContain(alert.id);

    await user.click(within(alert).getByRole("button", { name: "cordón" }));
    expect(await screen.findByRole("region", { name: /meaning of cordón/i })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "false");
  });

  // Nothing to suggest: the message stands on its own rather than inventing a word.
  it("offers nothing where the corpus has no near match", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(box);
    await user.type(box, "missing{Enter}");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent('"missing" is not in the English word list');
    expect(within(alert).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows no level at all when the lookup fails", async () => {
    window.history.replaceState(null, "", "/?source=en&word=missing");
    render(<Workspace />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  // A switch is a prelude to typing a word in the new language. On a phone that is the
  // whole difference: without the focus the keyboard is not even up.
  it("focuses the emptied field when the source language is switched", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    await screen.findByRole("region", { name: /meaning of water/i });
    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Deutsch/ }));
    await waitFor(() => expect(box).toHaveFocus());
    expect(box.value).toBe("");
    // Typed without a tap, which is the point.
    await user.keyboard("hund");
    expect(box.value).toBe("hund");
  });

  describe("the word a switch of source language keeps", () => {
    const field = () => screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
      await user.click(screen.getByRole("combobox", { name: /source language/i }));
      await user.click(await screen.findByRole("option", { name }));
    };
    const asked = (source: string) =>
      vi
        .mocked(fetch)
        .mock.calls.map(([url]) => new URL(String(url), "http://localhost"))
        .filter((u) => u.pathname.startsWith("/api/word/") && u.searchParams.get("source") === source)
        .map((u) => decodeURIComponent(u.pathname.split("/").pop()!));

    // @spec LANG-2
    it("keeps a word typed for the language switched to, and finds it there", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "brot{Enter}");
      await screen.findByRole("alert"); // English lacks it

      await pick(user, /Deutsch/);
      expect(await screen.findByRole("region", { name: /meaning of Brot/i })).toBeInTheDocument();
      expect(field().value).toBe("Brot");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    // @spec LANG-2
    it("keeps a typed word the language just left found, where the new one has it too", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "kind{Enter}");
      await waitFor(() => expect(asked("en")).toContain("kind"));

      await pick(user, /Deutsch/);
      await waitFor(() => expect(asked("de")).toEqual(["kind"]));
      expect(field().value).toBe("Kind");
    });

    // @spec LANG-2
    it("keeps a half-typed word the new language lacks, says so, and lets typing carry on", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "schmett");

      await pick(user, /Deutsch/);
      expect(await screen.findByRole("alert")).toHaveTextContent('"schmett" is not in the German word list');
      expect(field().value).toBe("schmett");
      await waitFor(() => expect(field()).toHaveFocus());
      // The caret, not a selection: the next keystroke must not erase the word.
      expect([field().selectionStart, field().selectionEnd]).toEqual([7, 7]);
      await user.keyboard("erling");
      expect(field().value).toBe("schmetterling");
    });

    // @spec LANG-3
    it("empties the field where the language just left found the typed word and the new one lacks it", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "water{Enter}");
      await waitFor(() => expect(asked("en")).toEqual(["water", "water"]));

      await pick(user, /Español/);
      await waitFor(() => expect(field().value).toBe(""));
      expect(asked("es")).toEqual(["water"]);
      expect(screen.getByRole("region", { name: "Meaning" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await waitFor(() => expect(new URLSearchParams(window.location.search).get("source")).toBe("es"));
      expect(new URLSearchParams(window.location.search).has("word")).toBe(false);
      await waitFor(() => expect(field()).toHaveFocus());
    });

    // @spec LANG-3
    it("empties the field where the user did not type the word, though the new language has it", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.click(screen.getByRole("button", { name: "pick word" }));
      await screen.findByRole("region", { name: /meaning of Plädoyer/i });
      await screen.findByText("water, aqua");

      // Spanish, whose pair with English waits on no Wiktionary line that would hide the
      // card's old translation anyway.
      await pick(user, /Español/);
      await waitFor(() => expect(field().value).toBe(""));
      const card = screen.getByRole("region", { name: "Meaning" });
      expect(within(card).queryByText("water, aqua")).not.toBeInTheDocument();
      expect(asked("es")).toEqual([]);
    });

    // @spec LANG-3
    it("drops a lookup still in flight when a switch empties the field", async () => {
      let release = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      const answer = mockFetch();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string | URL) => {
          if (String(url).includes("/api/word/pl%C3%A4doyer")) await gate;
          return answer(url);
        }),
      );
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.click(screen.getByRole("button", { name: "pick word" }));

      await pick(user, /Deutsch/);
      await waitFor(() => expect(field().value).toBe(""));
      await act(async () => {
        release();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByRole("region", { name: "Meaning" })).toBeInTheDocument();
      expect(field().value).toBe("");
    });

    // @spec LANG-3
    it("drops a miss's error when a switch empties the field", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "missing{Enter}");
      await screen.findByRole("alert");
      await user.clear(field());

      await pick(user, /Deutsch/);
      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
      expect(field()).toHaveAttribute("aria-invalid", "false");
    });

    // The offer belongs to the miss it answered. The next miss asks for its own.
    // @spec LANG-3
    it("drops a miss's near match when a switch empties the field", async () => {
      const user = userEvent.setup();
      render(<Workspace />);
      await screen.findByRole("region", { name: /meaning of water/i });
      await user.clear(field());
      await user.type(field(), "cordon{Enter}");
      await within(await screen.findByRole("alert")).findByRole("button", { name: "cordón" });
      await user.clear(field());
      await pick(user, /Deutsch/);
      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());

      // The next miss's own offer never answers, so only a kept one could show.
      const answer = mockFetch();
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string | URL) =>
          String(url).includes("/api/suggest") ? new Promise<Response>(() => {}) : answer(url),
        ),
      );
      await user.type(field(), "missing{Enter}");
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"missing" is not in the German word list');
      expect(within(alert).queryByRole("button")).not.toBeInTheDocument();
    });
  });

  // The other half of the rule above: a focus move on a setting change is a change of
  // context, and WCAG 3.2.2 allows one only where the user was advised first. The advice
  // is read on focus, so it arrives before the menu opens — and the field cannot carry it,
  // since it is read once the move has already happened.
  it("says on the source select that a pick moves focus", async () => {
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    expect(screen.getByRole("combobox", { name: /source language/i })).toHaveAccessibleDescription(
      /search box then takes focus/i,
    );
    // The target pick moves nothing, so it says nothing.
    expect(screen.getByRole("combobox", { name: /target language/i })).toHaveAccessibleDescription(
      "",
    );
  });

  // @spec LANG-1
  it("lists each picker's languages in alphabetical order of their codes", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    const codes = async (name: RegExp) => {
      await user.click(screen.getByRole("combobox", { name }));
      const options = await screen.findAllByRole("option");
      const shown = options.map((o) => o.querySelector(".lang-code")?.textContent);
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("option")).not.toBeInTheDocument());
      return shown;
    };
    expect(await codes(/source language/i)).toEqual(["DE", "EN", "ES", "FR", "IT", "LA", "PT"]);
    const target = await codes(/target language/i);
    // Sorted by name, Arabic's script would put AR last.
    expect(target[0]).toBe("AR");
    expect(target).toEqual([...target].sort());
  });

  // A swap turns the languages over too, but it lands on the word the learner was reading
  // in the card rather than on a default one — so the field is left as it is, and on a
  // phone no keyboard comes up over the translation.
  it("does not touch focus or the selection when the languages are swapped", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/?source=de&word=plädoyer&target=en");
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i }) as HTMLInputElement;
    await screen.findByRole("region", { name: /meaning of Plädoyer/i });
    await user.click(screen.getByRole("button", { name: /swap the source and target/i }));
    await waitFor(() => expect(box.value).toBe("water"));
    expect(box).not.toHaveFocus();
  });

  // jsdom's navigator.language is en-US, so the browser is a reader of English
  // throughout — which is what the corporate-laptop case looks like abroad.
  describe("the languages a first-time visitor lands on", () => {
    // The mirrored URL, not the translate fetch: the word card caches translations across
    // renders, so an earlier test having asked for the same pair spares the request.
    const settlesOn = (source: string, target: string) =>
      waitFor(() => {
        const p = new URLSearchParams(window.location.search);
        expect([p.get("source"), p.get("target")]).toEqual([source, target]);
      });

    // A first visit opens on no word, so the URL it writes is what says where it landed.
    beforeEach(() => window.history.replaceState(null, "", "/"));

    it("studies the language of the country the client is in", async () => {
      render(<Workspace country="ES" />);
      await settlesOn("es", "en");
    });

    it("studies English where no language it indexes is spoken", async () => {
      render(<Workspace country="JP" />);
      await settlesOn("en", "es");
    });

    // The pair the app used to open on for an English browser, which translated a word
    // into its own language.
    it("never translates a word into the language being studied", async () => {
      render(<Workspace />);
      await settlesOn("en", "es");
    });

    // @spec URL-5
    it("yields to a language the visitor picked before", async () => {
      localStorage.setItem("wordbands:source", "it");
      render(<Workspace country="ES" />);
      await settlesOn("it", "en");
    });

    // @spec URL-5
    it("yields to a shared deeplink", async () => {
      window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
      render(<Workspace country="ES" />);
      expect(await screen.findByRole("region", { name: /meaning of wasser/i })).toBeInTheDocument();
      await settlesOn("de", "en");
    });
  });

  it("moves the target aside when the visitor studies the language it translated into", async () => {
    const user = userEvent.setup();
    render(<Workspace />); // opens on en → es
    await screen.findByRole("region", { name: /meaning of water/i });

    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Español/ }));

    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect(p.get("source")).toBe("es");
      expect(p.get("target")).toBe("en");
    });
  });

  it("opens on the CEFR view and lets the user switch to Frequency", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    expect(screen.getByRole("radio", { name: /CEFR/ })).toHaveAttribute("aria-checked", "true");

    const freq = screen.getByRole("radio", { name: /Frequency/ });
    expect(freq).toHaveAttribute("aria-checked", "false");
    await user.click(freq);
    expect(freq).toHaveAttribute("aria-checked", "true");
  });

  it("credits the active view's data source", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    expect(screen.getByRole("link", { name: "CEFR-J" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Frequency/ }));
    expect(screen.getByRole("link", { name: "SUBTLEX-US" })).toBeInTheDocument();
  });

  // Latin has sources of its own.
  const MODERN = SOURCE_LANGS.filter(hasDefining);

  // The Sources line, found through a link every language carries.
  const creditsFor = (source: SourceLang) => {
    window.history.replaceState(null, "", `/?source=${source}`);
    render(<Workspace />);
    return screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
  };

  // @spec CREDIT-1, CREDIT-2
  it("credits the dictionary and the works behind a language's defining levels", () => {
    for (const source of MODERN) {
      const credits = creditsFor(source);
      const link = (name: string) => within(credits).getByRole("link", { name });
      expect(link(`${englishName(source)} Wiktionary`)).toHaveAttribute(
        "href",
        `https://${source}.wiktionary.org/`,
      );
      expect(link("CC BY-SA 4.0")).toHaveAttribute(
        "href",
        "https://creativecommons.org/licenses/by-sa/4.0/",
      );
      expect(link("Wiktextract")).toBeInTheDocument();
      expect(link("Blondin Massé et al. (2008)")).toBeInTheDocument();
      expect(link("Vincent-Lamarre et al. (2016)")).toBeInTheDocument();
      expect(link("Seidman, 1983")).toBeInTheDocument();
      expect(credits).toHaveTextContent("West & Endicott (1935)");
      expect(credits).toHaveTextContent("Longman Dictionary of Contemporary English (1978)");
      cleanup();
    }
  });

  // @spec CREDIT-4
  it("credits the lemmatization list under its license in every language", () => {
    for (const source of MODERN) {
      const credits = creditsFor(source);
      const link = (name: string) => within(credits).getByRole("link", { name });
      expect(link("lemmatization list")).toHaveAttribute(
        "href",
        "https://github.com/michmech/lemmatization-lists",
      );
      expect(link("ODbL 1.0")).toHaveAttribute(
        "href",
        "https://opendatacommons.org/licenses/odbl/1-0/",
      );
      cleanup();
    }
  });

  // @spec CREDIT-3
  it("credits the Leipzig Corpora in every language", () => {
    for (const source of MODERN) {
      const credits = creditsFor(source);
      expect(within(credits).getByRole("link", { name: "Leipzig Corpora" })).toBeInTheDocument();
      cleanup();
    }
  });

  // @spec CREDIT-6
  it("credits wordfreq as its terms ask, in every language", () => {
    for (const source of MODERN) {
      const credits = creditsFor(source);
      const link = (name: string) => within(credits).getByRole("link", { name });
      expect(link("wordfreq")).toHaveAttribute("href", "https://github.com/rspeer/wordfreq");
      expect(link("Google Books Ngram")).toHaveAttribute("href", "https://books.google.com/ngrams");
      expect(credits).toHaveTextContent("Creative Commons Attribution-ShareAlike 4.0 license");
      expect(credits).toHaveTextContent("the freely available SUBTLEX lists of Brysbaert et al.");
      cleanup();
    }
  });

  // WCAG 3.1.4: an <abbr title> reaches neither touch nor the keyboard, and Chrome
  // leaves it out of the link's name — so the expansion has to be visible text.
  it("expands every abbreviation it uses in the sentence itself", () => {
    const credits = creditsFor("pt");
    for (const expansion of [
      "Common European Framework of Reference for Languages",
      "the Open Database License",
      "a Japanese version, which splits the levels more finely",
      "Creative Commons Attribution-ShareAlike",
    ])
      expect(credits).toHaveTextContent(expansion);
    expect(credits.querySelector("abbr")).toBeNull();
    cleanup();
  });

  // WCAG 3.1.3: the terms a learner has no reason to know.
  it("defines its unusual words beneath the credits", () => {
    for (const source of MODERN) {
      window.history.replaceState(null, "", `/?source=${source}`);
      render(<Workspace />);
      const glossary = screen.getByText("What these words mean").closest("details")!;
      for (const term of ["Lemmatization list", "Display casing", "Frequency rank"])
        expect(within(glossary).getByText(term)).toBeInTheDocument();
      for (const term of ["Defining vocabulary", "K-core decomposition"])
        expect(within(glossary).getByText(term)).toBeInTheDocument();
      // The bottom level is the language's own, D7 in Portuguese and D14 in French.
      const n = DEFINING_LEVEL_COUNT[source];
      expect(glossary, source).toHaveTextContent(`D${n} is never used to explain a word outside D${n}`);
      expect(glossary, source).toHaveTextContent(`How the ${n} levels are worked out`);
      cleanup();
    }
  });

  it("keeps every credit in this tab, so Back restores the scenario", () => {
    for (const source of SOURCE_LANGS) {
      const credits = creditsFor(source);
      const links = within(credits).getAllByRole("link");
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect(link).not.toHaveAttribute("target");
      cleanup();
    }
  });

  // @spec CREDIT-7
  it("credits Latin to its corpus and the English Wiktionary, and to nothing it does not use", () => {
    window.history.replaceState(null, "", "/?source=la&target=es");
    render(<Workspace />);
    const credits = screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
    const link = (name: string) => within(credits).getByRole("link", { name });
    expect(link("LatinISE corpus")).toHaveAttribute("href", "http://hdl.handle.net/11372/LRT-6140");
    expect(credits).toHaveTextContent("(McGillivray, 2026)");
    expect(link("English Wiktionary")).toHaveAttribute("href", "https://en.wiktionary.org/");
    expect(link("Wiktextract")).toBeInTheDocument();
    expect(credits).toHaveTextContent("Both sources are under the CC BY-SA 4.0 license");
    // Its license asks that changes be stated.
    expect(credits).toHaveTextContent("with long definitions shortened");
    expect(credits).toHaveTextContent("The boundaries were measured for English and reused for Latin.");
    // Its list ends where the calibration does.
    for (const other of [/extrapolated/, /subtitles/, /wordfreq/, /lemmatization list/, /Leipzig/, /Defining levels/, /Google/])
      expect(credits).not.toHaveTextContent(other);
    const glossary = screen.getByText("What these words mean").closest("details")!;
    expect([...glossary.querySelectorAll("dt")].map((t) => t.textContent)).toEqual(["Frequency rank"]);
  });

  // @spec CREDIT-5
  it("credits both Wiktionaries where the card can show their translations, and neither elsewhere", () => {
    for (const source of WIKTIONARY_LANGS)
      for (const target of WIKTIONARY_LANGS.filter((t) => t !== source)) {
        window.history.replaceState(null, "", `/?source=${source}&target=${target}`);
        render(<Workspace />);
        const credits = screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
        const name = (l: string) => `${englishName(l)} Wiktionary`;
        expect(credits).toHaveTextContent(`translation tables of the ${name(source)} and the ${name(target)}`);
        expect(within(credits).getByRole("link", { name: name(target) })).toHaveAttribute(
          "href",
          `https://${target}.wiktionary.org/`,
        );
        // Linked once, where the defining levels name it.
        expect(within(credits).getAllByRole("link", { name: name(source) })).toHaveLength(1);
        cleanup();
      }
    // A pair with English credits both too, and says they stand in for Google.
    for (const [source, target] of [
      ["es", "en"],
      ["en", "de"],
    ] as const) {
      window.history.replaceState(null, "", `/?source=${source}&target=${target}`);
      render(<Workspace />);
      const credits = screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
      const name = (l: string) => `${englishName(l)} Wiktionary`;
      expect(credits).toHaveTextContent(
        `Google Translate, and where it has none, from the translation tables of the ${name(source)} and the ${name(target)}`,
      );
      expect(within(credits).getAllByRole("link", { name: name(source) })).toHaveLength(1);
      cleanup();
    }
    // Latin has the source edition alone, and the corpus its terms are held to.
    window.history.replaceState(null, "", "/?source=es&target=la");
    render(<Workspace />);
    const latin = screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
    expect(latin).toHaveTextContent(
      "Google Translate, and where it has none, from the translation tables of the Spanish Wiktionary, extracted",
    );
    expect(latin).not.toHaveTextContent("Latin Wiktionary");
    expect(within(latin).getByRole("link", { name: "LatinISE corpus" })).toHaveAttribute(
      "href",
      "http://hdl.handle.net/11372/LRT-6140",
    );
    cleanup();
    window.history.replaceState(null, "", "/?source=es&target=ja");
    render(<Workspace />);
    const credits = screen.getByRole("link", { name: "CEFR-J" }).closest("p")!;
    expect(credits).not.toHaveTextContent("translation tables");
    expect(credits).not.toHaveTextContent("LatinISE");
    cleanup();
  });

  it("offers a debounced typeahead that looks up the picked word", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i }); // initial lookup settled

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "ca");
    await user.click(await screen.findByRole("option", { name: "care" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/care")),
    );
  });

  it("puts the browsed word in the search box with its display casing", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i }); // initial lookup settled

    await user.click(screen.getByRole("button", { name: "pick word" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/pl%C3%A4doyer")),
    );
    expect(screen.getByRole("combobox", { name: /look up a word/i })).toHaveValue("Plädoyer");
  });

  // The frame follows `loading`, so the hero row never resizes under the browser.
  it("holds the card's frame from the first paint, before the lookup lands", () => {
    render(<Workspace />);
    expect(screen.getByRole("region", { name: /meaning of water/i })).toBeInTheDocument();
  });

  // A blank word is not a wait, or the card would spin for good.
  it("stops waiting when the deeplink carries nothing to look up", async () => {
    window.history.replaceState(null, "", "/?source=en&word=%20");
    render(<Workspace />);
    expect(await screen.findByRole("region", { name: "Meaning" })).toBeInTheDocument();
    expect(screen.queryByText("Translating…")).not.toBeInTheDocument();
  });

  it("empties the card again when the word turns out not to exist", async () => {
    window.history.replaceState(null, "", "/?source=en&word=missing");
    render(<Workspace />);
    expect(screen.getByRole("region", { name: /meaning of missing/i })).toBeInTheDocument();

    await screen.findByRole("alert");
    expect(screen.getByRole("region", { name: "Meaning" })).toBeInTheDocument();
  });

  // There is no submit button: settling on a word is the ask.
  it("looks a word up once typing settles on one the corpus knows", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i }); // initial lookup settled

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "cat");

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/cat")));
    // The suggestions stay up — they are also the way on to a longer word.
    expect(screen.getByRole("option", { name: "cat" })).toBeInTheDocument();
  });

  // Phones type `’`, and the suggestion comes back with `'`. It is still the word typed.
  // @spec BAND-19
  it("looks a word up once typing settles on it with a curly apostrophe", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "quelqu’un");
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/quelqu'un")));
  });

  // A prefix is not an ask: "ca" is no word, so nothing is looked up and nothing fails.
  it("stays quiet while the typed text is only a prefix", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "ca");
    await screen.findByRole("option", { name: "care" }); // suggestions landed

    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/api/word/ca?"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // Fondue builds part of this markup, and each of these was wrong until it was corrected
  // by hand. None is visible in our own JSX, so nothing else would notice them coming back.
  describe("what is said once, and only once", () => {
    it("does not let Fondue's stacked label double the view switch's name", async () => {
      render(<Workspace />);
      expect(await screen.findByRole("radio", { name: "CEFR" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Frequency" })).toBeInTheDocument();
    });

    it("hides Fondue's painted placeholder, which is not the field's name", async () => {
      const { container } = render(<Workspace />);
      await screen.findByRole("combobox", { name: /look up a word/i });
      const painted = container.querySelector("form[role=search] div:has(> input) > div:first-child");
      expect(painted).toHaveTextContent("look up a word");
      expect(painted).toHaveAttribute("aria-hidden", "true");
    });

    it("names the field from its heading rather than a second copy of the string", async () => {
      render(<Workspace />);
      const box = await screen.findByRole("combobox", { name: /look up a word/i });
      expect(box).not.toHaveAttribute("aria-label");
      expect(box).toHaveAttribute("aria-labelledby", "search-heading");
    });

    // Referenced directly by aria-describedby it still describes the field; without this
    // it is also read as page content on the way past.
    it("keeps the field's help out of the reading order", async () => {
      render(<Workspace />);
      await screen.findByRole("combobox", { name: /look up a word/i });
      expect(document.getElementById("search-help")).toHaveAttribute("aria-hidden", "true");
    });

    it("names the language in English in English prose, not with its endonym", async () => {
      window.history.replaceState(null, "", "/?source=de&word=wasser");
      render(<Workspace />);
      await screen.findByRole("combobox", { name: /look up a word/i });
      expect(document.getElementById("search-help")).toHaveTextContent(/Type a German word/);
      expect(document.getElementById("search-help")).not.toHaveTextContent(/Deutsch/);
    });
  });

  const swapButton = () => screen.getByRole("button", { name: /^swap/i });

  it("swaps the pair and carries the word over as its own translation", async () => {
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByText("water, aqua"); // the translation the swap will land on

    await user.click(swapButton());

    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect(p.get("source")).toBe("en");
      expect(p.get("target")).toBe("de");
      expect(p.get("word")).toBe("water");
    });
  });

  // A translation can be a phrase, or a word the new language's list does not hold.
  it("swaps onto an empty field where the translation is no word of the new language", async () => {
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        String(url).includes("/api/word/water?source=en") ? new Response("no", { status: 404 }) : answer(url),
      ),
    );
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByText("water, aqua");

    await user.click(swapButton());

    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect([p.get("source"), p.get("target"), p.get("word")]).toEqual(["en", "de", null]);
    });
    expect(screen.getByRole("combobox", { name: /look up a word/i })).toHaveValue("");
    expect(screen.getByRole("region", { name: "Meaning" })).toBeInTheDocument();
  });

  // The leading term of a word no longer on the card is nothing to swap onto.
  it("swaps onto an empty field from a page with no word on the card", async () => {
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    await screen.findByText("water, aqua");
    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Français/ }));
    await waitFor(() => expect(box).toHaveValue(""));

    await user.click(swapButton());

    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect([p.get("source"), p.get("target"), p.get("word")]).toEqual(["en", "fr", null]);
    });
    expect(box).toHaveValue("");
  });

  const translations = () =>
    vi
      .mocked(fetch)
      .mock.calls.map(([url]) => new URL(String(url), "http://localhost"))
      .filter((u) => u.pathname.startsWith("/api/translate/"))
      .map((u) => `${decodeURIComponent(u.pathname.split("/").pop()!)} ${u.searchParams.get("source")}→${u.searchParams.get("target")}`);

  // @spec CALL-2
  it("asks for no translation of the word a swap leaves", async () => {
    // Answered late, as over a network, so the swap renders before its lookup lands.
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("/api/word/water?source=en")) await new Promise((r) => setTimeout(r, 50));
        return answer(url);
      }),
    );
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByText("water, aqua");

    await user.click(swapButton());
    await screen.findByRole("region", { name: /meaning of water/i });
    await screen.findByText("water, aqua");

    expect(translations()).not.toContain("Wasser en→de");
  });

  // A typed word is kept across the switch, so the card holds the old word while the new
  // language is asked for it. "luna", because the card caches a translation for good.
  // @spec CALL-2
  it("asks for no translation of the word a switch of language leaves", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("/api/word/luna?source=es")) await gate;
        return answer(url);
      }),
    );
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    await screen.findByRole("region", { name: /meaning of water/i });
    await user.clear(box);
    await user.type(box, "luna{Enter}");
    await waitFor(() => expect(translations()).toContain("luna en→es"));

    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Español/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/luna?source=es")));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(translations()).not.toContain("luna es→en");

    // Asked once the word has landed in Spanish, so the request above was not just missed.
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(translations()).toContain("luna es→en"));
  });

  // Focus opens the tooltip, and Radix then adds the tooltip to the description. The
  // tooltip only says the name again, or the reason the name already gives.
  it.each([
    ["can swap", "en"],
    ["cannot swap", "ja"],
  ])("gives the swap button no description while its tooltip is open, when it %s", async (_, target) => {
    window.history.replaceState(null, "", `/?source=de&word=wasser&target=${target}`);
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of wasser/i });

    act(() => swapButton().focus());
    await screen.findByRole("tooltip");
    expect(swapButton()).toHaveFocus();
    expect(swapButton()).toHaveAccessibleDescription("");
  });

  // Only the six indexed languages have a word list to browse.
  it("refuses to swap into a language that cannot be studied", async () => {
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=ja");
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of wasser/i });

    expect(swapButton()).toHaveAttribute("aria-disabled", "true");
    await user.click(swapButton());
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get("source")).toBe("de");
    });
  });

  const AQUA: Record<string, Level> = { aqua: { key: "C1", label: "C1 · Advanced", rank: 18422 } };

  // The other way the pair turns over: not the leading term the swap button takes, but
  // whichever alternative was clicked. A pair no other test looks up, since the card's
  // gloss cache is module-level by design and the one here is the only one with levels.
  it("studies the language a clicked alternative is written in", async () => {
    vi.stubGlobal("fetch", mockFetch(AQUA));
    window.history.replaceState(null, "", "/?source=fr&word=eau&target=en");
    const user = userEvent.setup();
    render(<Workspace />);

    await user.click(await screen.findByRole("button", { name: "aqua" }));

    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect(p.get("source")).toBe("en");
      expect(p.get("target")).toBe("fr");
      expect(p.get("word")).toBe("aqua");
    });
  });

  // Same gate as the swap button: there is nowhere to land in a language we hold no list for.
  it("offers no alternative to click where the target cannot be studied", async () => {
    vi.stubGlobal("fetch", mockFetch(AQUA));
    window.history.replaceState(null, "", "/?source=fr&word=eau&target=ja");
    render(<Workspace />);
    await screen.findByText("C1");
    expect(screen.queryByRole("button", { name: "aqua" })).not.toBeInTheDocument();
  });

  it("restores the source language and word from the URL", async () => {
    window.history.replaceState(null, "", "/?source=es&word=agua");
    render(<Workspace />);
    expect(await screen.findByRole("region", { name: /meaning of agua/i })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/word/agua?source=es"));
  });

  it("reflects the looked-up word and language in the URL", async () => {
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    await waitFor(() => {
      const p = new URLSearchParams(window.location.search);
      expect(p.get("source")).toBe("en");
      expect(p.get("word")).toBe("water");
      expect(p.get("view")).toBe("cefr");
    });
  });

  it("names the looked-up word, as the corpus cases it, in the tab title", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });
    await waitFor(() => expect(document.title).toBe("wordbands: water"));

    await user.click(screen.getByRole("button", { name: "pick word" }));
    await waitFor(() => expect(document.title).toBe("wordbands: Plädoyer"));
  });

  it("announces an unknown word through an alert", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i }); // initial lookup settled

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "missing{Enter}");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/not in the English word list/i);
  });

  // The field is rewritten to the word that was found, so without this the typed word
  // would just vanish — and a wrong redirect would read as the answer.
  // @spec FORM-5
  it("says which word it is showing when a form resolved to its base", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "branched{Enter}");
    await screen.findByText(/base form of/i);
    expect(screen.getByText(/base form of/i)).toHaveTextContent(/branch.*branched/);
  });

  // @spec FORM-8
  it("says the word it shows is the one typed, written with ß", async () => {
    window.history.replaceState(null, "", "/?source=de&word=strasse");
    render(<Workspace />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Showing Straße, which is “strasse” written with ß."),
    );
  });

  // @spec FORM-8
  it("names every letter the typed word wrote as a stand-in", async () => {
    window.history.replaceState(null, "", "/?source=de&word=gruessen");
    render(<Workspace />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Showing grüßen, which is “gruessen” written with ü and ß."),
    );
  });

  it("says nothing of the sort for a word found as typed", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "care{Enter}");
    await screen.findByRole("region", { name: /meaning of care/i });
    expect(screen.queryByText(/base form of/i)).toBeNull();
  });

  // A live region mounted in the same commit as its text is announced by some screen
  // readers and not others, so the empty region has to precede the redirect.
  // @spec FORM-6
  it("announces the redirect from a region that was already on the page", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("region", { name: /meaning of water/i });

    // Present and empty before anything redirects, and polite rather than assertive:
    // the word was found, so there is nothing to interrupt for.
    const live = screen.getByRole("status");
    expect(live).toBeEmptyDOMElement();
    expect(live).not.toHaveAttribute("aria-live", "assertive");

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "branched{Enter}");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/base form of/i));
    // The same node, not a replacement — that is what makes it announce.
    expect(screen.getByRole("status")).toBe(live);
  });
});

describe("the etymology link", () => {
  // @spec ETYM-1
  it("links the looked-up word to its etymology, in a new tab, named by the word", async () => {
    window.history.replaceState(null, "", "/?source=de&word=wasser&target=en");
    render(<Workspace />);
    // As the corpus cases it, which is the DWDS entry's own casing.
    const link = await screen.findByRole("link", { name: "Etymology of Wasser" });
    expect(link).toHaveTextContent(/^Etymology/);
    expect(link).toHaveAttribute("href", "https://www.dwds.de/wb/Wasser#etymwb-1");
    expect(link).toHaveAttribute("hreflang", "de");
    expect(link).toHaveAttribute("target", "_blank");
    // The sentence the card's links point at, said once for all of them.
    const google = await screen.findByRole("link", { name: "Google Translate: Wasser in English" });
    expect(link.getAttribute("aria-describedby")).toBe(google.getAttribute("aria-describedby"));
    expect(link).toHaveAccessibleDescription("Opens in a new tab.");
    expect(screen.getAllByText("Opens in a new tab.")).toHaveLength(1);
  });

  // @spec ETYM-1
  it("offers the etymology in every source language", async () => {
    for (const source of SOURCE_LANGS) {
      window.history.replaceState(null, "", `/?source=${source}&word=ola`);
      render(<Workspace />);
      expect(await screen.findByRole("link", { name: "Etymology of ola" })).toHaveAttribute(
        "href",
        etymologyHref("ola", source),
      );
      cleanup();
    }
  });

  // @spec ETYM-4
  it("goes while a failed lookup's error shows, and comes back with the next word", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await screen.findByRole("link", { name: "Etymology of water" });

    const input = screen.getByRole("combobox", { name: /look up a word/i });
    await user.clear(input);
    await user.type(input, "missing{Enter}");
    await screen.findByRole("alert");
    // The card still shows water, and a link beside "missing" would read as that word's.
    expect(screen.getByRole("region", { name: /meaning of water/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /etymology/i })).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "care{Enter}");
    expect(await screen.findByRole("link", { name: "Etymology of care" })).toBeInTheDocument();
  });

  // @spec ETYM-4
  it("stays on the card's word, in its own dictionary, while a switch of language is in flight", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("/api/word/agua?source=es")) await gate;
        return answer(url);
      }),
    );
    const user = userEvent.setup();
    render(<Workspace />);
    const box = screen.getByRole("combobox", { name: /look up a word/i });
    await screen.findByRole("link", { name: "Etymology of water" });
    // Typed, so the switch keeps it and asks Spanish for it.
    await user.clear(box);
    await user.type(box, "agua{Enter}");
    await screen.findByRole("link", { name: "Etymology of agua" });

    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Español/ }));
    expect(screen.getByRole("region", { name: /meaning of agua/i })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Etymology of agua" });
    expect(link).toHaveAttribute("href", etymologyHref("agua", "en"));
    expect(link).toHaveAttribute("hreflang", "en");

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Etymology of agua" })).toHaveAttribute("hreflang", "es"),
    );
    expect(screen.getByRole("link", { name: "Etymology of agua" })).toHaveAttribute(
      "href",
      etymologyHref("agua", "es"),
    );
  });
});

describe("Back and Forward", () => {
  // Drops entries an earlier test left ahead, so a length counts only this test's.
  beforeEach(() => window.history.pushState(null, "", "/?word=water"));

  const params = () => new URLSearchParams(window.location.search);
  const field = () => screen.getByRole("combobox", { name: /look up a word/i });
  // The page has caught up once the word it looked up is in the URL.
  const settled = (word: string) => waitFor(() => expect(params().get("word")).toBe(word));

  // @spec URL-8, URL-9
  it("step through the words looked up", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await settled("water");
    const start = window.history.length;

    await user.click(screen.getByRole("button", { name: "pick word" }));
    await settled("Plädoyer");
    expect(window.history.length).toBe(start + 1);

    window.history.back();
    expect(await screen.findByRole("region", { name: /meaning of water/i })).toBeInTheDocument();
    expect(field()).toHaveValue("water");

    window.history.forward();
    expect(await screen.findByRole("region", { name: /meaning of Plädoyer/i })).toBeInTheDocument();
    expect(field()).toHaveValue("Plädoyer");
    // Forward had an entry to go to, and arriving there pushed none.
    expect(window.history.length).toBe(start + 1);
  });

  // @spec URL-8, URL-9
  it("step through views, languages and bands too, restoring each", async () => {
    const user = userEvent.setup();
    render(<Workspace />); // en → es, CEFR
    await settled("water");
    const start = window.history.length;
    const view = (name: string) => screen.getByRole("radio", { name });
    const target = () => screen.getByRole("combobox", { name: /target language/i });

    await user.click(view("Frequency"));
    await waitFor(() => expect(params().get("view")).toBe("freq"));
    await user.click(screen.getByRole("button", { name: "pick band" }));
    await waitFor(() => expect(params().get("band")).toBe("B2"));
    await user.click(target());
    await user.click(await screen.findByRole("option", { name: /Deutsch/ }));
    await waitFor(() => expect(params().get("target")).toBe("de"));
    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Italiano/ }));
    await waitFor(() => expect(params().get("source")).toBe("it"));
    expect(params().has("word")).toBe(false);
    expect(window.history.length).toBe(start + 4);

    window.history.back();
    expect(await screen.findByRole("region", { name: /meaning of water/i })).toBeInTheDocument();
    expect(field()).toHaveValue("water");
    expect(screen.getByText("pinned band: B2")).toBeInTheDocument();
    expect(target()).toHaveTextContent("DE");

    window.history.back();
    await waitFor(() => expect(target()).toHaveTextContent("ES"));
    expect(screen.getByText("pinned band: B2")).toBeInTheDocument();

    window.history.back();
    expect(await screen.findByText("pinned band: none")).toBeInTheDocument();
    expect(view("Frequency")).toHaveAttribute("aria-checked", "true");

    window.history.back();
    await waitFor(() => expect(view("CEFR")).toHaveAttribute("aria-checked", "true"));

    // All four steps at once, as from the browser's history menu, to the entry with no word.
    window.history.go(4);
    expect(await screen.findByRole("region", { name: "Meaning" })).toBeInTheDocument();
    expect(field()).toHaveValue("");
    expect(target()).toHaveTextContent("DE");
    expect(screen.getByText("pinned band: none")).toBeInTheDocument();
    expect(view("Frequency")).toHaveAttribute("aria-checked", "true");
    expect(window.history.length).toBe(start + 4);
  });

  // @spec URL-8
  it("adds no entry for asking again for the word on screen", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await settled("water");
    const start = window.history.length;

    await user.clear(field());
    await user.type(field(), "WATER{Enter}");
    await waitFor(() => expect(field()).toHaveValue("water")); // the lookup has landed
    expect(window.history.length).toBe(start);
  });

  // @spec URL-9, URL-13
  it("step back to the empty page it opened on, with the band it pinned", async () => {
    window.history.replaceState(null, "", "/");
    const user = userEvent.setup();
    render(<Workspace />);
    await waitFor(() => expect(params().get("source")).toBe("en"));
    const start = window.history.length;

    await user.click(screen.getByRole("button", { name: "pick band" }));
    await waitFor(() => expect(params().get("band")).toBe("B2"));
    await user.click(screen.getByRole("button", { name: "pick word" }));
    await settled("Plädoyer");
    expect(window.history.length).toBe(start + 2);

    window.history.back();
    await waitFor(() => expect(field()).toHaveValue(""));
    expect(screen.getByRole("region", { name: "Meaning" })).toBeInTheDocument();
    expect(screen.getByText("pinned band: B2")).toBeInTheDocument();
    expect(params().has("word")).toBe(false);
  });

  // A link to a word the list lacks still names the word it asked for.
  it("keeps a link's word in the URL when the list lacks it", async () => {
    window.history.replaceState(null, "", "/?source=en&word=missing");
    render(<Workspace />);
    await screen.findByRole("alert");
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(params().get("word")).toBe("missing");
  });

  // @spec URL-10
  it("adds no entry for the page it opened on, though it rewrites that URL", async () => {
    window.history.replaceState(null, "", "/?lang=de&word=wasser&tl=en");
    const start = window.history.length;
    render(<Workspace />);
    await settled("Wasser");
    expect(params().get("source")).toBe("de");
    expect(params().has("lang")).toBe(false);
    expect(window.history.length).toBe(start);
  });

  // The skip link adds an entry of its own, with the scenario unchanged.
  it("leaves the page alone when only the fragment changes", async () => {
    const user = userEvent.setup();
    render(<Workspace />);
    await settled("water");
    await user.clear(field());
    await user.type(field(), "ca");

    window.location.hash = "main";
    await act(() => new Promise((resolve) => setTimeout(resolve, 0))); // its popstate
    expect(field()).toHaveValue("ca");
  });

  // @spec URL-12
  it("keeps the URL where it was when a switch of language finds no word", async () => {
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        String(url).includes("/api/word/ola?source=es") ? new Response("down", { status: 503 }) : answer(url),
      ),
    );
    const user = userEvent.setup();
    render(<Workspace />);
    await settled("water");
    // Typed, so the switch keeps it and asks Spanish for it.
    await user.clear(field());
    await user.type(field(), "ola{Enter}");
    await settled("ola");
    const before = window.location.search;

    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: /Español/ }));
    // Marked invalid only once the lookup is over.
    await waitFor(() => expect(field()).toHaveAttribute("aria-invalid", "true"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(window.location.search).toBe(before);
  });

  // @spec URL-11
  it("shows the last word asked for when an earlier lookup answers after it", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answer = mockFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("/api/word/slow")) await gate;
        return answer(url);
      }),
    );
    const user = userEvent.setup();
    render(<Workspace />);
    await settled("water");

    await user.clear(field());
    await user.type(field(), "slow{Enter}");
    await user.click(screen.getByRole("button", { name: "pick word" }));
    await settled("Plädoyer");

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole("region", { name: /meaning of Plädoyer/i })).toBeInTheDocument();
    expect(params().get("word")).toBe("Plädoyer");
  });
});

const params = () => new URLSearchParams(window.location.search);

describe("the defining segment", () => {
  // Fondue stacks an active and an inactive copy of each label, so the radio's text reads
  // "DefiningDefining" and only the aria-label names it once. See ViewToggle.
  const toggle = () => screen.findByRole("radiogroup", { name: "Band view" });

  // @spec BAND-11
  it("is offered for every language but Latin", async () => {
    for (const source of SOURCE_LANGS.filter(hasDefining)) {
      window.history.replaceState(null, "", `/?source=${source}`);
      render(<Workspace />);
      const t = await toggle();
      expect(within(t).getByRole("radio", { name: "Defining level" }), source).toBeInTheDocument();
      cleanup();
    }
  });

  // @spec BAND-11
  it("gives way to CEFR in Latin, and comes back with a language that has it", async () => {
    window.history.replaceState(null, "", "/?source=la&view=defining&band=D2");
    const user = userEvent.setup();
    render(<Workspace />);
    const t = await toggle();
    expect(within(t).queryByRole("radio", { name: "Defining level" })).toBeNull();
    expect(within(t).getByRole("radio", { name: "CEFR" })).toBeChecked();
    // The pinned band is one of the view that is not shown.
    expect(screen.getByText("pinned band: none")).toBeInTheDocument();
    await waitFor(() => expect(params().get("view")).toBe("cefr"));
    expect(params().get("band")).toBeNull();

    await user.click(screen.getByRole("combobox", { name: /source language/i }));
    await user.click(await screen.findByRole("option", { name: "Español" }));
    await waitFor(() =>
      expect(within(screen.getByRole("radiogroup", { name: "Band view" })).getByRole("radio", { name: "Defining level" })).toBeChecked(),
    );
  });
});

describe("Latin", () => {
  const serve = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        const { pathname, searchParams } = new URL(String(url), "http://localhost");
        if (!pathname.startsWith("/api/word/")) return new Response("no", { status: 404 });
        const word = decodeURIComponent(pathname.slice("/api/word/".length));
        const la = searchParams.get("source") === "la";
        return Response.json({
          word, forms: [word], rank: 1,
          freq: { key: "1", label: "Top 1,000" }, cefr: { key: "A1", label: "A1 · Beginner" },
          ...(la && { definitions: [{ pos: "verb", text: "to seek, look for; to ask" }] }),
        });
      }),
    );
  const swap = () => screen.getByRole("button", { name: "Swap the source and target languages" });

  // @spec WIKT-8
  it("swaps into English on the definition's first word", async () => {
    serve();
    window.history.replaceState(null, "", "/?source=la&word=quaero&target=en");
    render(<Workspace />);
    await screen.findByText(/to seek, look for/);
    await userEvent.click(swap());
    await waitFor(() => expect(params().get("word")).toBe("seek"));
    expect(params().get("source")).toBe("en");
    expect(params().get("target")).toBe("la");
  });

  // The definition is English, so it names no word of Spanish.
  // @spec WIKT-8
  it("swaps into any other language on an empty field", async () => {
    serve();
    window.history.replaceState(null, "", "/?source=la&word=quaero&target=es");
    render(<Workspace />);
    await screen.findByText(/to seek, look for/);
    await userEvent.click(swap());
    await waitFor(() => expect(params().get("source")).toBe("es"));
    expect(params().get("word")).toBeNull();
  });

  // @spec ETYM-2
  it("says the etymology it links to is written in English", async () => {
    serve();
    window.history.replaceState(null, "", "/?source=la&word=quaero&target=en");
    render(<Workspace />);
    expect(await screen.findByRole("link", { name: "Etymology of quaero" })).toHaveAttribute("hreflang", "en");
  });
});
