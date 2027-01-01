"use client";

import { Select } from "@frontify/fondue/components";
import { PICK_ON_CLICK } from "@/components/select";

/**
 * A language picker that shows only the ISO 639-1 code, to save width. The menu shows each
 * language's own name. The button holds that name too, hidden by globals.css, for screen
 * readers.
 */
export default function LangSelect<T extends string>({
  label,
  describedBy,
  value,
  options,
  onChange,
}: {
  /** Accessible name of the control. */
  label: string;
  /** Element saying what a pick does, read on focus — before the pick (WCAG 3.2.2). */
  describedBy?: string;
  value: T;
  options: { code: T; name: string }[];
  onChange: (code: T) => void;
}) {
  return (
    <Select
      aria-label={label}
      aria-describedby={describedBy}
      value={value}
      // Fondue types the callback as a bare string; it only ever hands back a value
      // one of the items above was mounted with.
      onSelect={(v) => v && onChange(v as T)}
      // The trigger renders the item's markup instead of its label string — which is
      // what lets the code show alone with the endonym still along for the ride.
      showStringValue={false}
    >
      {/* By code, since the code is what each row leads with. @spec LANG-1 */}
      {[...options].sort((a, b) => a.code.localeCompare(b.code)).map(({ code, name }) => (
        // `label` still drives the type-to-find, so typing "esp" reaches Español.
        <Select.Item key={code} value={code} label={name} {...PICK_ON_CLICK}>
          <span className="lang-option">
            <span aria-hidden="true" className="lang-code text-muted-aaa">
              {code.toUpperCase()}
            </span>
            <span lang={code} className="lang-name">
              {name}
            </span>
          </span>
        </Select.Item>
      ))}
    </Select>
  );
}
