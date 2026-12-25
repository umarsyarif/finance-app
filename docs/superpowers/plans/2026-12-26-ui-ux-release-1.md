# UI/UX Release 1 (Requests and Motion) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transactions get a title, an optional note and their own page; pages slide and sheets follow the finger like an iOS app; Home loses its greeting header.

**Architecture:** `AppLayout` renders the tab page at a "background" location and a pushed page as an overlay above it, so the covered page stays mounted. Page animation is the browser's View Transitions API, started only by one navigation hook. One `BottomSheet` on Radix Dialog, moved by a closed-form spring, replaces every sheet and owns one browser history entry while open.

**Tech Stack:** React 19, react-router-dom 7.3 (`BrowserRouter`), Tailwind 4, Radix Dialog, Vitest, Playwright; Express, Prisma, Zod, Jest/Supertest.

**Spec:** `docs/superpowers/specs/2026-12-26-ui-ux-upgrade-design.md`

## Global Constraints

- Work only in `.claude/worktrees/ui-release-1`, branch `feat/ui-release-1`, cut from `main`. Never edit the main checkout or `.claude/worktrees/nav-shell`.
- Run `npm ci` in the worktree's `backend/` and `client/`. Never symlink `node_modules`: `prisma generate` would overwrite the main checkout's client.
- `backend/.env` is a symlink to the main checkout's file (`ln -s ../../../../backend/.env backend/.env`). Never print or modify it.
- No new runtime dependency. Do not hand-edit shadcn files in `client/src/components/ui/`.
- Nothing is pushed to `main` until Task 12: a push with `feat:`/`fix:` commits deploys.
- No test may call real Gemini, push, Binance or exchange-rate services.
- Browsers without `document.startViewTransition` change page without animation; everything else still works.
- Only navigation started inside the app animates. `popstate` never starts a transition or a sheet animation.
- Durations: tab crossfade 150ms; push/pop 350ms `cubic-bezier(0.32, 0.72, 0, 1)`; press scale 0.97. No bounce.
- `prefers-reduced-motion`, WCAG AA contrast and 44px touch targets apply.
- Copy, verbatim: "Title", "Add note", "Note", "Back", "Discard changes?", "This transaction no longer exists", "Connect to the internet to see this transaction", "Delete transaction".
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never commit `.claude/`, `.playwright-mcp/`, `client/dev-dist/`, `test-results/`.
- Browser tests on this Mac: `E2E_WEB_PORT=5182 E2E_CHANNEL=chrome npm run test:e2e` (Task 2 adds both settings; port 5180 belongs to another project). They need `make infra`.

**Not in this release** (spec releases 2 and 3): eyebrow labels, currency switch in the Total card, compact wallet card, search icon, day totals, amount formatting, autofocus, delete with Undo, Summary layout, pill colors, time format.

**Rulings made while planning**

- *The app shell scrolls inside itself.* `nav-shell` holds uncommitted work that moves scrolling from the document into the shell and stops the bottom bar getting stranded on iOS. Kept-alive pages need the same thing, so Task 3 copies that diff. If it is wrong, Task 3 is redone; the original worktree stays untouched.
- *The iPhone is the trial's gate.* No iOS Simulator runtime is installed here. Installing one is a multi-GB download for the owner to choose, not a requirement.
- *Leaving a pushed page for a tab page replaces its history entry.* Cost: one extra Back press when the target is the page underneath.

## Review Focus

1. **Double tap on a row or on Back** must open one page or go back one page. Pinned in Task 5.
2. **Reload while a sheet is open** must not leave a dead Back press. Pinned in Task 6.
3. **A title longer than 100 characters, or none at all:** the long one can be shortened and saved; the empty one shows its category name. Pinned in Task 8.
4. **A failed save** keeps the sheet open with everything typed, and closing still asks. Pinned in Task 7.
5. **A browser without page transitions** still opens and closes every pushed page. Pinned in Task 5.

## File Map

| File (`client/src/` unless noted) | Responsibility |
|---|---|
| `lib/page-transition.ts` (new) | Start a transition, wait for the page to commit, ignore repeats |
| `hooks/use-app-navigate.ts` (new) | `go`, `back`, `linkTo`; which paths are pushed and their parents |
| `components/app-layout.tsx` | Tab page + pushed overlay, shell context, active scroller |
| `lib/spring.ts` (new) | Spring position, rubber band, close-or-stay decision |
| `lib/sheet-history.ts` (new) | One history entry per open sheet |
| `components/bottom-sheet.tsx` (new) | The shared sheet; replaces `assets/form-sheet.tsx` and local copies |
| `hooks/use-transaction.ts`, `pages/TransactionDetail.tsx` (new) | The transaction page; replaces `transaction-details-modal.tsx` |
| `components/notification-bell.tsx` (new) | Bell; replaces `app-header.tsx` |

---

### Task 1: Trial on the iPhone (throwaway, gate)

**Files:** Create `trial/index.html` in the worktree. Never committed; deleted in the last step.

**Interfaces:** Produces the owner's go/no-go and, if tuned, final values for the durations and spring response used in Tasks 5 and 6.

- [x] **Step 1: Create the worktree** and install as in Global Constraints. Check `git status --short` is empty.
- [x] **Step 2: Write `trial/index.html`**, one self-contained file without a framework:
  - `apple-mobile-web-app-capable` meta, so it opens as a Home Screen app.
  - A scrolling list of 40 rows. A tap calls `history.pushState` and slides a detail page in with `startViewTransition`. Its Back button calls `history.back()` with the reverse transition. A `popstate` that did not come from that button swaps the page with no transition.
  - An "Open sheet" button on both pages. The sheet pushes its own history entry, holds a text field and 30 lines of content, follows the finger, and uses the formulas in Task 6. `popstate` closes it instantly.
- [x] **Step 3: Serve it on the local network**

Run: `python3 -m http.server 8091 --directory trial`, then give the owner `http://<Mac LAN address>:8091` (address from `ipconfig getifaddr en0`).

- [x] **Step 4: The owner checks on the iPhone, opened from the Home Screen**
  1. Tap a row, tap Back: slides in, slides out.
  2. Edge swipe back from the detail page: one animation, no flicker.
  3. Edge swipe with the sheet open: the sheet closes, the page stays, no flicker.
  4. Drag, flick, and re-grab the sheet; repeat with the keyboard open.

**STOP here until the owner answers.** If 2 or 3 animates twice or flickers, do not start Task 2; choose the approach again with the owner.

- [x] **Step 5: Clean up.** Record the result and any tuned values under this task, stop the server, delete `trial/`.

**Result (2026-12-26):** all four checks work on the owner's iPhone. No values were tuned: 350ms, `cubic-bezier(0.32, 0.72, 0, 1)`, spring response 0.35s and flick projection 0.499 stand.

---

### Task 2: `note` in the database and API

**Files:**
- Modify: `backend/prisma/schema.prisma:95-112`, `backend/src/schemas/transaction.schema.ts:8-41`, `backend/src/controllers/transaction.controller.ts` (create, update), `client/playwright.config.ts`
- Create: migration `transaction_note` (generated)
- Test: `backend/tests/note.int.ts`

**Interfaces:** Produces `note: string | null` on every transaction the API returns; `note?: string | null` accepted by `POST /api/transactions` and `PATCH /api/transactions/:id`.

- [ ] **Step 1: Write the failing tests** in `backend/tests/note.int.ts`, with the setup and cleanup of `tests/home.int.ts`. `create(extra)` posts a valid transaction plus `extra`; `patch(id, body)` and `read(id)` call the matching routes.

```ts
it('stores a trimmed note and returns it from create, read and list', async () => {
  const t = await create({ note: '  Near Sinchon  ' });
  expect(t.note).toBe('Near Sinchon');
  expect((await read(t.id)).note).toBe('Near Sinchon');
  expect((await list())[0].note).toBe('Near Sinchon');
});
it('a request without note behaves as before', async () => {
  const t = await create({});
  expect(t).toMatchObject({ note: null, description: 'x' });
});
it('update: omitted keeps, blank clears', async () => {
  const t = await create({ note: 'keep' });
  expect((await patch(t.id, { amount: 5 })).body.data.transaction.note).toBe('keep');
  expect((await patch(t.id, { note: '   ' })).body.data.transaction.note).toBeNull();
});
it('rejects 1001 characters, accepts 1000', async () => {
  const t = await create({ note: 'a'.repeat(1000) });
  expect((await patch(t.id, { note: 'a'.repeat(1001) })).status).toBe(400);
});
it('transfer rows have a null note and keep the transfer note', async () => {
  const [row] = await transferRows({ note: 'rent' });
  expect(row.note).toBeNull();
  expect(row.transfer.note).toBe('rent');
});
```

- [ ] **Step 2: Run, expect FAIL**: `make infra`, then `cd backend && npx cross-env NODE_ENV=development jest --testMatch '**/note.int.ts' --runInBand --forceExit`. `note` is `undefined`.
- [ ] **Step 3: Implement**
  - Schema: `note String?` after `description`, and above `description` the comment `// The transaction's title in the app; the name stays for older clients and rollbacks`.
  - `npx prisma migrate dev --name transaction_note`. The SQL must be exactly one `ALTER TABLE "transactions" ADD COLUMN "note" TEXT;`.
  - Zod, shared by both schemas: `const note = string().trim().max(1000, 'Note is too long').nullish().transform((v) => (v === undefined ? undefined : v || null));`
  - Controllers pick `note` explicitly; update sets it only when `!== undefined`.
- [ ] **Step 4: Run, expect PASS**: the same command, then in parallel `npm test`, `npx tsc --noEmit`; then `npm run test:int`.
- [ ] **Step 5: Prove the previous release still works on the migrated database.** In the main checkout, which is still the released code: `cd /Users/umarsyarif/Documents/Dev/Web/finance-app/backend && npm run test:int`. Expected: PASS. Do not run any Prisma command there.
- [ ] **Step 6: Browser test settings.** In `client/playwright.config.ts`: `WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5180)`; `use.channel: process.env.E2E_CHANNEL`. CI sets neither, so CI is unchanged. Run the full browser suite once for a baseline and record any scenario that already fails.
- [ ] **Step 7: Commit** `feat(api): optional note on transactions`

---

### Task 3: The shell scrolls inside itself; lists refresh in place

**Files:**
- Modify: `components/app-layout.tsx`, `components/app-footer.tsx:18`, `hooks/use-pull-to-refresh.ts`, `hooks/use-wallets.ts`, `hooks/use-transactions.ts`, `hooks/use-bills.ts`, `hooks/use-notifications.ts`, `pages/{Dashboard,Transactions,Wallets,Bills,Notifications,Profile}.tsx`, `components/finance/wallet-cards.tsx`
- Test: `test/{DeepLinks,usePullToRefresh,useTransactions,Notifications}.test.tsx`

**Interfaces:**
- Produces: `usePullToRefresh(onRefresh, scrollRef?: RefObject<HTMLElement | null>)`; `useWallets(refreshKey = 0)`; `useBills(refreshKey = 0)`; `useNotifications(refreshKey = 0)`; `useAppShell(): AppShellContext` from a React context whose default is `dataVersion: 0`, undefined selections and no-op functions, so pages render in tests without a shell.

- [ ] **Step 1: Copy the unfinished shell work, leaving its worktree alone**

```bash
git -C ../nav-shell diff -- client/src | git apply
```

Then add `scrollRef` to the hook's effect dependencies, since Task 4 changes which element scrolls. Run `cd client && npx vitest run`. Expected: PASS.

- [ ] **Step 2: Write the failing tests**

```ts
// useTransactions.test.tsx; the mock returns `limit` rows and total: 25
it('a refresh keeps the rows loaded with Load more', async () => {
  const { result, rerender } = renderHook(({ k }) => useTransactions({ walletId: 'w1', limit: 10, refreshKey: k }), { initialProps: { k: 0 } });
  await waitFor(() => expect(result.current.transactions).toHaveLength(10));
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.transactions).toHaveLength(20));
  rerender({ k: 1 });
  await waitFor(() => expect(lastUrl()).toMatch(/limit=20&.*page=1$/));
  expect(result.current.transactions).toHaveLength(20);
  expect(result.current.hasMore).toBe(true);
});
it('another month starts again at the first page', async () => { /* load more, rerender with month 9 */ expect(lastUrl()).toMatch(/limit=10&.*page=1$/); });

// Notifications.test.tsx
it('a refresh keeps older loaded rows and puts new ones first', async () => { /* 2 pages loaded, refresh returns n0 + page 1 */ expect(ids()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']); });
```

- [ ] **Step 3: Run, expect FAIL**: `npx vitest run src/test/useTransactions.test.tsx src/test/Notifications.test.tsx`
- [ ] **Step 4: Implement**
  - `useTransactions`: when only `refreshKey` changed, or `refetch` is called, request page 1 with `limit × pages loaded` (at most 1000, the server's maximum) and keep `page`. A new query resets to one page. The offline cache key stays the first page's key.
  - `useNotifications`: a refresh replaces the rows it received, keeps already loaded rows older than the last one received, and then leaves the cursor alone.
  - `useWallets(refreshKey)` refetches when the key changes. Pass `dataVersion` in Dashboard, Transactions, Wallets, Profile and WalletCards (`refreshKey` prop), and delete their own "if (dataVersion) refetch()" effects. Bills and Notifications pass `dataVersion` too.
  - Call `notifyDataChanged()` after every successful create, update, delete and set-main in `Wallets.tsx`, after a bill is saved or deleted, and after `markRead` resolves in `Notifications.tsx`.
- [ ] **Step 5: Run, expect PASS**: `npx vitest run`, `npx tsc --noEmit -p tsconfig.app.json`, and browser files `app home wallets notifications`.
- [ ] **Step 6: Commit** `fix(client): pages scroll inside the shell; refreshes keep loaded rows`

---

### Task 4: Pushed pages over a page that stays alive (no animation yet)

**Files:**
- Create: `hooks/use-app-navigate.ts`
- Modify: `Router.tsx`, `components/app-layout.tsx`, `components/app-footer.tsx`, `components/page-header.tsx`, `components/finance/wallet-cards.tsx:126,173`, `components/app-header.tsx`, `pages/{Dashboard,Wallets,Bills,Notifications,Profile}.tsx`
- Test: `test/PushedPages.test.tsx`, `test/DeepLinks.test.tsx`, `test/ProfileLayout.test.tsx`, `e2e/navigation.e2e.ts`, `e2e/SCENARIOS.md`

**Interfaces:**
- Consumes: `useAppShell`, `usePullToRefresh(onRefresh, scrollRef)` from Task 3.
- Produces:

```ts
// hooks/use-app-navigate.ts
export type Background = { pathname: string; search: string; hash: string };
export function parentOf(pathname: string): string | undefined; // undefined = a tab page
export function useAppNavigate(): {
  go(to: string, state?: object): void;
  back(): void;
  linkTo(to: string): { to: string; onClick: (e: React.MouseEvent) => void };
};
// components/app-layout.tsx: both props are <Route> elements
export function AppLayout(props: { tabs: React.ReactNode; pushed: React.ReactNode }): JSX.Element;
// components/page-header.tsx
export function PushedBar(props: { action?: React.ReactNode }): JSX.Element; // "Back" button left, action right
```

- [ ] **Step 1: Write the failing unit tests** in `test/PushedPages.test.tsx`. Render `<Route path="*" element={<AppLayout tabs={…} pushed={…} />} />` in a `MemoryRouter`, with a tab page holding a counter in state and a stub for each pushed page.

```ts
it.each([['/transactions/abc', '/transactions'], ['/wallets', '/profile'], ['/bills', '/profile'], ['/notifications', '/'], ['/transactions', undefined], ['/', undefined]])(
  'parentOf(%s) is %s', (path, parent) => expect(parentOf(path)).toBe(parent));

it('keeps the covered page mounted, inert and in its state', () => {
  fireEvent.click(counter()); // 1
  act(() => nav.go('/wallets'));
  expect(screen.getByTestId('pushed-page')).toBeInTheDocument();
  expect(counter()).toHaveTextContent('1');
  expect(counter().closest('[inert]')).not.toBeNull();
  act(() => nav.back());
  expect(screen.queryByTestId('pushed-page')).toBeNull();
  expect(counter()).toHaveTextContent('1');
  expect(counter().closest('[inert]')).toBeNull();
});
it('a direct link stands alone and Back goes to the parent', () => {
  renderAt('/bills');
  expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  act(() => nav.back());
  expect(path()).toBe('/profile');
});
it('going from a pushed page to a tab page leaves it behind', () => { /* '/' → go('/notifications') → go('/transactions') → history back */ expect(path()).toBe('/'); });
it('leaves modified clicks to the browser', () => { /* linkTo('/wallets').onClick with metaKey */ expect(event.defaultPrevented).toBe(false); });
```

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/PushedPages.test.tsx`
- [ ] **Step 3: Implement**
  - `go`: a pushed target is pushed with `state: { ...state, background }`, where `background` is the current pathname, search and hash; from a pushed page, a tab target uses `replace: true`; anything else is a normal navigate.
  - `back`: `navigate(-1)` when `location.state?.background` exists, else `navigate(parentOf(pathname) ?? '/', { replace: true })`.
  - `AppLayout`: `tabLocation = parentOf(pathname) ? location.state?.background ?? null : location`. When it exists, render `<Routes location={tabLocation}>{tabs}</Routes>` with the scroller and footer inside one wrapper that is `inert` while covered and never changes position in the tree. The scroll reset depends on `tabLocation?.pathname`. `?add=` keeps reading the real location.
  - The pushed page is `<div data-testid="pushed-page" tabIndex={-1}>`, keyed by pathname, `absolute inset-0 z-[45] overflow-y-auto overscroll-y-contain bg-background`, holding a `<main>` with the same width and gutter. It takes focus on opening (`preventScroll`); closing returns focus to the element that had it.
  - Pull to refresh uses the pushed page's element while one is open. Its indicator moves to `z-[46]`.
  - `Router.tsx`: tab routes are `""`, `transactions`, `portfolio`, `profile`, `stats`, `settings`, `*`; pushed routes are `wallets`, `bills`, `notifications`.
  - Replace every in-app `Link`, `NavLink` click and `navigate(path)` in the files above with `linkTo` or `go`. `setSearchParams` calls stay.
  - `PushedBar` is sticky at the top with 44px targets. It goes first in Wallets, Bills and Notifications and replaces the "Home" link.
- [ ] **Step 4: Run, expect PASS**: `npx vitest run`
- [ ] **Step 5: Browser scenarios** in `e2e/navigation.e2e.ts`, listed in `SCENARIOS.md`:
  - NV1 Profile → Wallets → Back: Profile keeps its scroll position.
  - NV2 `/bills` opened directly → Back → `/profile`; `/notifications` → `/`.
  - NV3 Home → card arrow → rename the wallet → Back: Home shows the new name with no reload.
  - NV4 Browser Back from Wallets returns to the same Profile.
  - NV5 Pull down on a pushed page scrolled to its top refreshes it, even when the page underneath is scrolled.

Run: `E2E_WEB_PORT=5182 E2E_CHANNEL=chrome npx playwright test navigation wallets notifications profile assets`. Expected: PASS.

- [ ] **Step 6: Commit** `feat(client): pushed pages keep the page underneath alive`

---

### Task 5: Page transitions

**Files:**
- Create: `lib/page-transition.ts`
- Modify: `hooks/use-app-navigate.ts`, `components/app-layout.tsx`, `index.css:148`
- Test: `test/pageTransition.test.ts`, `test/PushedPages.test.tsx`, `e2e/navigation.e2e.ts`

**Interfaces:**
- Produces:

```ts
export type NavKind = 'push' | 'pop' | 'tab';
export function runPageTransition(kind: NavKind, act: () => void): void;
export function pageCommitted(): void; // AppLayout calls it from a layout effect on location.key
```

- [ ] **Step 1: Write the failing tests**

```ts
it('without browser support it just navigates', () => { delete document.startViewTransition; runPageTransition('push', act); expect(act).toHaveBeenCalledTimes(1); });
it('holds the transition until the page is committed', async () => {
  runPageTransition('push', act);
  expect(document.documentElement.dataset.nav).toBe('push');
  expect(await settled(updateDone)).toBe(false);
  pageCommitted();
  expect(await settled(updateDone)).toBe(true);
});
it('ignores a second call until the first page is committed', () => { // double tap
  runPageTransition('push', act); runPageTransition('push', act);
  expect(act).toHaveBeenCalledTimes(1);
  pageCommitted(); runPageTransition('pop', act);
  expect(act).toHaveBeenCalledTimes(2);
});
it('gives up waiting after 500ms', () => { /* fake timers; no pageCommitted */ });
it('clears data-nav when finished, unless a newer transition set it', async () => { … });
```

In `PushedPages.test.tsx`: two `back()` calls in one tick from a pushed page end on the page underneath, not one entry further; the Task 4 tests also pass with `startViewTransition` stubbed to run its callback.

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/pageTransition.test.ts`
- [ ] **Step 3: Implement.** `runPageTransition` sets `data-nav` on `<html>` before `startViewTransition`; its callback calls `act` and returns a promise that `pageCommitted` resolves. The repeat guard also applies without browser support. `go` uses `push` for a pushed target, `pop` when leaving a pushed page, else `tab`, and starts no transition when the pathname stays the same; `back` uses `pop`.
- [ ] **Step 4: Add the CSS** (decided here because names and layering are easy to get wrong)

```css
::view-transition { pointer-events: none; } /* taps reach the new page while it is still moving */
html[data-nav='tab'] nav[aria-label='Main'] { view-transition-name: tab-bar; } /* only here, or it draws over a sliding page */
html[data-nav='tab']::view-transition-old(root), html[data-nav='tab']::view-transition-new(root) { animation-duration: 150ms; }
html[data-nav='tab']::view-transition-old(tab-bar) { display: none; }
html[data-nav='tab']::view-transition-new(tab-bar) { animation: none; }
html:is([data-nav='push'], [data-nav='pop'])::view-transition-old(root),
html:is([data-nav='push'], [data-nav='pop'])::view-transition-new(root) {
  mix-blend-mode: normal; animation: 350ms cubic-bezier(0.32, 0.72, 0, 1) both;
}
html[data-nav='push']::view-transition-old(root) { animation-name: page-under; }
html[data-nav='push']::view-transition-new(root) { animation-name: page-over; }
html[data-nav='pop']::view-transition-old(root) { animation-name: page-over-out; z-index: 1; }
html[data-nav='pop']::view-transition-new(root) { animation-name: page-under-back; }
@keyframes page-over { from { transform: translateX(100%); } }
@keyframes page-under { to { transform: translateX(-25%); filter: brightness(0.85); } }
/* own keyframes: animation-direction: reverse would also reverse the easing */
@keyframes page-over-out { to { transform: translateX(100%); } }
@keyframes page-under-back { from { transform: translateX(-25%); filter: brightness(0.85); } }
```

Inside the existing reduced-motion block, all `::view-transition-old(root)` and `::view-transition-new(root)` rules become a 120ms opacity fade.

- [ ] **Step 5: Browser scenarios:** NV6 double-clicking a wallet arrow then one Back returns to Home; NV7 NV1–NV3 pass with `reducedMotion: 'reduce'`; NV8 they pass with `document.startViewTransition` removed by an init script; NV9 `page.goBack()` never sets `data-nav`.
- [ ] **Step 6: Run, expect PASS**: `npx vitest run`, and the whole browser suite.
- [ ] **Step 7: Commit** `feat(client): page slide and tab crossfade`

---

### Task 6: The shared bottom sheet

**Files:**
- Create: `lib/spring.ts`, `lib/sheet-history.ts`, `components/bottom-sheet.tsx`
- Modify: `components/finance/{add,edit}-transaction-sheet.tsx`, `pages/{Wallets,Profile,Bills}.tsx`, `components/assets/{cost-sheet,connect-binance-sheet,manual-class-card}.tsx`, `e2e/helpers.ts`
- Delete: `components/assets/form-sheet.tsx`
- Test: `test/spring.test.ts`, `test/BottomSheet.test.tsx`, `e2e/sheets.e2e.ts`

**Interfaces:**
- Produces:

```ts
// lib/spring.ts — pixels, pixels/second, seconds; 0 = open, height = closed
export function springAt(from: number, to: number, velocity: number, t: number): { value: number; velocity: number };
export function rubberBand(overshoot: number, height: number): number;
export function shouldClose(y: number, velocity: number, height: number): boolean;
// lib/sheet-history.ts
export function openSheetEntry(onBack: () => void): () => void; // returns release()
// components/bottom-sheet.tsx — same props as FormSheet, so callers only change the import
export function BottomSheet(props: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string;
  description?: string; dirty?: boolean; children: React.ReactNode;
}): JSX.Element; // `dirty` has no effect until Task 7
```

- [ ] **Step 1: Write the failing unit tests**

```ts
it.each([[310, 0, true], [290, 0, false], [40, 600, true], [400, -400, false], [0, 0, false]])(
  'shouldClose(%d, %d) in a 600px sheet is %s', (y, v, close) => expect(shouldClose(y, v, 600)).toBe(close));
it('starts at the finger position and speed', () => expect(springAt(120, 0, 800, 0)).toEqual({ value: 120, velocity: 800 }));
it('arrives without passing the target', () => { for (let t = 0; t < 1; t += 0.016) expect(springAt(600, 0, 0, t).value).toBeGreaterThanOrEqual(0); expect(springAt(600, 0, 0, 0.6).value).toBeLessThan(1); });
it('pulling up resists', () => { expect(rubberBand(100, 600)).toBeGreaterThan(0); expect(rubberBand(100, 600)).toBeLessThan(60); });

// BottomSheet.test.tsx
it('X, Escape and an outside tap each call onOpenChange(false) once');
it('keeps its title and content while it animates closed'); // parent clears both when open turns false
it('browser Back closes the sheet and stays on the page'); // history.back(); same pathname
it('closing with X removes its history entry'); // history.state.sheet is undefined afterwards
it('Back closes only the top of two open sheets');
```

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/spring.test.ts src/test/BottomSheet.test.tsx`
- [ ] **Step 3: Implement the math**
  - Spring, critically damped, `ω = 2π / 0.35`: with `a = from − to` and `b = velocity + ω·a`, `value = to + (a + b·t)·e^(−ωt)` and `velocity = (b − ω·(a + b·t))·e^(−ωt)`. The animator stops at the target the first time it is reached or crossed, so there is never a bounce.
  - `shouldClose`: `y + velocity × 0.499 > height / 2`.
  - `rubberBand`: `(1 − 1 / (overshoot × 0.55 / height + 1)) × height`.
- [ ] **Step 4: Implement `BottomSheet`** on `@radix-ui/react-dialog`, keeping today's panel classes, title style, X button and screen-reader description, plus a 36×4px handle.
  - Write `transform` and backdrop opacity (`1 − y / height`) straight to the elements in `requestAnimationFrame`, not through React state. Start the opening animation from the content's callback ref: Radix mounts its portal after the first effect.
  - Keep the dialog mounted until the closing animation ends, rendering the last `title` and `children` from while it was open.
  - Closing by the user animates first and calls `onOpenChange(false)` at the end, so a closing sheet can still be grabbed. When the parent sets `open` to false (saved), animate from where it is.
  - Native `touchstart/move/end/cancel` listeners, `touchmove` non-passive. After 6px decide once: drag if the touch began on the handle or header, or if it moves down more than sideways and every scrollable element between the target and the sheet is at its top. Otherwise leave the touch to the browser. Release speed comes from the last 100ms.
  - With reduced motion every animation jumps to its end; dragging still follows the finger.
- [ ] **Step 5: Implement `sheet-history.ts`** with the raw History API, so the router does not re-render: `pushState({ ...history.state, sheet: id }, '')` on open. A module-level stack and one `popstate` listener: if the top sheet's id is gone from `history.state`, pop it and call its `onBack`. `release()` calls `history.back()` only while its own entry is on top, and that `popstate` is ignored. If the module loads with `history.state?.sheet` set (reload with a sheet open), call `history.back()` once. `onBack` closes the sheet instantly, with no animation.
- [ ] **Step 6: Switch every sheet over** and delete `form-sheet.tsx`. Check: `grep -rn "ui/sheet'" client/src` finds only files in `components/ui/`.
- [ ] **Step 7: Browser scenarios** in `e2e/sheets.e2e.ts`. Add `touchDrag(page, from, to, { ms })` to `helpers.ts` using CDP `Input.dispatchTouchEvent`.
  - SH1 Drag the Add sheet's header down 70%: it closes. SH2 Drag 20% and hold, then release: it settles open.
  - SH3 A quick 80px flick closes it. SH4 With the content scrolled down, dragging the content scrolls and does not move the sheet.
  - SH5 Browser Back with a sheet open keeps the URL and closes the sheet; the next Back leaves the page.
  - SH6 Reload with a sheet open: one Back leaves the page. SH7 SH1 and SH2 pass with reduced motion.
- [ ] **Step 8: Run, expect PASS**: `npx vitest run`, and the whole browser suite.
- [ ] **Step 9: Commit** `feat(client): one draggable bottom sheet everywhere`

---

### Task 7: "Discard changes?"

**Files:**
- Modify: `components/bottom-sheet.tsx`, `components/finance/{add,edit}-transaction-sheet.tsx`, `components/finance/{transaction,transfer}-form.tsx`
- Test: `test/BottomSheet.test.tsx`, `test/DiscardChanges.test.tsx`, `e2e/sheets.e2e.ts`

**Interfaces:**
- Consumes: `BottomSheet` and its `dirty` prop from Task 6.
- Produces: `onDirty?: () => void` on `TransactionForm` and `TransferForm`, called when the user changes anything or a photo fills the form.

- [ ] **Step 1: Write the failing tests**

```ts
it.each(['X', 'Escape', 'outside tap', 'browser Back'])('%s on a dirty sheet asks first and keeps it open', async (way) => {
  await closeBy(way);
  expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible();
  expect(onOpenChange).not.toHaveBeenCalled();
});
it('Keep editing returns to the sheet; Discard closes it');
it('after Keep editing, browser Back asks again'); // the history entry was put back
it('the parent closing a dirty sheet (saved) does not ask');
// DiscardChanges.test.tsx, with the real forms
it('an untouched form, or one prefilled from a bill, closes without asking');
it.each(['title', 'amount', 'type', 'category', 'wallet', 'date', 'scanned photo', 'transfer note'])('changing %s asks');
it('a failed save keeps the sheet open with the typed values, and closing still asks');
```

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/BottomSheet.test.tsx src/test/DiscardChanges.test.tsx`
- [ ] **Step 3: Implement.** Every user close goes through one function; when `dirty`, the sheet settles open and `ConfirmationModal` shows "Discard changes?", "What you entered will be lost.", with "Discard" and "Keep editing". On browser Back, open a new sheet entry before asking. In the forms, call `onDirty` from the user's change handlers and after a successful scan, never from effects that set defaults. Both sheets hold `dirty` in state and reset it when `open` changes.
- [ ] **Step 4: Browser scenarios:** SH8 type a title, drag the sheet closed, "Keep editing" keeps the text; SH9 type, browser Back, "Discard" closes the sheet on the same page.
- [ ] **Step 5: Run, expect PASS**, then **commit** `feat(client): ask before discarding a changed transaction`

---

### Task 8: Title and note in the app

**Files:**
- Modify: `hooks/use-transaction-form.ts`, `hooks/use-transactions.ts:98-122`, `components/finance/transaction-form.tsx`, `components/finance/transactions-list.tsx`, `e2e/helpers.ts:101`
- Test: `test/TransactionForm.test.tsx`, `test/TransferRows.test.tsx`, `test/TransactionFormDateHandling.test.tsx`, `test/DeepLinks.test.tsx:61`, `e2e/{dashboard,transactions,capture}.e2e.ts`

**Interfaces:**
- Consumes: the API's `note` from Task 2.
- Produces: `Transaction.note?: string | null`; `toTransaction(api: ApiTransaction): Transaction` exported with `ApiTransaction` from `use-transactions.ts`; `transactionTitle(t: Transaction): string` and `TransactionTile({ transaction, className? })` (the row's icon tile) exported from `transactions-list.tsx`. The unused `title` field leaves `Transaction` and the form data.

- [ ] **Step 1: Write the failing tests**

```ts
it('Title comes after the amount and before Category; it is required');
it('sends description and note, and no title', async () => { expect(post).toHaveBeenCalledWith('/api/transactions', { walletId: 'w1', categoryId: 'c1', amount: 100, description: 'Lunch', note: 'Near Sinchon', date }); });
it('Add note opens and focuses the field; an existing note is already open');
it('clearing an existing note sends an empty string');
it('a 150-character title is shown whole, can be shortened to 149 and saved'); // the field stays valid
it('a new title stops at 100 characters', () => expect(titleInput).toHaveAttribute('maxlength', '100'));
it('an offline save queues the note with the transaction');
it('a row without a title shows its category name');
it('search matches title, note and category');
```

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/TransactionForm.test.tsx src/test/TransferRows.test.tsx`
- [ ] **Step 3: Implement.** Label "Title", placeholder "What was it for?" unchanged, error "Title is required", `maxLength={Math.max(100, formData.description.length)}`. Field order: type and scan, amount, title, category, wallet, date, note. "Add note" is a text button with a plus icon, 44px tall; the field is a three-row `<textarea maxLength={1000}>` labelled "Note". The transfer form keeps its own fields. Note text is never shown in rows.
- [ ] **Step 4: Update the affected tests** (Description label, `title` in expected payloads) and add browser scenario T9: add with a note, then search by a word that only the note contains.
- [ ] **Step 5: Run, expect PASS**: `npx vitest run`, browser files `transactions dashboard capture transfers`, then **commit** `feat(client): transaction title and note`

---

### Task 9: Transaction page

**Files:**
- Create: `hooks/use-transaction.ts`, `pages/TransactionDetail.tsx`
- Modify: `Router.tsx`, `pages/Dashboard.tsx`, `components/finance/transactions-list.tsx`
- Delete: `components/finance/transaction-details-modal.tsx`
- Test: `test/TransactionDetail.test.tsx`, `e2e/{transactions,transfers,app,capture}.e2e.ts`

**Interfaces:**
- Consumes: `go`, `back`, `PushedBar`, `toTransaction`, `transactionTitle`, `TransactionTile`, `EditTransactionSheet`, `counterpart`.
- Produces: route `/transactions/:id`; rows open it with `go('/transactions/' + t.id, { transaction: t })`.

```ts
export function useTransaction(id: string, initial: Transaction | undefined, refreshKey: number):
  { transaction: Transaction | null; status: 'loading' | 'ready' | 'missing' | 'offline' | 'error' };
```

- [ ] **Step 1: Write the failing tests**

```ts
it('shows the tapped row at once, then the server version', async () => { expect(screen.getByText('Lunch')).toBeInTheDocument(); await screen.findByText('Lunch with Rina'); });
it('shows signed amount, title, Type, Category, Wallet and Date; the Note card only with a note');
it('a transaction without a title shows its category name as the heading');
it.each(['EXPENSE', 'INCOME'])('a transfer opened from its %s side shows the same From, To and both amounts');
it('404 shows "This transaction no longer exists", even over a tapped row');
it('no connection and nothing to show: "Connect to the internet to see this transaction"');
it('no connection with a tapped row keeps showing it');
it('another server error with nothing to show: "Couldn\'t load this transaction" and Try again');
it('delete calls the right route for a transaction and for a transfer, then notifies and goes back');
it('a failed delete keeps the page and shows the server message');
```

- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/TransactionDetail.test.tsx`
- [ ] **Step 3: Implement.** Layout as in spec section 3: `PushedBar` with an "Edit" text button; tile, Headline amount with today's color rules, title as the page's `<h1>`; `RowsCard` rows; Note card with line breaks kept (`whitespace-pre-wrap`); "Delete transaction" ("Delete transfer" for a transfer) as a full-width pill in the expense color. Edit opens `EditTransactionSheet` over the page; saving calls `notifyDataChanged`, which refreshes this page and the list. Move the delete call and `ConfirmationModal` texts over from the old modal. Missing, offline and error states keep the Back button.
- [ ] **Step 4: Update the browser scenarios.** The details helper becomes `page.getByTestId('pushed-page')`; T1–T6, TR3, TR4, C4 and the "saving an edit" scenario go through the page. After T3 the page itself shows "Dinner". Add:
  - T10 From a list with a past month (seed 120 rows; a page is 100), a search, a filter, "Load more" and scroll: open a row, Back, and all five are unchanged.
  - T11 Reload on the page, then Back shows Transactions. T12 An unknown id shows the not-found text and Back works.
  - T13 Edit the title from that list: Back shows the new title, same scroll position, no skeleton.
- [ ] **Step 5: Run, expect PASS**: `npx vitest run`, whole browser suite, then **commit** `feat(client): transaction page`

---

### Task 10: Home without the greeting

**Files:**
- Create: `components/notification-bell.tsx`
- Modify: `components/app-layout.tsx`, `pages/Dashboard.tsx`, `e2e/helpers.ts:73`
- Delete: `components/app-header.tsx`, `components/mode-toggle.tsx`
- Test: `test/AppHeaderBell.test.tsx` → `test/NotificationBell.test.tsx`, `test/{HomePage,DeepLinks,ProfileLayout}.test.tsx`, `e2e/{auth,settings,profile,home}.e2e.ts`

**Interfaces:** Produces `NotificationBell({ refreshKey: number })`, with today's bell markup, accessible names and dot.

- [ ] **Step 1: Write the failing tests.** The three bell tests move over unchanged except for the component name. In `HomePage.test.tsx`, with `use-unread-count` mocked: `it('has the bell beside the title and no greeting, name or theme button')`.
- [ ] **Step 2: Run, expect FAIL**: `npx vitest run src/test/NotificationBell.test.tsx src/test/HomePage.test.tsx`
- [ ] **Step 3: Implement.** The bell is the `action` of Home's `PageTitle`. Home gets the same top padding as the other pages. "Overview" stays until release 3.
- [ ] **Step 4: Update the browser scenarios.** A10, G2 and P2 check the avatar or initials on Profile's card instead of Home. P4 becomes "no greeting, avatar link or theme button on any page". Remove `avatarButton`. Add N4: mark all read on Notifications, Back, and the bell has no dot without a reload.
- [ ] **Step 5: Run, expect PASS**, then **commit** `feat(client): Home starts with its title and the bell`

---

### Task 11: Touch feedback

**Files:** Modify `index.css`, `main.tsx`, `components/finance/transactions-list.tsx` (row), `pages/Profile.tsx` (`Row`). Test: `e2e/navigation.e2e.ts`.

**Interfaces:** Produces the attribute `data-press="row"`: darken instead of shrink.

- [ ] **Step 1: Write the failing browser scenarios.** With the mouse held down: NV10 "See all transactions" has computed `scale` `0.97`; NV11 a transaction row has `scale` `none` and a changed background; NV12 with reduced motion the button's `scale` is `none` and its `filter` is not.
- [ ] **Step 2: Run, expect FAIL**: `E2E_WEB_PORT=5182 E2E_CHANNEL=chrome npx playwright test navigation`
- [ ] **Step 3: Implement**
  - `html { -webkit-tap-highlight-color: transparent; }`
  - `button`, `a[href]` and `[role='button']`: `scale: 0.97` when `:active`, not disabled, and not containing another `:active` button or link. Use the `scale` property, not `transform`, which these elements already use. Add `scale` to their transitions at 100ms without dropping the color transitions.
  - `[data-press='row']:active`: muted background, no scale. Links inside running text are excluded.
  - Reduced motion: `filter: brightness(0.94)` instead of scale.
  - `main.tsx`: one empty passive `touchstart` listener on `document.body`; iOS Safari needs it for `:active`.
- [ ] **Step 4: Run, expect PASS**; also D8 (long-press a wallet card). **Commit** `feat(client): touch feedback`

---

### Task 12: Documents, full check, release

**Files:** Modify `DESIGN.md` (lines 246, 251, 258-259 and the motion and screen-map text), `CLAUDE.md` (Frontend and Data Model sections), `client/e2e/SCENARIOS.md`.

- [ ] **Step 1: Update the documents.** `DESIGN.md`: page motion, sheet behaviour, touch feedback, top bar, transaction page. `CLAUDE.md`: `description` is the title and `note` is separate; tab and pushed pages; navigate only with `useAppNavigate`; every sheet is `BottomSheet`; `useAppShell` is a context; the shell scrolls, not the document; `E2E_WEB_PORT` and `E2E_CHANNEL`.
- [ ] **Step 2: Run everything**, unrelated suites in parallel. Backend: `npx tsc --noEmit`, `npm test`, then `npm run test:int`. Client: `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:run`, `npm run build`, then the browser suite. Expected: all pass, or only failures recorded in Task 2 Step 6.
- [ ] **Step 3: Commit** `docs: motion, sheets, transaction page, title and note`
- [ ] **Step 4: The owner checks on the iPhone** against the branch, served on the local network and opened from the Home Screen: edge swipe with and without a sheet, typing in Add with the keyboard open, dragging the sheet with the keyboard open, light and dark, Reduce Motion, tab bar never stranded.
- [ ] **Step 5: Ask the owner before merging.** Pushing to `main` releases a new minor version and migrates the production database (adds one empty column). Use superpowers:finishing-a-development-branch. Once released, tell the owner that the `nav-shell` changes are now in `main`; removing that worktree is their decision.
