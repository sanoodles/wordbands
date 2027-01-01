import type { TouchEvent } from "react";

/** Longer than a second touch takes to land, and shorter than a reader takes to aim at the page. */
const QUIET_MS = 500;

/**
 * Spread onto every `Select.Item`. Fondue picks a row as soon as a finger touches it, even if the
 * finger is about to scroll. This leaves the pick to the click. It also drops clicks outside the
 * menu for a moment after a touch, or a second touch would hit what the menu covered.
 *
 * It is an object, because Item's types lack both handlers. @spec SELECT-1, SELECT-2
 */
export const PICK_ON_CLICK = {
  onTouchStart: ({ nativeEvent }: TouchEvent) =>
    Object.assign(nativeEvent, { preventDownshiftDefault: true }),
  onTouchEnd: ({ currentTarget }: TouchEvent<HTMLElement>) => {
    const menu = currentTarget.closest("ul");
    const drop = (e: MouseEvent) => {
      if (menu?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", drop, true);
    setTimeout(() => document.removeEventListener("click", drop, true), QUIET_MS);
  },
} as object;
