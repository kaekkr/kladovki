/** Moves focus to the content of the page. `<main>` takes focus only with a tabindex, and not every layout sets one. */
export function focusMain(document: Document): void {
  const main = document.querySelector('main');
  if (!main) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}
