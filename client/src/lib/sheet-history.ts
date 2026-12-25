// An open sheet has its own history entry on top of its page's: the same URL and router state plus `sheet: <id>`.
// So Back (the button or the iPhone's edge swipe) closes the sheet and stays on the page. The raw History API is
// used because the router need not know.

const STEP_TIMEOUT = 500; // ms a step back in history may take before we stop waiting for it

type Entry = { id: string; onBack: () => void; onLeave: () => void };
const open: Entry[] = []; // bottom to top
const waiting: (() => void)[] = [];
let stepping: number | undefined; // timer; set while a step back of ours is on its way
let count = 0;

const currentSheet = (): string | undefined => window.history.state?.sheet;

function stepBack(entries = 1) {
  clearTimeout(stepping);
  stepping = window.setTimeout(arrived, STEP_TIMEOUT);
  window.history.go(-entries);
}

function arrived() {
  stepping = undefined;
  while (waiting.length && stepping === undefined) waiting.shift()!();
}

// history.back() is asynchronous: anything added to the history before it arrives would be what it removes
function afterStep(action: () => void) {
  if (stepping === undefined) action();
  else waiting.push(action);
}

// `onBack` runs when the user has gone back past the sheet: its entry is gone, and a sheet that stays opens a new one.
// `onLeave` runs when the app itself navigates away. Call the returned release() when the sheet is gone.
export function openSheetEntry(onBack: () => void, onLeave: () => void): () => void {
  const entry = { id: `${Date.now()}-${++count}`, onBack, onLeave }; // unique across reloads
  let released = false;
  afterStep(() => {
    if (released) return;
    open.push(entry);
    window.history.pushState({ ...window.history.state, sheet: entry.id }, '');
  });
  return () => {
    released = true;
    const i = open.indexOf(entry);
    if (i < 0) return;
    open.splice(i, 1);
    // Under another sheet's entry it stays, and is stepped over when that one closes
    if (currentSheet() === entry.id) stepBack();
  };
}

// For navigating to another page: closes the sheets that are open, then runs `navigate` once their entries are gone
export function leaveSheets(navigate: () => void): void {
  afterStep(() => {
    if (!open.length) return navigate();
    waiting.unshift(navigate);
    const leaving = open.splice(0);
    stepBack(leaving.length);
    leaving.forEach((entry) => entry.onLeave());
  });
}

window.addEventListener('popstate', () => {
  const sheet = currentSheet();
  const passed: Entry[] = [];
  while (open.length && open.at(-1)!.id !== sheet) passed.push(open.pop()!);
  passed.forEach((entry) => entry.onBack()); // only now: it may add an entry
  if (sheet && !open.length) stepBack(); // the entry of a sheet that is gone
  else if (stepping !== undefined) {
    clearTimeout(stepping);
    stepping = window.setTimeout(arrived); // not now: the router has yet to hear this event
  }
});

if (currentSheet()) stepBack(); // reloaded with a sheet open
