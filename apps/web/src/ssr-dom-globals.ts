// Fondue's components use browser classes such as `HTMLButtonElement` as soon as they load, and
// the server has none. This adds empty ones on the server, so that the components can load
// there.
//
// It has to run before any Fondue module, so the root layout imports it first, and
// `instrumentation.ts` does too. It does nothing in the browser.
if (typeof globalThis.HTMLElement === "undefined") {
  class ServerHTMLElement {}
  const names = [
    "HTMLElement",
    "HTMLButtonElement",
    "HTMLAnchorElement",
    "HTMLInputElement",
    "HTMLSpanElement",
    "HTMLDivElement",
  ] as const;
  for (const name of names) {
    (globalThis as Record<string, unknown>)[name] ??= ServerHTMLElement;
  }
}

export {};
