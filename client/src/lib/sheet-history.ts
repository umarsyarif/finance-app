// An open sheet has its own history entry on top of its page's: the same URL and router state plus `sheet: <id>`.
// So Back (the button or the iPhone's edge swipe) closes the sheet and stays on the page. The raw History API is
// used because the router need not know.

const STEP_TIMEOUT = 500; // ms a step in history may take before we stop waiting for it

type Entry = {
  id: string;
  onBack: () => boolean;
  onLeave: () => void;
  state?: { idx?: number; depth: number }; // as in the history; `depth` counts the entries above the page's own
  url?: string;
};
const open: Entry[] = []; // bottom to top
const untouched: Entry[] = []; // sheets that opened without a tap: no entry yet, see openSheetEntry
const waiting: (() => void)[] = [];
let stepping: number | undefined; // timer; set while a step of ours is on its way
let returning: Entry | undefined; // the sheet that stays open after Back, while we step forward to its entry
let count = 0;

export const currentSheet = (): string | undefined => window.history.state?.sheet;
export const isSheetOpen = () => open.length + untouched.length > 0;

function step(entries: number) {
  clearTimeout(stepping);
  stepping = window.setTimeout(arrived, STEP_TIMEOUT);
  window.history.go(entries);
}
const stepBack = (entries = 1) => step(-entries);

// To the entry that the user's tap created. The iPhone skips one that is added without a tap, and with it the page
// below, so its next Back would leave the page.
function returnTo(entry: Entry) {
  returning = entry;
  const { idx = 0, depth = 0 } = window.history.state ?? {};
  step((entry.state!.idx ?? 0) - idx + entry.state!.depth - depth);
}

function arrived() {
  stepping = undefined;
  if (returning) window.history.pushState(returning.state, '', returning.url); // it never got there
  returning = undefined;
  while (waiting.length && stepping === undefined) waiting.shift()!();
}

// A step is asynchronous: anything added to the history before it arrives would be what a step back removes
function afterStep(action: () => void) {
  if (stepping === undefined) action();
  else waiting.push(action);
}

function enter(entry: Entry) {
  open.push(entry);
  entry.state = { ...window.history.state, sheet: entry.id, depth: (window.history.state?.depth ?? 0) + 1 };
  entry.url = window.location.href;
  window.history.pushState(entry.state, '');
}

// `onBack` runs when the user has gone back past the sheet; it returns true if the sheet stays open.
// `onLeave` runs when the app itself navigates away. Call the returned release() when the sheet is gone.
export function openSheetEntry(onBack: () => boolean, onLeave: () => void): () => void {
  const entry: Entry = { id: `${Date.now()}-${++count}`, onBack, onLeave }; // unique across reloads
  let released = false;
  afterStep(() => {
    if (released) return;
    // Opened by itself (the link of a notification). The iPhone would skip its entry on Back, and with it the page
    // below, so it gets one at the first tap or key. Until then there is nothing typed that Back could lose.
    if (navigator.userActivation?.isActive === false) untouched.push(entry);
    else enter(entry);
  });
  return () => {
    released = true;
    if (untouched.includes(entry)) untouched.splice(untouched.indexOf(entry), 1);
    afterStep(() => {
      const i = open.indexOf(entry);
      if (i < 0) return;
      open.splice(i, 1);
      // Under another sheet's entry it stays, and is stepped over when that one closes
      if (currentSheet() === entry.id) stepBack();
    });
  };
}

// For navigating to another page: closes the sheets that are open, then runs `navigate` once their entries are gone
export function leaveSheets(navigate: () => void): void {
  afterStep(() => {
    untouched.splice(0).forEach((entry) => entry.onLeave());
    if (!open.length) return navigate();
    waiting.unshift(navigate);
    const leaving = open.splice(0);
    stepBack(leaving.length);
    leaving.forEach((entry) => entry.onLeave());
  });
}

// Not every browser counts a pointerup as a tap by then; the click after it always does. Escape never does.
for (const type of ['pointerup', 'click', 'keydown']) {
  window.addEventListener(type, () => {
    if (untouched.length && navigator.userActivation?.isActive !== false) afterStep(() => untouched.splice(0).forEach(enter));
  }, true);
}

window.addEventListener('popstate', (e) => {
  const sheet = currentSheet();
  if (returning && sheet !== returning.id) { // the user's next Back got in first
    e.stopImmediatePropagation();
    return returnTo(returning);
  }
  if (returning) e.stopImmediatePropagation(); // there: for the router nothing has happened
  returning = undefined;
  if (stepping === undefined) untouched.splice(0).forEach((entry) => entry.onLeave()); // the user left their page
  const passed: Entry[] = [];
  while (open.length && open.at(-1)!.id !== sheet) passed.push(open.pop()!);
  const staying = passed.filter((entry) => entry.onBack()).reverse();
  if (staying.length) {
    e.stopImmediatePropagation();
    open.push(...staying);
    return returnTo(open.at(-1)!);
  }
  if (sheet && !open.length) stepBack(); // the entry of a sheet that is gone
  else if (stepping !== undefined) {
    clearTimeout(stepping);
    stepping = window.setTimeout(arrived); // not now: the router has yet to hear this event
  }
}, true); // before the router and page-transition.ts

if (currentSheet()) stepBack(); // reloaded with a sheet open
