"use client";

import { Tooltip } from "@frontify/fondue/components";
import type { WordLevel } from "@/lib/types";

// Quiet, because one translation can have six badges. The gap is a margin and the badge cannot be
// selected, so a copied line holds only the translation.
// The padding makes a 24px target. The negative margin takes back the padding on the right.
const PADDED = "tw-px-[5px] tw-py-[5px] -tw-mr-[5px]";

const BADGE =
  "tw-cursor-help tw-select-none tw-align-baseline tw-tabular-nums tw-body-x-small text-muted-aaa";

/**
 * A word's CEFR level. Hover or focus shows the band's name and the rank.
 *
 * `role="img"` lets the badge's name hold all of that, because "A1" alone means little when
 * read aloud. Hidden text would be copied with the translation.
 *
 * `describedBy` is the id of the word. A screen reader says it when the badge gets focus, and
 * not while it reads the line, where the word is just before the badge.
 */
export default function CefrBadge({
  level,
  describedBy,
  padded = false,
}: {
  level: WordLevel;
  /** Id of the element holding the word this level is for. */
  describedBy?: string;
  /**
   * Pad the badge to a 24px target (WCAG 2.5.8). Not for a badge inside a sentence, which the
   * rule exempts, because the padding would push the words apart.
   */
  padded?: boolean;
}) {
  const detail = `${level.label} · rank ${level.rank.toLocaleString()}`;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        {/* Radix adds the open tooltip to its trigger's description, and the tooltip only
            repeats the name. The wrapper takes that, and focus still bubbles up to it. */}
        <span className="tw-ml-1">
          <span
            // Focusable on purpose, so the tooltip is reachable without a mouse.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            role="img"
            aria-label={detail}
            // The name is English prose, and a translation's terms sit in a lang span.
            lang="en"
            aria-describedby={describedBy}
            className={padded ? `${BADGE} ${PADDED}` : BADGE}
          >
            {level.key}
          </span>
        </span>
      </Tooltip.Trigger>
      <Tooltip.Content>{detail}</Tooltip.Content>
    </Tooltip.Root>
  );
}
