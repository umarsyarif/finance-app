# UI/UX Release 3 (Improvements) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home and Transactions show real data sooner, amounts are easy to type, a delete can be undone, and a weak connection or a reminder no longer throws the user out of what they were doing.

**Architecture:** Mostly local changes to existing components. Three new units: `AmountField` with pure helpers in `lib/amount.ts` (used by all three amount inputs), `useWalletMonth` (the wallet cards' numbers, which can now be "not known"), and `lib/undo-delete.ts` (creates a deleted item again under its old id, so trying twice saves it once).

**Tech Stack:** React 19, Tailwind 4, Radix Dialog, sonner 2.0.5, Vitest, Playwright; Express, Prisma, Zod, Jest/Supertest.

**Spec:** `docs/superpowers/specs/2026-12-26-ui-ux-upgrade-design.md`, sections 4 (currency switch, small labels), 5, 6 and 7, plus three older problems left out of release 2 (Tasks 1 to 3).

## Global Constraints

- Work in `.claude/worktrees/ui-release-1` on branch `feat/ui-release-3`, cut from `origin/main` (v1.2.1, `483b059`). Never edit the main checkout or `.claude/worktrees/nav-shell`.
- `backend/.env` is a symlink to a file with real secrets. Never print or modify it.
- No new dependency, no database migration. Do not hand-edit shadcn files in `client/src/components/ui/`.
- Commits are `feat:`, `fix:`, `test:` or `docs:`; the release is v1.3.0. They end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Nothing is pushed to `main` before Task 8 Step 5: a push deploys.
- No test may call real Gemini, push, Binance or exchange-rate services. Browser tests that open Assets use `mockPortfolio`.
- WCAG AA contrast, 44px touch targets and `prefers-reduced-motion` still apply. Layouts are checked at 390px and 320px, light and dark.
- Client types: `npx tsc -b` (`tsc --noEmit -p .` checks nothing).
- Browser tests on this Mac: `E2E_WEB_PORT=5181 E2E_CHANNEL=chrome npx playwright test --workers=2`, one run at a time. They need `make infra`. Port 5180 belongs to another project.
- Integration tests on this Mac: run with `NODE_OPTIONS="--require <scratch file>"`, where the file makes `net.Server.prototype.listen` use a counter from 30000 instead of port 0. Keep that file out of the repo. Requests sent in parallel go to a server that stays open, as in `transaction-id.int.ts`.
- Run the client unit suite on its own: `BottomSheet` and `DiscardChanges` use real timers.
- New browser scenarios are added to `client/e2e/SCENARIOS.md` in the same commit. A test that covers replaced behaviour is changed in the task that replaces it.

**Rulings made while planning**

- *Opening the app without a connection shows "Couldn't connect" with "Try again"*, not the login page. Opening it on saved data would need saved wallets too, which is a feature of its own. If wrong: a later addition.
- *A reminder tapped while a form is open does not open.* The form stays and a message says where the reminder is. Opening it later, once the form closes, would surprise someone who has just saved.
- *Amounts: a final separator followed by anything but exactly three digits is a decimal one*, and so is one that follows separators of the other kind. This covers the spec's examples and also `48,500.1234` and `48,500.000`.
- *A pasted amount replaces the selection.* Typing never drops digits: only a paste is read for decimals.
- *Add does not take focus when a bill or a photo has filled it*: the next step is Save, and the keyboard would hide it.
- *"Couldn't restore" stays until it is dismissed or works*, because the item would otherwise be lost. Signing out removes it.
- *Undo cannot be tapped while a sheet is open*, like every message today.
- *A restored transfer gets new row ids.* An old link to one of its two rows says "no longer exists".

**Found while planning, not in this release**

- Saving a *new transfer* again after a lost answer adds it twice. Release 2 fixed this for transactions only. Task 7 gives the server what is needed; the form would still have to send an id.
- The six small points from release 2's review stay open.

## Review Focus

1. **The answer to an Undo is lost** (tunnel) and the user taps "Try again": the item exists once and the balance moves once, also for a transfer. Pinned in Task 7.
2. **Correcting an amount in the middle or across a comma:** the cursor stays put, Backspace right after a comma removes a digit, and no other digit disappears. Pinned in Task 6.
3. **A reminder tapped while the Face ID lock is up:** nothing shows before unlocking, and the right page is there after it. Pinned in Task 2.
4. **The server restarts during a deploy (502)** while the app is open or opening: nobody is signed out and saved data stays. Pinned in Task 1.
5. **A month with more than 100 transactions:** a search that matches only rows not loaded yet must not end at "Nothing matches." without "Load more". Pinned in Task 5.

---

### Task 1: A weak connection never shows the login page

The interceptor treats every failed refresh as the end of the session, and `AuthProvider` treats every failed `/api/users/me` as signed out. Only a 401 or 403 means that.

**Files:** Modify `client/src/lib/axios.ts`, `client/src/contexts/auth.context.tsx`. Test: create `client/src/test/axios.test.ts` and `client/src/test/AuthStart.test.tsx`; `client/e2e/auth.e2e.ts`.

**Interfaces:** Produces `isSignedOut(error: unknown): boolean` in `lib/axios.ts`: an axios error whose response status is 401 or 403.

- [ ] **Step 1: Write the failing tests.** `axios.test.ts` replaces the instance's `defaults.adapter` and stubs `window.location`.

```ts
// a request answers 401, then the refresh fails:
it.each(['no answer', 502, 500, 429])('refresh fails with %s: the saved data stays, no redirect, the request rejects', ...)
it.each([401, 403])('refresh fails with %s: the saved data is removed and /login opens', ...)
// AuthStart: GET /api/users/me on start
it.each(['no answer', 502])('%s: "Couldn\'t connect" and "Try again", not the login page', ...)
it('Try again, and the browser\'s "online" event, open the app once the server answers', ...)
it('401: the login page', ...)
```

  Browser, `A11`: signed in on `/transactions`, `/api/users/me` answers 401 and `/api/auth/refresh` is aborted; after a reload "Couldn't connect" shows and the address is still `/transactions`; with both restored, "Try again" shows the list. `A12`: on an open list, the same two failures during a pull to refresh keep the rows and the page.
- [ ] **Step 2: Run them.** Expected: fail; the login page opens.
- [ ] **Step 3: Implement.**
  - Interceptor: remove `finance-app-offline-data` and redirect only when `isSignedOut(refreshError)`. It rejects with the refresh error either way.
  - `AuthProvider`: the session check becomes a function that also runs on "Try again" and on `online` while unreachable. `isSignedOut` gives `user = null`; any other failure gives a new `unreachable` state. It renders in place of the children, centred like the loading state: h1 "Couldn't connect", "Check your internet connection and try again.", and a `PillButton` "Try again", which is disabled while it runs.
  - Existing tests that stand for "signed out" with a bare rejection now reject with a 401.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test auth lock app`. Expected: pass.
- [ ] **Step 5: Commit** `fix(client): a weak connection no longer shows the login page`

---

### Task 2: A reminder opens inside the running app

`push-sw.js` calls `open.navigate(url)`, which reloads the page.

**Files:** Modify `client/public/push-sw.js`, `client/src/components/app-layout.tsx`. Test: create `client/src/test/pushWorker.test.ts`; `DeepLinks.test.tsx`; `client/e2e/navigation.e2e.ts`, `lock.e2e.ts`.

**Interfaces:** The worker sends the page `{ type: 'open-url', url: string }`, where `url` is path, query and hash of this origin.

- [ ] **Step 1: Write the failing tests.** `pushWorker.test.ts` runs the file's text with a fake `self`.

```ts
it('with the app open: sends it the link and focuses it, and never navigates or opens a window', ...)
expect(client.postMessage).toHaveBeenCalledWith({ type: 'open-url', url: '/?add=bill:b1' });
it('focus is refused: the link has still been sent', ...)
it('no window: opens one at the link', ...)
it('a link to another site becomes "/"', ...)
// DeepLinks: a MessageEvent on navigator.serviceWorker
it('open-url goes to the link without a reload', ...)
it('open-url with a sheet open: the address and the typed text stay, and a message says so', ...)
it('another message type, or a url that does not start with a single "/", is ignored', ...)
```

  Browser, dispatching the message on `navigator.serviceWorker`: `NV20` on a transaction's page, `/?add=new` opens the Add sheet over Home, and a mark set on `window` before is still there. `NV21` with "Coffee" typed in Add, the message leaves the sheet and the text. `L7` while locked, `/?month=<last month>`: only the lock is visible; after unlocking, Home shows last month.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** Worker: `postMessage` first, then `focus()` with its rejection caught. `AppLayout`: one listener for its lifetime that calls the current `go` (kept in a ref). With `isSheetOpen()` it calls `toast.info('Finish or close this form first. The reminder is in Notifications.')` instead.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test navigation lock notifications`. Expected: pass.
- [ ] **Step 5: Commit** `fix(client): tapping a reminder no longer reloads the app or loses an open form`

---

### Task 3: Wallet cards say when their numbers are not known

A failed request counts as zero, so the card says "No activity". It says the same before the first answer, and shows last month's numbers under the new month until the answer comes.

**Files:** Create `client/src/hooks/use-wallet-month.ts`. Modify `client/src/components/finance/wallet-cards.tsx`. Test: `WalletCards.test.tsx`, `client/e2e/home.e2e.ts`.

**Interfaces:** Produces

```ts
export type MonthStats = { income: number; expense: number };
// undefined: not loaded yet. 'failed': could not be loaded, and nothing older for this month is known.
export function useWalletMonth(wallets: { id: string }[], period: Date): Record<string, MonthStats | 'failed' | undefined>;
```

- [ ] **Step 1: Write the failing tests.**

```ts
it('before the answer: no caption and no amounts, never "No activity"', ...)
it('a failed request: "Couldn\'t load this month", no amounts, an empty bar; the other wallet shows its own numbers', ...)
it('a failed refresh of the same month keeps the numbers', ...)
it('another month does not show the previous month\'s numbers while it loads', ...)
it('a slow answer for a month that was left does not replace the shown one', ...)
it('loaded and empty: "No activity this month"', ...)
```

  Browser, `H18`: with the card's request answering 500, Home says "Couldn't load this month"; once it works again, a pull to refresh shows the amounts.
- [ ] **Step 2: Run them.** Expected: fail with "No activity this month".
- [ ] **Step 3: Implement.** Move the request out of `wallet-cards.tsx` unchanged (same parameters, transfers skipped) and store the results with their month. The caption's line keeps its height while empty, so nothing jumps. For another month the failure reads "Couldn't load October". The progress bar has no `aria-valuenow` while the numbers are not known.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test home dashboard wallets`. Expected: pass.
- [ ] **Step 5: Commit** `fix(client): wallet cards no longer say "No activity" when their numbers are missing`

---

### Task 4: Home: currency switch in the Total card, no small labels (spec section 4)

**Files:** Modify `client/src/pages/Dashboard.tsx`, `Transactions.tsx`, `Assets.tsx`, `Bills.tsx`, `Profile.tsx`, `Wallets.tsx`, `client/src/components/page-header.tsx`, `finance/currency-toggle.tsx`, `skeletons.tsx`. Test: `HomePage.test.tsx`, `HomeParts.test.tsx`, `AssetsPage.test.tsx`, `client/e2e/home.e2e.ts`.

**Interfaces:** `CurrencyToggle` gains `onCard?: boolean` (passed to `FilterChips`; without the `-mx-6 px-6` that lets chips scroll to the screen's edge). `TotalSkeleton` gains `chips?: boolean`: a 44px first row. `PageTitle` loses `eyebrow`.

- [ ] **Step 1: Write the failing tests.** In `HomePage`: the "Currency" radiogroup is inside the region "Total"; with only KRW wallets there is none; none of "Overview", "Monthly ledger", "Portfolio", "Money", "Account", "Accounts" is a label above a title. Browser, `H19`: at 320px with a balance of Rp 999,999,999,999, the total is complete and the card's chips are inside it; choosing IDR changes the total and the choice survives a reload.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** First row of the card: "Total" left, chips right, vertically centred. Then the amount and "2 wallets" as today. Assets keeps its switch above its card. Remove `eyebrow` from `PageTitle` and its six callers.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test home assets`. Look at every page title, light and dark. Expected: pass.
- [ ] **Step 5: Commit** `feat(client): currency switch inside Home's Total card, plain page titles`

---

### Task 5: Transactions: compact wallet card, search behind an icon, day totals (spec section 5)

**Files:** Modify `client/src/components/finance/wallet-cards.tsx`, `transactions-list.tsx`, `skeletons.tsx`, `client/src/pages/Transactions.tsx`. Test: `WalletCards.test.tsx`, `TransactionsList.test.tsx`, `client/e2e/transactions.e2e.ts`, `helpers.ts`.

**Interfaces:**
- Consumes `useWalletMonth` (Task 3).
- Produces `compact?: boolean` on `WalletCards` and `WalletCardSkeleton`; `dayTotal(rows: Transaction[]): number | null` exported from `transactions-list.tsx`: income minus expense without transfers, `null` when there is nothing else; `openSearch(page: Page)` in `e2e/helpers.ts`, which taps the icon and returns the searchbox.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(dayTotal([expense(20000), income(5000)])).toBe(-15000);
expect(dayTotal([expense(20000), transferOut(90000)])).toBe(-20000);
expect(dayTotal([transferOut(90000)])).toBeNull();
// list
it('a day header shows its total: "-₩15,000", "+₩5,000", and "₩0" without a sign', ...)
it('the total follows the search and the type filter', ...)
it('the last loaded day has no total while more rows can be loaded, also when a filter hides that day', ...)
it('"Search this month" is a button; it opens a focused field; Close and Escape clear it, bring the month back and focus the button', ...)
it('"Nothing matches." still offers Load more while there is more', ...)
// compact card
it('compact: name, Main, balance, bar, caption and both amounts; no Manage link', ...)
```

  Browser: `T24` swiping the compact cards picks the wallet, and a long press still makes it the main one. `T25` at 320px, a long name shortens and a balance of ₩999,999,999,999 is complete. `T26` while a day scrolls, its header stays at the top edge and no row shows through it; the next day's header replaces it. `T27` search, open a result, Back: the field, its text and the results are still there. `T28` 101 transactions, a search for the oldest: "Nothing matches.", "Load more", then the row.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.**
  - Compact card, 16px padding: one line with a 40px tile, the name (17px bold, truncates), "Main", and the balance (17px bold, never shortened); then the bar; then caption and amounts as on Home. Name and tag share a shrinking box that clips. The page passes `compact`; Home does not. A matching skeleton.
  - Search: one row, 12px gap: the month switcher filling it, and a 52px round button with the icon. Open, the row is the existing field with a 44px "Close search" button in place of the browser's own clear button. Focus it inside the tap with `flushSync`, as `openNote` does in `transaction-form.tsx`, or iOS opens no keyboard.
  - Day header: `sticky top-0 z-10` with the page's background across the full width (`-mx-6 px-7`), its gap below as padding. The total is muted, in the wallet's currency.
  - The last loaded day comes from all loaded rows, not from the visible ones. "Load more" moves out of the branch that has rows.
  - Existing scenarios that type into the search field call `openSearch` first; those that use the arrow on this page start from Home.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test transactions transfers wallets navigation app dashboard`. Look at the page at 390px and 320px, light and dark. Expected: pass.
- [ ] **Step 5: Commit** `feat(client): compact wallet card, search behind an icon and day totals on Transactions`

---

### Task 6: Amounts with separators, cursor in the amount (spec section 6)

**Files:** Create `client/src/lib/amount.ts`, `client/src/components/finance/amount-field.tsx`. Modify `transaction-form.tsx`, `transfer-form.tsx`. Test: create `client/src/test/amount.test.ts` and `AmountField.test.tsx`; `TransactionForm.test.tsx`, `TransferForm.test.tsx`; `client/e2e/dashboard.e2e.ts`, `transfers.e2e.ts`, `capture.e2e.ts`, `sheets.e2e.ts`.

**Interfaces:** An amount in form state stays a plain string such as `48500` or `48500.5`, so validation and saving do not change. Produces

```ts
export function groupDigits(amount: string): string;               // for display
export function parsePasted(text: string): string;                 // '' when it holds no digit
export function typedAmount(text: string, previous: string): string; // the field's new text -> amount

export function AmountField(props: {
  id: string; label: string; currency?: string; value: string;
  onChange: (amount: string) => void; ref?: React.Ref<HTMLInputElement>;
}); // label, currency symbol, input; also the only place left with CURRENCY_SYMBOL
```

- [ ] **Step 1: Write the failing tests.**

```ts
expect(['', '500', '48500', '48500.5', '999999999999'].map(groupDigits)).toEqual(['', '500', '48,500', '48,500.5', '999,999,999,999']);
it.each([
  ['48,500', '48500'], ['Rp 48.500', '48500'], ['48,500.00', '48500'], ['₩48,500', '48500'], ['1.000.000,00', '1000000'],
  ['1,234.5', '1234'], ['48,500.1234', '48500'], ['48,500.000', '48500'], [' 48 500원 ', '48500'], ['48500.', '48500'], ['abc', ''],
])('pasting %s gives %s', ...)
expect(typedAmount('48,50', '48500')).toBe('4850');      // a deleted digit, not decimals
expect(typedAmount('48.,500', '48500')).toBe('48500');   // a stray period
expect(typedAmount('0500', '500')).toBe('500');
expect(typedAmount('148,500.5', '48500.5')).toBe('148500'); // decimals go once the amount is edited
// AmountField
it('typing 9 after 48 in 48,500 gives 489,500 with the cursor after the 9', ...)
it('Backspace right after the comma of 48,500 gives 4,500; Delete right before it gives 4,800', ...)
it('a paste replaces the selection; a paste without digits changes nothing', ...)
// forms
it('an amount of 48500.5 is sent unchanged when only the title is edited', ...) // and both amounts of a transfer
it('Add puts the cursor in Amount once the form is there; not on Edit, not with a draft, not again after Transfer and back', ...)
```

  Browser: `D12` typing `48500` shows `48,500` and saves 48500. `D13` opening Add has the cursor in Amount. `TR7` both amounts of a cross-currency transfer show separators, and the rate line is right.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.**
  - `typedAmount`: if `previous` has a period, cut `text` at its first period. Then drop everything but digits, and leading zeros. `groupDigits` works on the string, not through `Number`, which would change very long amounts.
  - The input is `type="text" inputMode="numeric" autoComplete="off" required`, with today's look. After a change the cursor keeps the same number of digits to its right (layout effect). For Backspace after a comma and Delete before one, move the cursor across it in `keydown` and let the browser delete. `onPaste` prevents the default and uses `parsePasted`.
  - The first time the loaded form is there, without `transaction` or `initialDraft`: `focus({ preventScroll: true })`, so that the opening sheet does not jump.
  - Existing expectations of `48500` or `1000` in the field get separators. In `D3`, `-5` becomes 5, so the invalid amount there is `0`, with "Valid amount is required".
- [ ] **Step 4: Run** the unit suite, then `npx playwright test dashboard transfers capture sheets notifications lock`. Expected: pass.
- [ ] **Step 5: Commit** `feat(client): amounts show separators while typing, and Add starts in the amount`

---

### Task 7: Delete with Undo (spec section 7)

**Files:** Modify `backend/src/schemas/transfer.schema.ts`, `controllers/transfer.controller.ts`, `services/transfer.service.ts`. Create `client/src/lib/undo-delete.ts`. Modify `client/src/pages/TransactionDetail.tsx`, `client/src/components/finance/transfer-form.tsx`, `client/src/contexts/auth.context.tsx`, `client/src/index.css`. Test: `backend/tests/transfer.int.ts`; create `client/src/test/undoDelete.test.ts`; `TransactionDetail.test.tsx`, `AuthLogout.test.tsx`; `client/e2e/transactions.e2e.ts`, `transfers.e2e.ts`.

**Interfaces:**
- `POST /api/transfers` accepts an optional `id` (UUID), used for the transfer itself. A repeat answers 201 with the user's saved transfer; an id of somebody else's transfer answers 409 "This id is already in use". `PATCH` ignores it. This mirrors `POST /api/transactions`.
- `transferFields(transaction?: Transaction)` is `initial` of `transfer-form.tsx`, renamed and exported.
- Produces in `undo-delete.ts`:

```ts
export function restoreRequest(t: Transaction): [url: string, body: object];
export function offerUndo(t: Transaction, onRestored: () => void): void; // "Deleted" with "Undo", 6 seconds
```

- [ ] **Step 1: Write the failing server tests** in `transfer.int.ts`: uses the id it is given; a repeat returns the saved transfer and moves both balances once; five at the same time save one (on a server that stays open); another user's id gives 409 without `data`; an id that is not a UUID gives 400; without an id it works as before.
- [ ] **Step 2: Run them.** Expected: fail; a repeat creates a second transfer.
- [ ] **Step 3: Implement on the server.** Only the create schema gets the `id`. On `P2002`, look the transfer up by id and user, as `createTransactionHandler` does. Run the integration suite. Expected: pass.
- [ ] **Step 4: Commit** `feat(api): creating the same transfer twice saves it once`
- [ ] **Step 5: Write the failing client tests.**

```ts
expect(restoreRequest(lunch)).toEqual(['/api/transactions', { id: 't1', walletId, categoryId, amount: 18500, description: 'Lunch', note: 'Gukbap', date }]);
// without a title there is no `description` (the server refuses null)
expect(restoreRequest(krwToIdr)).toEqual(['/api/transfers', { id: 'x1', fromWalletId, toWalletId, amountSent: 100000, amountReceived: 1150000, date, note: 'Rent' }]);
// the same from either side of the transfer; no `amountReceived` when both wallets have one currency; no `note` when it has none
it('Undo sends it, takes the id off deletedIds and refreshes the lists', ...)
it('a failed Undo says "Couldn\'t restore" with the server\'s reason and "Try again", which sends the same id and stays until it works', ...)
// TransactionDetail
it('Delete asks nothing: it deletes, goes back and offers Undo', ...)
it('a double tap on Delete sends one request', ...)
it('a delete answered with 404 counts as deleted', ...)
it('a delete that completes after the user went back still offers Undo, and does not go back again', ...)
// AuthLogout
it('signing out removes the messages', ...)
```

  The existing tests lose their confirmation step; `T6` (cancelling) is replaced. Browser: `T5` and `TR4` delete with one tap. `T6` Undo brings the row back with title, note, category and time, and the balance is right on the page and on the server. `T29` the Undo request reaches the server but its answer is lost: "Try again" leaves one row and one balance change. `T30` Undo without a connection says so, and "Try again" works once connected. `TR8` Undo of a KRW to IDR transfer restores both balances and both rows.
- [ ] **Step 6: Run them.** Expected: fail.
- [ ] **Step 7: Implement.**
  - The page: "Delete transaction" sends the request at once and is disabled meanwhile. On success, or on a 404, it adds the ids to `deletedIds`, calls `notifyDataChanged` and `offerUndo`, and goes back through the existing `deleted` effect, which does nothing once the user has left. Any other failure keeps the page and the message, as now. `ConfirmationModal` goes from this page; wallets, categories, bills and "Discard changes?" keep it.
  - The message: text "Deleted", action "Undo", `duration: 6000`. After a successful Undo: "Restored". The failure message has `duration: Infinity` and a close button. sonner's button is 24px high: in `index.css` give `[data-sonner-toast] [data-button]` at least 44px in height and width, with `!important` over sonner's own rule.
  - `forgetChanges` in `auth.context.tsx` also calls `toast.dismiss()`.
- [ ] **Step 8: Run** the unit suite, then `npx playwright test transactions transfers navigation auth`. Look at both messages, light and dark, also while the page slides away: they must not slide with it or flicker. If they do, give the toaster its own `view-transition-name` during `pop`. Expected: pass.
- [ ] **Step 9: Commit** `feat(client): deleting a transaction or transfer is immediate and can be undone`

---

### Task 8: Documents, full check, release

**Files:** Modify `CLAUDE.md`, `DESIGN.md`, `client/e2e/SCENARIOS.md`.

- [ ] **Step 1: Update the documents.** `CLAUDE.md`: only a 401 or 403 ends the session; `open-url` from the worker; `AmountField` for whole amounts; `POST /api/transfers` accepts an `id`; delete with Undo. `DESIGN.md`: the compact wallet card; page titles without a small label; Home's Total card; the Transactions entry (search icon, sticky day headers with totals); the amount input; dialogs no longer cover deleting a transaction; the "Deleted" message; "Couldn't connect". Commit `docs: release 3 screens, amounts, undo`.
- [ ] **Step 2: Run everything on the final commit.** Together: backend `npx tsc --noEmit` and `npm test`, client `npx tsc -b` and `npm run build`. Then the client unit suite alone, the integration suite, and the browser suite. Expected: all pass.
- [ ] **Step 3: Whole-branch review** by a fresh reviewer on the most capable model, with Review Focus as its starting points.
- [ ] **Step 4: The owner checks on the iPhone**, with demo data over the home Wi-Fi: tap +, the cursor is in Amount and the keyboard opens at once or after one tap; type and correct an amount, and paste one; the search icon opens the keyboard; day headers stick while scrolling; swipe the compact cards; delete and Undo, for a transaction and a transfer; Home's currency switch; light and dark. That test has no https, so two things are checked in the live app after the release: tapping a real reminder with the app open, and opening the app in Airplane Mode.
- [ ] **Step 5: Ask the owner before merging.** Pushing to `main` releases v1.3.0. There is no migration, and v1.2.1 ignores a transfer's `id`, so a rollback is safe. Use superpowers:finishing-a-development-branch.
