import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { BottomSheet } from '@/components/bottom-sheet';
import { useAppNavigate } from '@/hooks/use-app-navigate';

// jsdom has no layout; every sheet here is 600px tall
const HEIGHT = 600;
let reduced: boolean;
let nav: ReturnType<typeof useAppNavigate>;
const setOpen: Record<string, (open: boolean) => void> = {};
const onOpenChange = vi.fn();
const pops = vi.fn(); // the popstate events that the rest of the app hears
// All of them: this listener is added before the app's own, which may keep one to itself
const allPops = vi.hoisted(() => {
  const seen = { count: 0, next: undefined as (() => void) | undefined };
  window.addEventListener('popstate', () => { seen.count++; seen.next?.(); seen.next = undefined; }, true);
  return seen;
});
const setSaving: Record<string, (saving: boolean) => void> = {};

function Sheet({ name, start, dirty }: { name: string; start: boolean; dirty: boolean }) {
  const [open, set] = useState(start);
  const [typed, setTyped] = useState('');
  const [saving, setSavingState] = useState(false);
  setSaving[name] = setSavingState;
  setOpen[name] = set;
  return (
    <>
      <button onClick={() => set(true)}>{`open ${name}`}</button>
      <BottomSheet open={open} onOpenChange={(o) => { onOpenChange(o); set(o); }} title={open ? `${name} title` : ''} dirty={dirty} saving={saving}>
        {open && <><p>{`${name} content`}</p><input aria-label={`${name} field`} defaultValue="" onChange={(e) => setTyped(e.target.value)} />{typed}</>}
      </BottomSheet>
    </>
  );
}
const Probe = () => { nav = useAppNavigate(); const l = useLocation(); return <p data-testid="path">{l.pathname}</p>; };
const show = (open: string[] = ['one'], names = open, dirty: string[] = []) =>
  render(<BrowserRouter><Probe />{names.map((n) => <Sheet key={n} name={n} start={open.includes(n)} dirty={dirty.includes(n)} />)}</BrowserRouter>);

const dialog = (name = 'one') => screen.queryAllByRole('dialog', { hidden: true }).find((d) => d.querySelector('h2')!.textContent === `${name} title`) ?? null;
const y = (name = 'one') => Number(/translate3d\(0(?:px)?, ([-\d.e]+)px/.exec(dialog(name)!.style.transform)![1]);
const settledOpen = (name = 'one') => waitFor(() => expect(y(name)).toBe(0));
// Double taps are ignored for the first 300ms, so outside taps wait
const calm = () => act(() => new Promise((r) => setTimeout(r, 320)));
const gone = (name = 'one') => waitFor(() => expect(dialog(name)).toBeNull());
const sheetId = () => window.history.state?.sheet;
const browserBack = () => act(async () => {
  const before = pops.mock.calls.length;
  window.history.back();
  await vi.waitFor(() => expect(pops.mock.calls.length).toBeGreaterThan(before));
});
// Back past a sheet that stays open: it returns to the sheet's own entry, and the app hears nothing of it
const backAndStay = async (steps = 1) => {
  const [id, length, heard, before] = [sheetId(), window.history.length, pops.mock.calls.length, allPops.count];
  await act(async () => {
    window.history.go(-steps);
    await vi.waitFor(() => expect(allPops.count).toBeGreaterThan(before + 1));
    await new Promise((r) => setTimeout(r, 20));
  });
  expect(sheetId()).toBe(id);
  expect(window.history.length).toBe(length);
  expect(pops.mock.calls.length).toBe(heard);
};

beforeEach(async () => {
  reduced = false;
  vi.clearAllMocks();
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(HEIGHT);
  window.matchMedia = vi.fn(() => ({ get matches() { return reduced; } })) as unknown as typeof window.matchMedia;
  // Each test starts on its own page, one step above another
  window.history.pushState(null, '', '/below');
  window.history.pushState(null, '', '/page');
  window.addEventListener('popstate', pops);
});
afterEach(async () => {
  cleanup(); // a sheet still open leaves the history now, not in the middle of the next test
  await waitFor(() => expect(sheetId()).toBeUndefined());
  await new Promise((r) => setTimeout(r, 10));
  window.removeEventListener('popstate', pops);
  vi.restoreAllMocks();
});

describe('closing', () => {
  it.each([
    ['X', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
    ['an outside tap', () => fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!)],
  ])('%s calls onOpenChange(false) once', async (_, close) => {
    show();
    await settledOpen();
    await calm();
    close();
    close(); // while it moves
    expect(onOpenChange).not.toHaveBeenCalled(); // only at the end, so that it can be caught on its way
    await gone();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('keeps its title and content while it animates closed', async () => {
    show();
    await settledOpen();
    act(() => setOpen.one(false));
    await waitFor(() => expect(y()).toBeGreaterThan(0));
    expect(dialog()).toHaveTextContent('one content');
    await gone();
    expect(onOpenChange).not.toHaveBeenCalled(); // the parent closed it itself
  });

  it('what a closing sheet holds cannot be pressed: a second tap on Save must not save twice', async () => {
    show();
    await settledOpen();
    act(() => setOpen.one(false));
    expect(screen.getByLabelText('one field').closest('[inert]')).not.toBeNull();
    await gone();
  });

  it('an outside tap does nothing while the sheet is still opening', async () => {
    show();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!);
    await settledOpen();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('with reduced motion it opens and closes at once, and still ignores the rest of a double tap', async () => {
    reduced = true;
    show();
    expect(y()).toBe(0);
    await act(() => new Promise((r) => setTimeout(r, 30)));
    fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!);
    expect(dialog()).not.toBeNull();
    await calm();
    fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!);
    expect(dialog()).toBeNull();
    await waitFor(() => expect(sheetId()).toBeUndefined());
  });

  it('gives up focus as it starts and returns it to the opener at the end', async () => {
    show([], ['one']);
    screen.getByText('open one').focus();
    fireEvent.click(screen.getByText('open one'));
    await settledOpen();
    await waitFor(() => expect(screen.getByLabelText('one field')).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.body).toHaveFocus();
    await gone();
    await waitFor(() => expect(screen.getByText('open one')).toHaveFocus());
  });

  it('reopened by the parent on its way down it comes back with fresh content', async () => {
    show();
    await settledOpen();
    fireEvent.change(screen.getByLabelText('one field'), { target: { value: 'old' } });
    act(() => setOpen.one(false));
    await waitFor(() => expect(y()).toBeGreaterThan(0));
    act(() => setOpen.one(true));
    await settledOpen();
    expect(screen.getByLabelText('one field')).toHaveValue('');
    expect(screen.getByLabelText('one field').closest('[inert]')).toBeNull();
    expect(sheetId()).toBeDefined();
  });
});

describe('history', () => {
  beforeEach(() => { reduced = true; }); // no waiting for animations

  it('browser Back closes the sheet at once and stays on the page', async () => {
    show();
    await settledOpen();
    expect(sheetId()).toBeDefined();
    await browserBack();
    expect(dialog()).toBeNull();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/page');
    expect(sheetId()).toBeUndefined();
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('closing with X removes its history entry', async () => {
    reduced = false;
    show();
    await settledOpen();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(sheetId()).toBeDefined(); // kept to the end: it may still be caught
    await gone();
    await waitFor(() => expect(sheetId()).toBeUndefined());
    expect(window.location.pathname).toBe('/page');
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('Back closes only the top of two open sheets', async () => {
    show(['one'], ['one', 'two']);
    await settledOpen();
    act(() => setOpen.two(true));
    await settledOpen('two');
    await browserBack();
    expect(dialog('two')).toBeNull();
    expect(dialog('one')).not.toBeNull();
    await browserBack();
    expect(dialog('one')).toBeNull();
    expect(window.location.pathname).toBe('/page');
  });

  it('a sheet closed underneath another leaves no dead Back', async () => {
    show(['one'], ['one', 'two']);
    await settledOpen();
    act(() => setOpen.two(true));
    await settledOpen('two');
    act(() => setOpen.one(false));
    await gone('one');
    expect(dialog('two')).not.toBeNull();
    act(() => setOpen.two(false));
    await gone('two');
    await waitFor(() => expect(sheetId()).toBeUndefined());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('going forward onto a closed sheet returns by itself', async () => {
    show();
    await settledOpen();
    await browserBack();
    window.history.forward();
    await waitFor(() => expect(pops).toHaveBeenCalledTimes(3)); // back, forward, and back again
    expect(sheetId()).toBeUndefined();
    expect(dialog()).toBeNull();
  });

  it('removed together with its page, it takes its entry along', async () => {
    const { unmount } = show();
    await settledOpen();
    unmount(); // signed out, or the app lock
    await waitFor(() => expect(sheetId()).toBeUndefined());
    expect(window.location.pathname).toBe('/page');
  });

  it('a sheet opened while another one is stepping back gets its own entry', async () => {
    show(['one'], ['one', 'two']);
    const first = sheetId();
    act(() => { setOpen.one(false); setOpen.two(true); });
    await waitFor(() => expect(sheetId()).not.toBe(first));
    await waitFor(() => expect(sheetId()).toBeDefined());
    expect(dialog('two')).not.toBeNull();
    await browserBack();
    expect(dialog('two')).toBeNull();
    expect(window.location.pathname).toBe('/page');
  });

  it.each([['go', () => nav.go('/profile'), '/profile', '/page'], ['back', () => nav.back(), '/', '/below']])(
    'saved, then %s: the navigation waits for the sheet to leave the history', async (_, navigate, path, below) => {
      show();
      await settledOpen();
      act(() => { setOpen.one(false); navigate(); });
      await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(new RegExp(`^${path}$`)));
      expect(window.location.pathname).toBe(path);
      expect(sheetId()).toBeUndefined();
      expect(dialog()).toBeNull();
      await browserBack();
      expect(window.location.pathname).toBe(below);
    });
});

describe('unsaved changes', () => {
  beforeEach(() => { reduced = true; });
  const question = () => screen.queryByRole('alertdialog', { name: 'Discard changes?' });
  const type = () => fireEvent.change(screen.getByLabelText('one field'), { target: { value: 'Coffee' } });
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const kept = () => {
    expect(dialog()).not.toBeNull();
    expect(y()).toBe(0);
    expect(screen.getByLabelText('one field')).toHaveValue('Coffee');
    expect(screen.getByLabelText('one field').closest('[inert]')).toBeNull();
    expect(sheetId()).toBeDefined();
    expect(onOpenChange).not.toHaveBeenCalled();
  };
  const closeBy: Record<string, () => unknown> = {
    X: () => press('Close'),
    Escape: () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
    'outside tap': () => fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!),
    'browser Back': () => backAndStay(),
  };
  const dirty = async () => {
    show(['one'], ['one'], ['one']);
    await settledOpen();
    await calm();
    type();
  };

  it.each(Object.keys(closeBy))('%s on a dirty sheet asks first and keeps it open', async (way) => {
    await dirty();
    await closeBy[way]();
    expect(question()).toBeVisible();
    expect(question()).toHaveAccessibleDescription('What you entered will be lost.');
    kept();
  });

  it('Keep editing returns to the sheet; Discard closes it', async () => {
    await dirty();
    await closeBy.X();
    press('Keep editing');
    await waitFor(() => expect(question()).toBeNull());
    kept();
    await waitFor(() => expect(dialog()).toHaveFocus());
    await closeBy.X();
    press('Discard');
    expect(dialog()).toBeNull();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(question()).toBeNull());
    await waitFor(() => expect(sheetId()).toBeUndefined());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('after Keep editing, browser Back asks again', async () => {
    await dirty();
    await backAndStay();
    press('Keep editing');
    await waitFor(() => expect(question()).toBeNull());
    await backAndStay();
    expect(question()).toBeVisible();
    kept();
    expect(window.location.pathname).toBe('/page');
  });

  it('browser Back while it asks means Keep editing, and the next Back asks again', async () => {
    await dirty();
    await backAndStay();
    await backAndStay();
    await waitFor(() => expect(question()).toBeNull());
    kept();
    await backAndStay();
    expect(question()).toBeVisible();
    kept();
  });

  it('the parent closing a dirty sheet (saved) does not ask', async () => {
    await dirty();
    act(() => setOpen.one(false));
    expect(question()).toBeNull();
    expect(dialog()).toBeNull();
    await waitFor(() => expect(sheetId()).toBeUndefined());
  });

  it('the parent closing it while it asks takes the question along, also for the next opening', async () => {
    await dirty();
    await closeBy.X();
    act(() => setOpen.one(false));
    await waitFor(() => expect(question()).toBeNull());
    expect(dialog()).toBeNull();
    await waitFor(() => expect(sheetId()).toBeUndefined());
    act(() => setOpen.one(true));
    await settledOpen();
    expect(question()).toBeNull();
  });

  it('while a saved sheet slides away, nothing asks any more', async () => {
    reduced = false;
    await dirty();
    act(() => setOpen.one(false));
    await waitFor(() => expect(y()).toBeGreaterThan(0));
    await closeBy.Escape();
    expect(question()).toBeNull();
    await browserBack();
    expect(dialog()).toBeNull();
    expect(question()).toBeNull();
  });

  it('navigating inside the app closes a dirty sheet without asking', async () => {
    await dirty();
    act(() => nav.go('/profile'));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/profile'));
    expect(dialog()).toBeNull();
    expect(question()).toBeNull();
    expect(sheetId()).toBeUndefined();
    await browserBack();
    expect(window.location.pathname).toBe('/page');
  });

  it('going back past two sheets at once closes the clean one and asks for the dirty one', async () => {
    show(['two'], ['two', 'one'], ['one']);
    act(() => setOpen.one(true));
    await settledOpen();
    type();
    await backAndStay(2);
    expect(dialog('two')).toBeNull();
    expect(question()).toBeVisible();
    expect(dialog()).not.toBeNull();
    expect(sheetId()).toBeDefined();
    expect(window.location.pathname).toBe('/page');
  });
});

describe('while the sheet returns to its entry after Back', () => {
  beforeEach(() => { reduced = true; });
  const question = () => screen.queryByRole('alertdialog', { name: 'Discard changes?' });
  // Runs `meanwhile` right after Back has landed, with the step forward on its way
  const during = async (meanwhile: () => void, open = ['one'], dirty = ['one']) => {
    show(open, ['one', 'two'], dirty);
    await waitFor(() => expect(y(open.at(-1))).toBe(0));
    await act(async () => {
      const landed = new Promise<void>((done) => {
        allPops.next = () => queueMicrotask(() => { meanwhile(); done(); });
      });
      window.history.back();
      await landed;
    });
  };

  it('a second Back does not lose the text and does not show the page below', async () => {
    const paths: (string | null)[] = [];
    show(['one'], ['one'], ['one']);
    await settledOpen();
    const id = sheetId();
    const watch = new MutationObserver(() => paths.push(screen.getByTestId('path').textContent));
    watch.observe(screen.getByTestId('path'), { childList: true, characterData: true, subtree: true });
    await act(async () => { window.history.back(); window.history.back(); await new Promise((r) => setTimeout(r, 100)); });
    watch.disconnect();
    expect(sheetId()).toBe(id);
    expect(window.location.pathname).toBe('/page');
    expect(paths).toEqual([]);
    expect(dialog()).not.toBeNull();
    expect(question()).toBeVisible();
  });

  it('the parent closing it leaves no entry behind', async () => {
    await during(() => setOpen.one(false));
    expect(dialog()).toBeNull();
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(sheetId()).toBeUndefined();
    expect(window.location.pathname).toBe('/page');
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('the parent closing it leaves the sheet below open', async () => {
    await during(() => setOpen.two(false), ['one', 'two'], ['two']);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(dialog('two')).toBeNull();
    expect(dialog()).not.toBeNull();
    expect(sheetId()).toBeDefined();
    await browserBack();
    expect(dialog()).toBeNull();
    expect(window.location.pathname).toBe('/page');
  });

  it('navigating waits for it, and then leaves no entry behind', async () => {
    await during(() => nav.go('/profile'));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/profile'));
    expect(dialog()).toBeNull();
    expect(sheetId()).toBeUndefined();
    await browserBack();
    expect(window.location.pathname).toBe('/page');
    expect(sheetId()).toBeUndefined();
  });

  it('another sheet opening waits for it, and gets its entry on top', async () => {
    await during(() => setOpen.two(true));
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(dialog('two')).not.toBeNull();
    await browserBack();
    expect(dialog('two')).toBeNull();
    expect(dialog()).not.toBeNull();
    expect(sheetId()).toBeDefined();
  });

  it('waits no longer than 500ms for a step that never lands', async () => {
    vi.spyOn(window.history, 'go').mockImplementation((n) => { if (n === 1) return; window.History.prototype.go.call(window.history, n); });
    await during(() => nav.go('/profile'));
    expect(screen.getByTestId('path')).toHaveTextContent('/page');
    await act(() => new Promise((r) => setTimeout(r, 600)));
    expect(screen.getByTestId('path')).toHaveTextContent('/profile');
    expect(dialog()).toBeNull();
    expect(sheetId()).toBeUndefined();
    await browserBack();
    expect(window.location.pathname).toBe('/page');
  });
});

describe('while it saves', () => {
  beforeEach(() => { reduced = true; });
  it.each(['X', 'Escape', 'outside tap', 'browser Back'])('%s does nothing, and works again after a failed save', async (way) => {
    const closeBy: Record<string, () => unknown> = {
      X: () => fireEvent.click(screen.getByRole('button', { name: 'Close' })),
      Escape: () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
      'outside tap': () => fireEvent.pointerDown(document.querySelector('[data-sheet-backdrop]')!),
      'browser Back': () => backAndStay(),
    };
    show(['one'], ['one'], ['one']);
    await settledOpen();
    await calm();
    act(() => setSaving.one(true));
    await closeBy[way]();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(dialog()).not.toBeNull();
    expect(y()).toBe(0);
    act(() => setSaving.one(false));
    await closeBy[way]();
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible();
  });
});

// A notification's link. The iPhone skips an entry that was added without a tap, and with it the page below.
describe('opened without a tap', () => {
  let active: boolean;
  beforeEach(() => {
    reduced = true;
    active = false;
    Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ isActive: active }) });
  });
  afterEach(() => { delete (navigator as { userActivation?: unknown }).userActivation; });
  const press = (type: 'pointerUp' | 'click' | 'keyDown', activates = true) => { active = activates; fireEvent[type](screen.getByLabelText('one field')); };
  const opened = async (dirty: string[] = []) => {
    const { length } = window.history;
    show(['one'], ['one', 'two'], dirty);
    await settledOpen();
    expect(sheetId()).toBeUndefined();
    expect(window.history.length).toBe(length);
    return length;
  };
  const question = () => screen.queryByRole('alertdialog', { name: 'Discard changes?' });

  it.each(['pointerUp', 'click', 'keyDown'] as const)('it gets its entry at the first %s, once; then Back asks', async (type) => {
    const length = await opened(['one']);
    press(type);
    const id = sheetId();
    expect(id).toBeDefined();
    expect(window.history.length).toBe(length + 1);
    press('pointerUp');
    press('click');
    expect(sheetId()).toBe(id);
    expect(window.history.length).toBe(length + 1);
    await backAndStay();
    expect(question()).toBeVisible();
    expect(window.location.pathname).toBe('/page');
  });

  it('a press that the browser does not count as a tap (Escape) adds none', async () => {
    const length = await opened();
    press('keyDown', false);
    expect(sheetId()).toBeUndefined();
    expect(window.history.length).toBe(length);
  });

  it.each([
    ['X', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
    ['the parent', () => act(() => setOpen.one(false))],
  ])('closed by %s first, it never gets one: the next Back leaves the page', async (_, close) => {
    const length = await opened();
    close();
    await gone();
    active = true;
    fireEvent.pointerUp(document.body);
    fireEvent.click(document.body);
    expect(sheetId()).toBeUndefined();
    expect(window.history.length).toBe(length);
    await browserBack();
    expect(window.location.pathname).toBe('/below');
  });

  it('Back before any tap leaves the page, and the sheet goes with it', async () => {
    await opened();
    await browserBack();
    expect(window.location.pathname).toBe('/below');
    expect(dialog()).toBeNull();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it('navigating inside the app closes it, and leaves no entry behind', async () => {
    await opened();
    act(() => nav.go('/profile'));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/profile'));
    expect(dialog()).toBeNull();
    active = true;
    fireEvent.pointerUp(document.body);
    expect(sheetId()).toBeUndefined();
    await browserBack();
    expect(window.location.pathname).toBe('/page');
  });

  it('a sheet that a tap opens over it comes second', async () => {
    await opened();
    active = true;
    fireEvent.pointerUp(screen.getByText('open two'));
    fireEvent.click(screen.getByText('open two'));
    await settledOpen('two');
    await browserBack();
    expect(dialog('two')).toBeNull();
    expect(dialog()).not.toBeNull();
    await browserBack();
    expect(dialog()).toBeNull();
    expect(window.location.pathname).toBe('/page');
  });

  it('opened while another sheet steps back, it stays when that step lands', async () => {
    active = true;
    show(['two'], ['one', 'two']);
    await settledOpen('two');
    active = false;
    act(() => { setOpen.one(true); setOpen.two(false); });
    await gone('two');
    await waitFor(() => expect(sheetId()).toBeUndefined());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(dialog()).not.toBeNull();
    press('pointerUp');
    expect(sheetId()).toBeDefined();
  });
});

it('a reload with a sheet open drops its history entry', async () => {
  window.history.pushState({ sheet: 'from before' }, '');
  vi.resetModules();
  await import('@/lib/sheet-history');
  await waitFor(() => expect(pops).toHaveBeenCalledTimes(1));
  expect(sheetId()).toBeUndefined();
  expect(window.location.pathname).toBe('/page');
});

describe('touch', () => {
  let now: number;
  beforeEach(() => { now = 1000; });
  // One finger on `target`; each move is [x, y, ms later]
  const finger = (type: string, target: Element, x: number, clientY: number, ms = 0) => {
    now += ms;
    const event = new Event(type, { bubbles: true, cancelable: true });
    const t = { identifier: 1, clientX: x, clientY, target };
    Object.defineProperties(event, {
      timeStamp: { value: now },
      touches: { value: type === 'touchend' || type === 'touchcancel' ? [] : [t] },
      changedTouches: { value: [t] },
    });
    act(() => { target.dispatchEvent(event); });
  };
  const drag = (target: Element, moves: [number, number, number][]) => {
    finger('touchstart', target, 100, 100);
    for (const [x, dy, ms] of moves) finger('touchmove', target, x, 100 + dy, ms);
  };
  const end = (target: Element, dy: number, ms = 200, type = 'touchend') => finger(type, target, 100, 100 + dy, ms);
  const header = () => screen.getByRole('heading', { name: 'one title', hidden: true });
  const content = () => screen.getByText('one content');
  const scroller = () => content().closest<HTMLElement>('[data-sheet-body]')!;
  const backdrop = () => document.querySelector<HTMLElement>('[data-sheet-backdrop]')!;

  it('the sheet follows the finger from the header, and the backdrop fades with it', async () => {
    show();
    await settledOpen();
    drag(header(), [[100, 4, 16]]);
    expect(y()).toBe(0); // the first 6px decide what the touch is
    finger('touchmove', header(), 100, 256, 16);
    expect(y()).toBe(150);
    expect(Number(backdrop().style.opacity)).toBeCloseTo(0.75);
    end(header(), 156);
    await settledOpen();
    expect(dialog()).not.toBeNull();
  });

  it('held past half and released it closes; a fast flick closes too', async () => {
    show();
    for (const [dy, hold] of [[400, 200], [80, 0]]) {
      await settledOpen();
      drag(header(), [[100, dy / 2, 20], [100, dy, 20]]);
      end(header(), dy, hold);
      await gone();
      await waitFor(() => expect(sheetId()).toBeUndefined());
      act(() => setOpen.one(true));
    }
    await settledOpen();
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it.each([['held past half', 400, 200], ['flicked', 80, 0]])('%s, a dirty sheet settles open again and asks', async (_, dy, hold) => {
    show(['one'], ['one'], ['one']);
    await settledOpen();
    drag(header(), [[100, dy / 2, 20], [100, dy, 20]]);
    end(header(), dy, hold);
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible();
    await settledOpen();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(sheetId()).toBeDefined();
  });

  it('dragged closed while it saves, it settles open without asking', async () => {
    show();
    await settledOpen();
    act(() => setSaving.one(true));
    drag(header(), [[100, 200, 20], [100, 400, 20]]);
    end(header(), 400);
    await settledOpen();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('discarded, it slides away and cannot be caught', async () => {
    show(['one'], ['one'], ['one']);
    await settledOpen();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(y()).toBeGreaterThan(50));
    drag(header(), [[100, -100, 20]]);
    end(header(), -100);
    await gone();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it('pulling above the top resists', async () => {
    show();
    await settledOpen();
    drag(header(), [[100, -106, 50]]);
    expect(y()).toBeLessThan(-20);
    expect(y()).toBeGreaterThan(-60);
    end(header(), -106);
    await settledOpen();
  });

  it('content at its top drags the sheet down; scrolled, sideways or upwards it is left to the browser', async () => {
    show();
    await settledOpen();
    drag(content(), [[100, 60, 50]]);
    expect(y()).toBe(54);
    end(content(), 60);
    await settledOpen();
    for (const [x, dy, scrolled] of [[100, 60, 200], [180, 60, 0], [100, -60, 0]]) {
      scroller().scrollTop = scrolled;
      drag(content(), [[x, dy, 50], [x, dy * 3, 50]]);
      expect(y()).toBe(0);
      end(content(), dy * 3);
    }
  });

  it('a closing sheet can be caught anywhere and pulled back up; a tap lets it go on', async () => {
    show();
    await settledOpen();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(y()).toBeGreaterThan(50));
    finger('touchstart', scroller(), 100, 300);
    const caught = y();
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(y()).toBe(caught);
    finger('touchmove', scroller(), 100, 200, 30);
    expect(y()).toBeLessThan(caught);
    finger('touchend', scroller(), 100, 0, 10);
    await settledOpen();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(y()).toBeGreaterThan(50));
    finger('touchstart', scroller(), 100, 300);
    finger('touchend', scroller(), 100, 300, 50);
    await gone();
  });

  it('a sheet its parent has closed cannot be caught', async () => {
    show();
    await settledOpen();
    act(() => setOpen.one(false));
    await waitFor(() => expect(y()).toBeGreaterThan(50));
    drag(header(), [[100, -100, 20]]);
    end(header(), -100);
    await gone();
  });

  it('touchcancel settles open, however far the sheet was', async () => {
    show();
    await settledOpen();
    drag(header(), [[100, 500, 50]]);
    end(header(), 500, 0, 'touchcancel');
    await settledOpen();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('ends the drag also when what was touched is gone by then', async () => {
    show();
    await settledOpen();
    const skeleton = document.createElement('p');
    scroller().append(skeleton);
    drag(skeleton, [[100, 100, 50]]);
    skeleton.remove(); // the form took its place
    end(skeleton, 100);
    await settledOpen();
  });

  it('with reduced motion it follows the finger and jumps to its end', async () => {
    reduced = true;
    show();
    drag(header(), [[100, 106, 50]]);
    expect(y()).toBe(100);
    end(header(), 106);
    expect(y()).toBe(0);
    drag(header(), [[100, 406, 50]]);
    end(header(), 406);
    expect(dialog()).toBeNull();
    await waitFor(() => expect(sheetId()).toBeUndefined());
  });
});
