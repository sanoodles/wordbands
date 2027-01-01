# How the page's accessibility is checked, and what had to be corrected

[`CLAUDE.md`](../CLAUDE.md#what-the-page-says-to-a-machine) holds the rules for the markup. Its section on
contrast says where the probes are.

## The lint rule, and what it cannot see

oxlint runs `jsx-a11y`'s rules over `src`. `apps/web/.oxlintrc.json` lists them, with the reasons.
`pnpm --filter @wordbands/web lint` runs it.

Each place that disables a rule gives the reason above it. Most of those places work
around two blind spots of these rules: a composite using **roving tabindex** looks unfocusable to
`interactive-supports-focus`, because the tabindex is on the children; and an ARIA
combobox's options look inert to `click-events-have-key-events`, because the keys are on
the input.

oxlint's ARIA tables are newer than the plugin's. It does not know `doc-pagefooter`, and it refuses
`aria-label` on `caption` and `code`. Nothing here uses those roles.

## The transcript

`scripts/a11y-transcript.txt` is the deployed page written down as what a screen reader would say.
The comments in `scripts/check-a11y-transcript.mjs` say which pages it reads, and why it reads them so.

| Command | Does |
| --- | --- |
| `pnpm a11y:check [url]` | Transcribe the page and diff it against the file. Exits 1 on any difference |
| `pnpm a11y:update [url]` | Rewrite the file |

Against a running `pnpm dev`, `pnpm a11y:check http://localhost:3000` should read
the same as production, so you can check a change before you push it. The command is not in the pre-push
hook, because it needs a browser and a server, and would double the hook's time.

It **asserts nothing**. It only reports what changed. These are the three layers of checks:

| Layer | Reads | Catches |
| --- | --- | --- |
| `jsx-a11y` | One element, statically | A malformed element, such as a role without its required props or an invalid `aria-*` |
| The suite | One component, in jsdom | A named fact someone thought to assert |
| The transcript | The whole deployed page | Any change in what a screen reader says, even one that no test covers |

It catches **change, not badness**. An intended change makes it fail too. Then run it with
`--update`, and review the diff. That reading is the whole check.

## Where Fondue has to be corrected

All of these depend on Fondue's internals, so read this list when Fondue is upgraded. Most are matched by
structure, because the CSS module's class is a build hash.

| Component | What it does | Corrected in |
| --- | --- | --- |
| `SegmentedControl.Item` | Renders the label twice, so the name reads "CEFRCEFR" | `ViewToggle` in `Workspace.tsx` |
| `SegmentedControl.Root` | Its segments are under 44px | `globals.css` |
| `TextInput.Root` | Paints the placeholder into a sibling div, which a screen reader then reads as text | `WordSearchBox.tsx` |
| `TextInput.Root` | Draws a border too pale for 3:1 | `globals.css` |
| `TextInput.Root` | Writes `aria-invalid` from its own `status` **after** spreading our props, so ours is lost | `WordSearchBox.tsx` |
| `Select` options | Mark the option under the keyboard by a pale fill alone | `globals.css` |
| `Select` options | Pick a row as soon as a finger touches it, even to scroll (`SELECT-1`). The menu then closes under the finger, and a second touch lands on what it covered (`SELECT-2`) | `PICK_ON_CLICK` in `select.ts` |
| `Tooltip.Trigger` | Adds the open tooltip to its child's description | `CefrBadge.tsx`, and `SwapButton` in `Workspace.tsx` |
| `ThemeProvider` | Sets its tokens on its own element, so a token set on `<html>` reaches nothing inside it | `globals.css` |
| `fondue-icons` | Keeps every icon in the page's JS | `next.config.mjs` |
| Its stylesheet | Is one large file for every component, and it blocks the first paint | `build-fondue-css.ts`. `fondue-css.test.ts` fails after an upgrade or a new import, and `build:fondue-css` is the fix. A Dependabot bump of Fondue needs that run too |

| About `Select` | Detail |
| --- | --- |
| The pick on touch | Fondue's source calls it a workaround for a click that touch devices do not fire. Chromium fires it, and so does an iPhone, checked by hand. A report of a tap that picks nothing starts here |
| A wrapper around `Select.Item` does not work | Fondue finds its items by element type |
| Closing the menu moves focus nowhere | Fondue anchors Radix's popover instead of triggering it, so Radix's `triggerRef` is empty. That is why the search field can take focus after a switch of language. Only a browser shows this, and jsdom does not |

The Tailwind preset replaces the outline scales with a single `DEFAULT`, 4px wide with a 2px offset. So
`tw-outline-2` and `-tw-outline-offset-2` generate nothing, and the outline is 4px wide without any
error. Use arbitrary values instead: `tw-outline-[length:2px] tw-outline-offset-[-2px]`.

## Target size

Every control the page owns is at least 44px, which is WCAG 2.5.5 (Enhanced, AAA). On the word
chips that costs about one row per screen, and the cost is accepted.

What is under 44px is so on purpose, and the probe still lists it:

| Under 44px | Why it is not a failure |
| --- | --- |
| The native `<input>` | The frame around it is the target, and that is 44px |
| Links, terms and badges inside a sentence | 2.5.5 exempts them, and padding would space the words apart |
| The badge in the search field | It activates the field it sits in. It has the 24px of 2.5.8 |
| The figure's points, for a mouse | They have 44px for touch. Thousands of points cannot stand 44px apart, and the word list below the figure has the same words |

Two ways of reaching 44 that do not:

| Instead of | Why not |
| --- | --- |
| A pseudo-element hit area | Invisible to a probe reading element rectangles, so it cannot be measured. Real padding can |
| Padding without setting the line height | Fondue's x-small token sets 1.33, so the arithmetic lands 2px short. Set the line height inline on the block, as the caption and the credits do |
