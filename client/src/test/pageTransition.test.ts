import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Update = () => Promise<void> | undefined;
// Stands in for the browser: the test decides when it calls the callback and when the animation ends
class FakeTransition {
  updateDone!: Promise<void>;
  end!: () => void;
  abort!: (reason: Error) => void;
  finished = new Promise<void>((resolve) => { this.end = resolve; });
  ready = new Promise<void>((_, reject) => { this.abort = reject; });
  skipTransition = vi.fn(() => { this.abort(new Error('AbortError')); this.end(); });
  constructor(private update: Update) {}
  run() { this.updateDone = Promise.resolve(this.update()); }
}
let transitions: FakeTransition[];
let act: ReturnType<typeof vi.fn<() => void>>;
const stepBack = () => true; // an act that went back in history
let runPageTransition: typeof import('@/lib/page-transition').runPageTransition;
let pageCommitted: typeof import('@/lib/page-transition').pageCommitted;

const nav = () => document.documentElement.dataset.nav;
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const settled = async (p: Promise<unknown>) => {
  let done = false;
  p.then(() => { done = true; });
  await flush();
  return done;
};
// The tests start on entry 5 of the history; React Router numbers its entries, and a sheet's has the number of its page
const land = (idx: number, state = {}) => {
  window.history.replaceState({ idx, ...state }, '');
  window.dispatchEvent(new PopStateEvent('popstate'));
};
const browserBack = () => land(window.history.state.idx - 1);

beforeEach(async () => {
  vi.useFakeTimers();
  transitions = [];
  act = vi.fn<() => void>();
  document.startViewTransition = ((update: Update) => {
    const vt = new FakeTransition(update);
    transitions.push(vt);
    return vt;
  }) as unknown as typeof document.startViewTransition;
  ({ runPageTransition, pageCommitted } = await import('@/lib/page-transition'));
  window.history.replaceState({ idx: 5 }, '');
  pageCommitted();
});
afterEach(async () => {
  browserBack(); // ends a navigation the test left waiting
  vi.runAllTimers(); // ends the tap guard
  transitions.forEach((vt) => vt.end());
  await flush();
  vi.useRealTimers();
  delete (document as Partial<Document>).startViewTransition;
});

describe('runPageTransition', () => {
  it('without browser support it just navigates, still once per double tap', () => {
    delete (document as Partial<Document>).startViewTransition;
    runPageTransition('push', act);
    expect(act).toHaveBeenCalledTimes(1);
    expect(nav()).toBeUndefined();
    runPageTransition('push', act);
    expect(act).toHaveBeenCalledTimes(1);
    pageCommitted();
    runPageTransition('pop', act);
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('holds the transition until the page is committed', async () => {
    runPageTransition('push', act);
    expect(nav()).toBe('push');
    expect(act).not.toHaveBeenCalled(); // the browser captures the old page first
    pageCommitted(); // some other commit before ours has even started
    transitions[0].run();
    expect(act).toHaveBeenCalledTimes(1);
    expect(await settled(transitions[0].updateDone)).toBe(false);
    pageCommitted();
    expect(await settled(transitions[0].updateDone)).toBe(true);
  });

  it('ignores a second call until the first page is committed', () => {
    runPageTransition('push', act);
    runPageTransition('push', act);
    expect(transitions).toHaveLength(1);
    transitions[0].run();
    runPageTransition('push', act);
    expect(act).toHaveBeenCalledTimes(1);
    pageCommitted();
    runPageTransition('pop', act);
    transitions[1].run();
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('gives up waiting 500ms after the browser asked for the new page', async () => {
    runPageTransition('push', act);
    vi.advanceTimersByTime(2000); // a slow capture of the old page does not count
    transitions[0].run();
    vi.advanceTimersByTime(499);
    expect(await settled(transitions[0].updateDone)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(await settled(transitions[0].updateDone)).toBe(true);
    runPageTransition('pop', act);
    expect(transitions).toHaveLength(2);
  });

  it('clears data-nav when finished, unless a newer transition set it', async () => {
    runPageTransition('push', act);
    transitions[0].run();
    pageCommitted();
    runPageTransition('pop', act);
    transitions[0].end();
    await flush();
    expect(nav()).toBe('pop');
    transitions[1].run();
    pageCommitted();
    transitions[1].end();
    await flush();
    expect(nav()).toBeUndefined();
  });

  it('a second step runs once the first is committed, and the transition waits for both', async () => {
    const second = vi.fn();
    runPageTransition('pop', act, second);
    transitions[0].run();
    expect(second).not.toHaveBeenCalled();
    pageCommitted();
    expect(second).toHaveBeenCalledTimes(1);
    expect(await settled(transitions[0].updateDone)).toBe(false);
    pageCommitted();
    expect(second).toHaveBeenCalledTimes(1);
    expect(await settled(transitions[0].updateDone)).toBe(true);
  });

  it('a skipped transition leaves no unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    runPageTransition('push', act);
    transitions[0].abort(new Error('AbortError'));
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    transitions[0].run();
    pageCommitted();
    vi.useFakeTimers();
  });
});

describe('a slow step back', () => {
  it('keeps its second step after the transition has given up', async () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    vi.advanceTimersByTime(550);
    expect(await settled(transitions[0].updateDone)).toBe(true);
    runPageTransition('pop', act); // a second tap must not step back again
    expect(transitions).toHaveLength(1);
    browserBack(); // the reply
    expect(transitions[0].skipTransition).toHaveBeenCalled(); // its page is not in this animation
    pageCommitted();
    expect(second).toHaveBeenCalledTimes(1);
    pageCommitted();
    runPageTransition('push', act);
    expect(transitions).toHaveLength(2);
  });

  it('also when only the commit is slow', () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    vi.advanceTimersByTime(490);
    browserBack();
    vi.advanceTimersByTime(60);
    pageCommitted();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('that never gets a reply lets go after 2s', () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    vi.advanceTimersByTime(2000);
    runPageTransition('push', act);
    expect(transitions).toHaveLength(2);
    transitions[1].run();
    pageCommitted();
    expect(second).not.toHaveBeenCalled();
  });
});

describe('browser back', () => {
  it('stops our running animation and the wait for the page', async () => {
    runPageTransition('push', act);
    transitions[0].run();
    browserBack();
    expect(transitions[0].skipTransition).toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
    expect(nav()).toBeUndefined();
    runPageTransition('push', act);
    expect(transitions).toHaveLength(2);
  });

  it('stops an animation whose page is already there', () => {
    runPageTransition('push', act);
    transitions[0].run();
    pageCommitted();
    browserBack();
    expect(transitions[0].skipTransition).toHaveBeenCalled();
  });

  it('before the transition callback cancels our navigation', async () => {
    runPageTransition('pop', act);
    browserBack();
    transitions[0].run();
    expect(act).not.toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
  });

  it('the reply to our own Back keeps animating', async () => {
    runPageTransition('pop', stepBack);
    transitions[0].run();
    browserBack();
    expect(transitions[0].skipTransition).not.toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(false);
  });

  it('a second one before our step back is committed drops the second step', async () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    browserBack(); // the reply
    browserBack(); // the user
    expect(transitions[0].skipTransition).toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
    pageCommitted();
    expect(second).not.toHaveBeenCalled();
  });

  it('merged with our step back into one lands further back: the second step is dropped', async () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    land(3);
    expect(transitions[0].skipTransition).toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
    pageCommitted();
    expect(second).not.toHaveBeenCalled();
  });

  it('right after our push, before the new page is there, cancels it', async () => {
    runPageTransition('push', () => window.history.replaceState({ idx: 6 }, ''));
    transitions[0].run();
    land(5);
    expect(transitions[0].skipTransition).toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
  });

  it('during a pop that replaces the page is never a reply', async () => {
    runPageTransition('pop', act);
    transitions[0].run();
    browserBack();
    expect(transitions[0].skipTransition).toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(true);
  });

  it('onto an entry the router has not numbered does no harm', () => {
    const failed = vi.fn();
    window.addEventListener('error', failed);
    window.history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.removeEventListener('error', failed);
    expect(failed).not.toHaveBeenCalled();
    land(5);
  });

  it('never starts a transition', () => {
    browserBack();
    pageCommitted();
    expect(transitions).toHaveLength(0);
    expect(nav()).toBeUndefined();
  });
});

describe('a sheet taking its entry out of the history', () => {
  it('is not the reply to our own step back', async () => {
    const second = vi.fn();
    runPageTransition('pop', stepBack, second);
    transitions[0].run();
    land(5); // the sheet's
    expect(transitions[0].skipTransition).not.toHaveBeenCalled();
    expect(await settled(transitions[0].updateDone)).toBe(false);
    land(4); // the reply
    land(4); // stepping over the entry of an older sheet on that page
    expect(transitions[0].skipTransition).not.toHaveBeenCalled();
    pageCommitted();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does not cancel a page that is on its way, or stop its animation', async () => {
    runPageTransition('push', () => window.history.replaceState({ idx: 6 }, ''));
    transitions[0].run();
    land(6);
    expect(await settled(transitions[0].updateDone)).toBe(false);
    pageCommitted();
    land(6);
    expect(transitions[0].skipTransition).not.toHaveBeenCalled();
  });
});

describe('a double tap whose second tap reaches the new page', () => {
  const setup = () => {
    document.body.innerHTML = '<a href="#x">row</a><nav aria-label="Main"><button>Home</button></nav>';
    const clicked = vi.fn();
    document.body.onclick = clicked;
    const click = (selector: string) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true });
      document.querySelector(selector)!.dispatchEvent(e);
      return e;
    };
    return { clicked, click };
  };
  afterEach(() => { document.body.innerHTML = ''; document.body.onclick = null; });
  const navigateNow = (kind: 'push' | 'pop' | 'tab') => { runPageTransition(kind, act); transitions.at(-1)!.run(); pageCommitted(); };

  it.each(['push', 'pop', 'tab'] as const)('%s: clicks do nothing for the first 300ms', (kind) => {
    const { clicked, click } = setup();
    navigateNow(kind);
    vi.advanceTimersByTime(299);
    expect(click('a').defaultPrevented).toBe(true);
    expect(clicked).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(click('a').defaultPrevented).toBe(false);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('the tab bar, which stays put on a tab switch, keeps working', () => {
    const { clicked, click } = setup();
    navigateNow('tab');
    click('nav button');
    expect(clicked).toHaveBeenCalledTimes(1);
    vi.runAllTimers();
    navigateNow('pop');
    click('nav button');
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('a browser back does not hold up clicks', () => {
    const { clicked, click } = setup();
    browserBack();
    pageCommitted();
    click('a');
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
