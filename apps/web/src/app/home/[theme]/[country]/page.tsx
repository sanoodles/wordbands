import { notFound } from "next/navigation";
import FeedbackLink from "@/components/FeedbackLink";
import ThemeToggle from "@/components/ThemeToggle";
import Workspace from "@/components/WorkspaceClient";
import { cappedWord, pageTitle } from "@/lib/scenario";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { themeOf } from "@/lib/theme";

// Puts a link's word in the tab and in link previews before any script runs.
//
// It repeats the `openGraph` and `twitter` fields, because Next replaces the layout's whole
// object instead of merging it.
// @spec URL-7
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ word?: string | string[] }>;
}) {
  const { word } = await searchParams;
  const title = pageTitle(Array.isArray(word) ? word[0] : word);
  return {
    title,
    openGraph: {
      type: "website" as const,
      siteName: SITE_NAME,
      title,
      description: SITE_DESCRIPTION,
      url: "/",
      locale: "en",
    },
    twitter: { card: "summary" as const, title, description: SITE_DESCRIPTION },
  };
}

// Shared with the footer, which is outside <main> so that it is a landmark of its own. The page
// may be wide, because the word chips and the figure use the width. The prose has its own
// limits. On a phone it is 12px and no less, or a panel's border would touch the edge of the
// screen. `BandBrowser` cancels it there, so change both together.
const GUTTER = "tw-mx-auto tw-max-w-[1760px] tw-px-3 min-[700px]:tw-px-6 min-[900px]:tw-px-10";

export default async function Home({
  params,
  searchParams,
}: {
  params: Promise<{ theme: string; country: string }>;
  searchParams: Promise<{ word?: string | string[] }>;
}) {
  // `next.config.mjs` rewrites `/` to this path. Vercel resolves the client IP to a country,
  // which seeds the source language for a first-time visitor. Off Vercel the path says
  // `none`, which falls back to English.
  const { theme, country } = await params;
  if (!themeOf(theme) || !/^([A-Z0-9]{2}|none)$/.test(country)) notFound();
  const { word } = await searchParams;
  // On a phone the gutter is room taken off the content, so it stays narrow until there
  // is some to spare — vertically as well, where the top padding is blank screen above
  // the title. The cap itself is reasoned about above.
  return (
    <>
      <main
        className={`Home ${GUTTER} tw-pb-8 tw-pt-5 min-[700px]:tw-pb-16 min-[700px]:tw-pt-10`}
        id="main"
        tabIndex={-1}
      >
        <header className="tw-mb-6">
          <div className="tw-mb-1 tw-flex tw-items-start tw-justify-between tw-gap-4">
            <h1 className="tw-heading-xx-large-strong">{SITE_NAME}</h1>
            <ThemeToggle />
          </div>
          {/* line-height 1.5 for blocks of text (WCAG 1.4.8); the Fondue type token
              sets a tighter value, so override it inline. */}
          <p className="tw-body-large tw-max-w-[60ch] text-muted-aaa" style={{ lineHeight: 1.5 }}>
            Which words to learn first.
          </p>
        </header>
        <Workspace
          country={country === "none" ? null : country}
          word={cappedWord(Array.isArray(word) ? word[0] : word)}
        />
      </main>
      {/* The address is the link text, not hidden behind a word: a browser with no mail
          handler leaves a mailto doing nothing, and then it is still readable. A link
          inside a sentence, so the 44px target size does not apply (WCAG 2.5.8). */}
      <footer
        className={`${GUTTER} tw-pb-6 min-[700px]:tw-pb-12 tw-body-x-small text-muted-aaa`}
        style={{ lineHeight: 1.5 }}
      >
        A wrong word, a missing one, or an idea? Write to <FeedbackLink />.
      </footer>
    </>
  );
}
