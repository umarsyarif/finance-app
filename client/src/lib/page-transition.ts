export type NavKind = 'push' | 'pop' | 'tab';

const COMMIT_TIMEOUT = 500; // ms to wait for the new page before giving up
const DOUBLE_TAP = 300; // ms during which a tap on a new page can only be the rest of a double tap

const root = document.documentElement;

type Navigation = { kind: NavKind; acted: boolean; shown: () => void; then?: () => void; timer?: number };
let nav: Navigation | null = null; // ours, while its page is not on screen yet
let running: ViewTransition | null = null;
let guardTimer: number | undefined;

function stopWaiting() {
  clearTimeout(nav?.timer);
  nav?.shown();
  nav = null;
}

// Runs `act`, which navigates, inside a browser page transition where there is one. Ignored while an earlier
// navigation is still waiting for its page (double tap). `then` is a second navigation, for when the first is
// committed; the transition covers both.
export function runPageTransition(kind: NavKind, act: () => void, then?: () => void): void {
  if (nav) return;
  let shown!: () => void;
  const committed = new Promise<void>((resolve) => { shown = resolve; });
  const mine: Navigation = { kind, acted: false, shown, then };
  nav = mine;
  const update = () => {
    if (nav !== mine) return; // a browser back got in first
    mine.acted = true;
    mine.timer = window.setTimeout(stopWaiting, COMMIT_TIMEOUT);
    act();
    return committed;
  };
  if (!document.startViewTransition) { update(); return; }
  root.dataset.nav = kind; // picks the animation in index.css
  const transition = document.startViewTransition(update);
  running = transition;
  transition.ready.catch(() => {}); // rejects when skipped or when the app is in the background
  transition.finished.finally(() => {
    if (running !== transition) return;
    running = null;
    delete root.dataset.nav;
  });
}

// The router applies a navigation later, in its own React transition, so AppLayout reports each new location here
export function pageCommitted(): void {
  if (!nav?.acted) return;
  const { kind, then } = nav;
  if (then) {
    nav.then = undefined;
    then();
    return;
  }
  stopWaiting();
  root.dataset.tapGuard = kind;
  clearTimeout(guardTimer);
  guardTimer = window.setTimeout(() => { delete root.dataset.tapGuard; }, DOUBLE_TAP);
}

// The second tap of a double tap must not press whatever the new page has in that place.
// On a tab switch the tab bar is not part of the new page.
window.addEventListener('click', (e) => {
  const { tapGuard } = root.dataset;
  if (!tapGuard || (tapGuard === 'tab' && (e.target as Element).closest('nav[aria-label="Main"]'))) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

// The browser's own back or forward (also the iPhone's edge swipe) animates by itself or not at all
window.addEventListener('popstate', () => {
  if (nav?.acted && nav.kind === 'pop') return; // the reply to our own Back
  running?.skipTransition();
  stopWaiting();
});
