import { createPath, matchPath, parsePath, useLocation, useNavigate } from 'react-router-dom';
import { runPageTransition } from '@/lib/page-transition';

// The tab page kept alive under a pushed page; travels in history state, so it survives a reload
export type Background = { pathname: string; search: string; hash: string };

const parents: Record<string, string> = {
  '/transactions/:id': '/transactions',
  '/wallets': '/profile',
  '/bills': '/profile',
  '/notifications': '/',
};

// Where Back goes from a pushed page opened directly; undefined = a tab page
export const parentOf = (pathname: string): string | undefined =>
  Object.entries(parents).find(([path]) => matchPath(path, pathname))?.[1];

// Navigation between pages of the app shell
export function useAppNavigate() {
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname, search, hash } = location;
  const onPushed = parentOf(pathname) !== undefined;

  const go = (to: string, state?: object) => {
    // A pushed page only ever sits one level above a tab page, so whatever opens from one takes its place.
    // Opening the current URL again adds no history entry, as with a plain Link.
    const replace = onPushed || to === createPath(location);
    const target = parsePath(to).pathname ?? pathname;
    const toPushed = parentOf(target) !== undefined;
    const background: Background | undefined = onPushed ? location.state?.background : { pathname, search, hash };
    const open = () => { navigate(to, { replace, state: toPushed ? { ...state, background } : state }); };
    if (target === pathname) open();
    // The tab page already underneath: step back to its entry and change that, or history would list it twice
    else if (onPushed && target === background?.pathname) runPageTransition('pop', () => { navigate(-1); }, open);
    else runPageTransition(toPushed ? 'push' : onPushed ? 'pop' : 'tab', open);
  };

  const back = () => runPageTransition('pop', () => {
    if (location.state?.background) navigate(-1);
    else navigate(parentOf(pathname) ?? '/', { replace: true });
  });

  // Spread on a Link or NavLink. Modified clicks (new tab, ...) are left to the browser.
  const linkTo = (to: string) => ({
    to,
    onClick: (e: React.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(to);
    },
  });

  return { go, back, linkTo };
}
