/** When what had the focus has gone, it goes to the page: at the top of the document, keyboard and screen reader would be lost. */
export function keepFocus(to?: Element | null) {
  if (document.activeElement && document.activeElement !== document.body) return;
  // On a phone only one of the two is on the screen: the note, or the list
  const places = [to instanceof HTMLElement && to !== document.body ? to : null, document.getElementById("main"), document.getElementById("list")];
  places.find((el) => el?.getClientRects().length)?.focus({ preventScroll: true });
}
