import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { AppLayout, useAppShell } from '@/components/app-layout';
import { PageTitle, PushedBar } from '@/components/page-header';
import { parentOf, PUSHED_TITLE, useAppNavigate } from '@/hooks/use-app-navigate';
import { PULL_THRESHOLD } from '@/hooks/use-pull-to-refresh';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { data: { bills: [] } } }) } }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/components/app-header', () => ({ AppHeader: () => null }));
vi.mock('@/components/finance/add-transaction-sheet', () => ({ AddTransactionSheet: ({ open }: { open: boolean }) => (open ? <p>add sheet</p> : null) }));

let nav: ReturnType<typeof useAppNavigate>;
let raw: NavigateFunction;
const Probe = () => {
  nav = useAppNavigate();
  raw = useNavigate();
  const l = useLocation();
  return <div data-testid="path">{l.pathname + l.search + l.hash}</div>;
};
const path = () => screen.getByTestId('path').textContent;

function Counter({ name }: { name: string }) {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`${name} ${n}`}</button>;
}
const counter = () => screen.getByRole('button', { name: /^home \d/, hidden: true });
const Version = () => <p>{`version ${useAppShell().dataVersion}`}</p>;
const LinkToWallets = () => <Link {...useAppNavigate().linkTo('/wallets')}>wallets link</Link>;

const app = (
  <>
    <Probe />
    <Routes>
      <Route path="*" element={
        <AppLayout
          tabs={<>
            <Route path="" element={<><Counter name="home" /><LinkToWallets /></>} />
            <Route path="transactions" element={<p>transactions page</p>} />
            <Route path="profile" element={<p>profile page</p>} />
            <Route path="*" element={<p>404 page</p>} />
          </>}
          pushed={<>
            <Route path="wallets" element={<><PushedBar /><PageTitle id={PUSHED_TITLE} title="Wallets" /><p>wallets page</p><Version /></>} />
            <Route path="bills" element={<p>bills page</p>} />
            <Route path="notifications" element={<p>notifications page</p>} />
          </>}
        />
      } />
    </Routes>
  </>
);
const renderAt = (...entries: (string | { pathname: string; state: object })[]) => render(<MemoryRouter initialEntries={entries}>{app}</MemoryRouter>);
const tabBar = () => screen.queryByRole('navigation', { name: 'Main', hidden: true });

it.each([
  ['/transactions/abc', '/transactions'], ['/wallets', '/profile'], ['/bills', '/profile'], ['/notifications', '/'],
  ['/wallets/', '/profile'], ['/transactions', undefined], ['/transactions/', undefined], ['/', undefined], ['/nope', undefined],
])('parentOf(%s) is %s', (path, parent) => expect(parentOf(path)).toBe(parent));

const kinds: (string | undefined)[] = []; // of the transitions the app started
const startViewTransition = (update: () => Promise<void>) => {
  kinds.push(document.documentElement.dataset.nav);
  const finished = Promise.resolve(update());
  return { ready: finished, finished, skipTransition: () => {} };
};
describe.each([['without page transitions', undefined], ['with page transitions', startViewTransition]])('pushed pages %s', (_, stub) => {
  beforeEach(() => {
    kinds.length = 0;
    if (stub) document.startViewTransition = stub as unknown as typeof document.startViewTransition;
  });
  afterEach(() => { delete (document as Partial<Document>).startViewTransition; });

  it('keeps the covered page mounted, inert and in its state', () => {
    renderAt('/');
    fireEvent.click(counter());
    act(() => nav.go('/wallets'));
    expect(screen.getByTestId('pushed-page')).toHaveTextContent('wallets page');
    expect(counter()).toHaveTextContent('1');
    expect(counter().closest('[inert]')).not.toBeNull();
    expect(tabBar()!.closest('[inert]')).not.toBeNull();
    expect(screen.getByTestId('pushed-page').closest('[inert]')).toBeNull();
    act(() => nav.back());
    expect(screen.queryByTestId('pushed-page')).toBeNull();
    expect(path()).toBe('/');
    expect(counter()).toHaveTextContent('1');
    expect(counter().closest('[inert]')).toBeNull();
  });

  it('a direct link stands alone and Back goes to the parent', () => {
    renderAt('/bills');
    expect(screen.getByText('bills page')).toBeInTheDocument();
    expect(tabBar()).toBeNull();
    act(() => nav.back());
    expect(path()).toBe('/profile');
    expect(screen.getByText('profile page')).toBeInTheDocument();
    expect(screen.queryByText('bills page')).toBeNull();
  });

  it('after a reload the page underneath is there again and Back returns to it', () => {
    renderAt('/', { pathname: '/wallets', state: { background: { pathname: '/', search: '', hash: '' } } });
    expect(screen.getByText('wallets page')).toBeInTheDocument();
    expect(counter().closest('[inert]')).not.toBeNull();
    act(() => nav.back());
    expect(path()).toBe('/');
    expect(screen.queryByTestId('pushed-page')).toBeNull();
  });

  it('going from a pushed page to a tab page leaves it behind', () => {
    renderAt('/');
    act(() => nav.go('/notifications'));
    act(() => nav.go('/transactions'));
    expect(path()).toBe('/transactions');
    expect(screen.queryByTestId('pushed-page')).toBeNull();
    act(() => raw(-1));
    expect(path()).toBe('/');
  });

  it('a pushed page opened from a pushed page takes its place over the same tab page', () => {
    renderAt('/');
    fireEvent.click(counter());
    act(() => nav.go('/notifications'));
    act(() => nav.go('/bills'));
    expect(screen.getByTestId('pushed-page')).toHaveTextContent('bills page');
    expect(counter()).toHaveTextContent('1');
    act(() => nav.back());
    expect(path()).toBe('/');
  });

  it('opening the current tab again adds no history entry', () => {
    renderAt('/transactions', '/');
    act(() => nav.go('/'));
    act(() => raw(-1));
    expect(path()).toBe('/transactions');
  });

  it('a link opens its page; modified clicks are left to the browser', () => {
    renderAt('/');
    const link = screen.getByRole('link', { name: 'wallets link' });
    const meta = createEvent.click(link, { metaKey: true });
    // jsdom cannot open tabs, so stop its "not implemented" navigation after React has seen the event
    let prevented: boolean | undefined;
    window.addEventListener('click', (e) => { prevented = e.defaultPrevented; e.preventDefault(); }, { once: true });
    fireEvent(link, meta);
    expect(prevented).toBe(false);
    expect(path()).toBe('/');
    fireEvent.click(link);
    expect(path()).toBe('/wallets');
  });

  it('the tab bar keeps marking the covered tab', () => {
    renderAt('/');
    act(() => nav.go('/wallets'));
    expect(within(tabBar()!).getByRole('link', { name: 'Home', hidden: true })).toHaveAttribute('aria-current', 'page');
  });

  it('an unknown path is a tab page; a pushed path without a route yet never shows the 404 page', () => {
    const { unmount } = renderAt('/nope');
    expect(screen.getByText('404 page')).toBeInTheDocument();
    expect(screen.queryByTestId('pushed-page')).toBeNull();
    unmount();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // the router's "No routes matched"
    renderAt('/transactions/abc');
    expect(screen.getByTestId('pushed-page')).toBeInTheDocument();
    expect(screen.queryByText('404 page')).toBeNull();
    warn.mockRestore();
  });

  it('takes focus on opening and gives it back on closing', () => {
    renderAt('/');
    counter().focus();
    act(() => nav.go('/wallets'));
    expect(screen.getByTestId('pushed-page')).toHaveFocus();
    delete document.documentElement.dataset.tapGuard; // as if the tap that opened it was long ago
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(path()).toBe('/');
    expect(counter()).toHaveFocus();
  });

  it('gives focus to the page underneath when what opened it is gone', () => {
    renderAt('/');
    const row = document.body.appendChild(document.createElement('button'));
    row.focus();
    act(() => nav.go('/wallets'));
    row.remove(); // a deleted transaction
    act(() => nav.back());
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('two Backs in one tick go back once', () => {
    renderAt('/transactions', '/');
    act(() => nav.go('/wallets'));
    act(() => { nav.back(); nav.back(); });
    expect(path()).toBe('/');
  });

  it.each([
    ['/?add=new', '/'], ['/?month=2026-09', '/?month=2026-09'], ['/', '/'], ['/#notifications', '/#notifications'],
  ])('going to %s, the tab page already underneath, steps back to it instead of listing it twice', (to, url) => {
    renderAt('/transactions', '/');
    fireEvent.click(counter());
    act(() => nav.go('/notifications'));
    kinds.length = 0;
    act(() => nav.go(to));
    expect(path()).toBe(url);
    expect(screen.queryByTestId('pushed-page')).toBeNull();
    expect(counter()).toHaveTextContent('1');
    if (to.includes('add')) expect(screen.getByText('add sheet')).toBeInTheDocument();
    if (stub) expect(kinds).toEqual(['pop']);
    act(() => raw(-1));
    expect(path()).toBe('/transactions');
  });

  it('a browser Back during the step back to the tab page underneath leaves the history as it was', async () => {
    window.history.replaceState(null, '', '/transactions');
    render(<BrowserRouter>{app}</BrowserRouter>);
    await act(async () => nav.go('/'));
    await act(async () => nav.go('/notifications'));
    const pops: string[] = [];
    const onPop = () => {
      pops.push(window.location.pathname);
      if (pops.length === 1) window.history.back(); // the user's, right behind the reply to ours
    };
    window.addEventListener('popstate', onPop);
    await act(async () => { // one act: React commits only after both
      nav.go('/?add=new');
      await vi.waitFor(() => expect(pops).toEqual(['/', '/transactions']));
    });
    expect(window.location.pathname).toBe('/transactions');
    expect(screen.getByText('transactions page')).toBeInTheDocument();
    expect(screen.queryByText('add sheet')).toBeNull();
    await act(async () => { window.history.forward(); await vi.waitFor(() => expect(pops).toHaveLength(3)); });
    expect(path()).toBe('/');
    window.removeEventListener('popstate', onPop);
  });

  it('also when the browser merges the two into one', async () => {
    window.history.replaceState(null, '', '/transactions');
    render(<BrowserRouter>{app}</BrowserRouter>);
    await act(async () => nav.go('/'));
    await act(async () => nav.go('/notifications'));
    const pops: string[] = [];
    const onPop = () => pops.push(window.location.pathname);
    window.addEventListener('popstate', onPop);
    const back = window.history.go.bind(window.history);
    const go = vi.spyOn(window.history, 'go').mockImplementationOnce(() => back(-2)); // jsdom itself would drop one
    await act(async () => {
      nav.go('/?add=new');
      await vi.waitFor(() => expect(pops).toEqual(['/transactions']));
    });
    go.mockRestore();
    expect(window.location.pathname).toBe('/transactions');
    expect(screen.queryByText('add sheet')).toBeNull();
    await act(async () => { window.history.forward(); await vi.waitFor(() => expect(pops).toHaveLength(2)); });
    expect(path()).toBe('/');
    window.removeEventListener('popstate', onPop);
  });

  it('a tap on the current tab does not undo a page that is still opening', () => {
    renderAt('/');
    act(() => { nav.go('/notifications'); nav.go('/'); });
    expect(path()).toBe('/notifications');
  });

  it('names the pushed page after its title', () => {
    renderAt('/');
    act(() => nav.go('/wallets'));
    expect(screen.getByRole('region', { name: 'Wallets' })).toBe(screen.getByTestId('pushed-page'));
  });

  if (stub) it('slides pushed pages, fades tabs, and leaves the same page and the browser back alone', () => {
    renderAt('/');
    const steps: [() => void, string[]][] = [
      [() => nav.go('/?x=1'), []],
      [() => nav.go('/wallets'), ['push']],
      [() => nav.go('/bills'), ['push']],
      [() => nav.back(), ['pop']],
      [() => nav.go('/transactions'), ['tab']],
      [() => nav.go('/transactions'), []],
      [() => nav.go('/bills'), ['push']],
      [() => nav.go('/profile'), ['pop']],
      [() => raw(-1), []],
    ];
    for (const [step, expected] of steps) {
      kinds.length = 0;
      act(step);
      expect(kinds).toEqual(expected);
    }
  });

  it('?add= on a pushed page opens the sheet and keeps the page underneath', () => {
    renderAt('/');
    fireEvent.click(counter());
    act(() => nav.go('/wallets?add=new'));
    expect(screen.getByText('add sheet')).toBeInTheDocument();
    expect(path()).toBe('/wallets');
    expect(counter()).toHaveTextContent('1');
  });

  describe('scrolling', () => {
    const scrollTo = vi.fn();
    beforeEach(() => { scrollTo.mockClear(); HTMLElement.prototype.scrollTo = scrollTo as unknown as HTMLElement['scrollTo']; });
    afterEach(() => { delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo; });

    it('opening and closing a pushed page leaves the covered page where it was', () => {
      renderAt('/');
      scrollTo.mockClear();
      act(() => nav.go('/wallets'));
      act(() => nav.back());
      expect(scrollTo).not.toHaveBeenCalled();
      act(() => nav.go('/transactions'));
      expect(scrollTo).toHaveBeenCalledWith(0, 0);
    });

    const pull = async () => {
      const touch = (type: string, y: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'touches', { value: [{ clientX: 100, clientY: y }] });
        document.body.dispatchEvent(event);
      };
      await act(async () => { touch('touchstart', 100); touch('touchmove', 100 + PULL_THRESHOLD * 3); touch('touchend', 0); });
    };

    it('pull to refresh follows the pushed page, not the covered one', async () => {
      renderAt('/');
      screen.getByTestId('app-scroll').scrollTop = 300;
      act(() => nav.go('/wallets'));
      screen.getByTestId('pushed-page').scrollTop = 300;
      await pull();
      expect(screen.getByText('version 0')).toBeInTheDocument();
      screen.getByTestId('pushed-page').scrollTop = 0;
      await pull();
      expect(screen.getByText('version 1')).toBeInTheDocument();
    });
  });
});
