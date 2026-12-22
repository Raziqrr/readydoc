/**
 * Moves focus to `target`, but only when the page has none: the focused control was removed or
 * disabled. Someone typing in another field is never pulled out of it.
 */
export function focusIfLost(target: HTMLElement | null): void {
  const active = document.activeElement;
  const isLost = !active || active === document.body || active.matches(':disabled');
  if (isLost) target?.focus({ preventScroll: true });
}
