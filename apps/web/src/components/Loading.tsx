"use client";

import { LoadingCircle } from "@frontify/fondue/components";

type Size = "xx-small" | "x-small" | "small" | "medium" | "large";

/**
 * The app's one loading indicator: a spinner with a caption, which a screen reader announces.
 * Set `announce={false}` inside a live region, which already announces it.
 */
export default function Loading({
  label = "Loading…",
  size = "medium",
  announce = true,
  className = "",
}: {
  label?: string;
  size?: Size;
  announce?: boolean;
  className?: string;
}) {
  return (
    <div
      role={announce ? "status" : undefined}
      className={`Loading tw-flex tw-items-center tw-gap-2 text-muted-aaa ${className}`}
    >
      <LoadingCircle size={size} />
      <span className="tw-body-small">{label}</span>
    </div>
  );
}
