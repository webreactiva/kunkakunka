/** When what had the focus has gone, it goes to the page: at the top of the document, keyboard and screen reader would be lost. */
export function keepFocus(to?: Element | null) {
  if (document.activeElement && document.activeElement !== document.body) return;
  const el = to instanceof HTMLElement && to.isConnected && to !== document.body ? to : document.getElementById("main");
  el?.focus({ preventScroll: true });
}
