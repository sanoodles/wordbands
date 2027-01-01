/** The id every new-tab link on the page is described by. */
export const NEW_TAB_HELP = "new-tab-help";

/**
 * Says once, for all links that need it, that the link opens a new tab. Each link points at it
 * as its description, so a screen reader says it on focus. aria-hidden keeps it from being read
 * on its own.
 */
export default function NewTabHelp() {
  return (
    <p id={NEW_TAB_HELP} className="visually-hidden" aria-hidden="true">
      Opens in a new tab.
    </p>
  );
}
