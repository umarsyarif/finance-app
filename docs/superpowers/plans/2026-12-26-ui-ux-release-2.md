# UI/UX Release 2 (Fixes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nothing the user typed is lost offline or behind the Face ID lock, and Home, Profile and the update card stop showing wrong, cut-off or misplaced things.

**Architecture:** An offline change stays in the queue until the server has confirmed it, carries its own id so that sending it twice saves it once, and belongs to one user. The Face ID lock becomes a native modal `<dialog>` over an app that stays mounted. The rest are local fixes in existing components.

**Tech Stack:** React 19, Tailwind 4, Radix Dialog, Vitest, Playwright; Express, Prisma, Zod, Jest/Supertest.

**Spec:** `docs/superpowers/specs/2026-12-26-ui-ux-upgrade-design.md`, section 8, plus the bugs found while building release 1 (listed under each task).

## Global Constraints

- Work in `.claude/worktrees/ui-release-1` on a new branch `fix/ui-release-2` cut from `origin/main` (v1.2.0). Never edit the main checkout or `.claude/worktrees/nav-shell`.
- `backend/.env` is a symlink to a file with real secrets. Never print or modify it.
- No new dependency, no database migration. Do not hand-edit shadcn files in `client/src/components/ui/`.
- Commits are `fix:`, `test:` or `docs:` only, so the release is v1.2.1. They end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Nothing is pushed to `main` before Task 7 Step 5: a push deploys.
- No test may call real Gemini, push, Binance or exchange-rate services.
- WCAG AA contrast, 44px touch targets and `prefers-reduced-motion` still apply.
- Client types: `npx tsc -b` (`tsc --noEmit -p .` checks nothing).
- Browser tests on this Mac: `E2E_WEB_PORT=5181 E2E_CHANNEL=chrome npx playwright test`. They need `make infra`. Port 5180 belongs to another project.
- Integration tests on this Mac: other programs answer on random local ports, so run them with `NODE_OPTIONS="--require <scratch file>"`, where the file makes `net.Server.prototype.listen` use a counter from 30000 instead of port 0. Keep that file out of the repo. Run the client unit suite on its own: `BottomSheet` and `DiscardChanges` use real timers.
- New browser scenarios are added to `client/e2e/SCENARIOS.md` in the same commit.

**Rulings made while planning**

- *Signing out still deletes changes that were not sent*, as today: they are private data on a device its owner is leaving. If wrong: add a question before signing out.
- *When a session ends without a sign-out* (expired, or the password changed elsewhere), unsent changes stay on the device and are sent only when the same user signs in again. Today they would be sent as whoever signs in next.
- *The lock keeps the app in the page*, behind an opaque layer that nothing can be tapped or read through. It has always been a local screen, not a security boundary against someone who can inspect the page. A cold start still renders nothing behind it.
- *The update card is not shown on signed-out pages.* It appears once the user is signed in. If wrong: one condition.
- *Dropped: a tap within 60ms after choosing from a list is ignored.* The list is still fading out and nobody taps two places that fast; the iPhone check passed. The fix would be a change to shadcn's `select.tsx`.

**Found while planning, not in this release**

- Tapping a reminder while the app is open reloads it (`client/public/push-sw.js`, `open.navigate`), which loses an open form without asking.
- With a weak connection, a failed session refresh shows the login page although the session is fine (`client/src/lib/axios.ts`).
- Wallet cards say "No activity" when their numbers failed to load (`wallet-cards.tsx`).

## Review Focus

1. **The answer to a sent change is lost** (app closed, tunnel): it is sent again and saved once, and the balance moves once. Pinned in Tasks 1 and 2.
2. **Changes queued by v1.2.0** have no id and no user: they are still sent after the update. Pinned in Task 2.
3. **The lock appears while a list is open in a form:** "Try again" and "Use password instead" still work. The sheet's own tap filter would swallow them. Pinned in Task 3.
4. **"Try again" on Latest** shows a placeholder, never "No transactions yet" while it loads. Pinned in Task 4.
5. **Twelve-digit amounts on a 320px screen** are complete in the Summary. Pinned in Task 6.

## File Map

| File | Change |
|---|---|
| `backend/src/schemas/transaction.schema.ts`, `controllers/transaction.controller.ts` | Optional client-made `id` on create |
| `client/src/hooks/use-offline.ts` | The queue |
| `client/src/contexts/auth.context.tsx` | Tells the queue who is signed in |
| `client/src/contexts/app-lock.tsx`, `components/lock-screen.tsx` | Lock over a mounted app |
| `client/src/components/bottom-sheet.tsx` | Its tap filter leaves the lock alone |
| `client/src/hooks/use-stats.ts`, `hooks/use-wallets.ts`, `pages/Dashboard.tsx`, `components/finance/wallet-cards.tsx` | Home |
| `client/src/components/pwa-prompt.tsx` | Update card |
| `client/src/components/finance/currency-summary.tsx`, `skeletons.tsx`, `page-header.tsx`, `finance/filter-chips.tsx`, `lib/format-utils.ts`, `api-token-settings.tsx` | Looks |

---

### Task 1: Saving the same transaction twice saves it once

**Files:** Modify `backend/src/schemas/transaction.schema.ts`, `backend/src/controllers/transaction.controller.ts`. Test: create `backend/tests/transaction-id.int.ts` (setup and cleanup as in `tests/note.int.ts`).

**Interfaces:** Produces `POST /api/transactions` with an optional `id` (UUID). Repeating a request with the same `id` answers 201 with the transaction already saved and changes nothing.

- [ ] **Step 1: Branch and commit this plan.** `git fetch origin && git switch -c fix/ui-release-2 origin/main`; commit `docs: plan for UI release 2`.
- [ ] **Step 2: Write the failing tests** (`post(body)` sends to a wallet with balance 0, expense category, amount 100):

```ts
it('uses the id it is given', async () => {
  expect((await post({ id })).body.data.transaction.id).toBe(id);
});
it('a repeat returns the saved transaction and moves the balance once', async () => {
  await post({ id, description: 'Coffee' });
  await patch(id, { description: 'Coffee with Rina' });
  const again = await post({ id, description: 'Coffee' });
  expect(again.status).toBe(201);
  expect(again.body.data.transaction).toMatchObject({ id, description: 'Coffee with Rina' });
  expect(await count()).toBe(1);
  expect(await balance()).toBe(-100);
});
it('five at the same time save one', async () => {
  const all = await Promise.all(Array.from({ length: 5 }, () => post({ id })));
  expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
  expect(await count()).toBe(1);
  expect(await balance()).toBe(-100);
});
it("another user's id is refused and reveals nothing", async () => {
  await post({ id });
  const res = await postAsOther({ id });
  expect(res.status).toBe(409);
  expect(res.body).not.toHaveProperty('data');
});
it('rejects an id that is not a UUID', async () => { expect((await post({ id: 'x' })).status).toBe(400); });
it('works without an id', async () => { expect((await post({})).status).toBe(201); });
```

- [ ] **Step 3: Run them.** `npx jest --testMatch '**/transaction-id.int.ts' --runInBand --forceExit`. Expected: the first five fail, the last passes.
- [ ] **Step 4: Implement.** Schema: `id: string().uuid('Invalid id').optional()` in the create body. Controller: pass `id` to `createTransaction`. In its `catch`, on Prisma's `P2002` (only the primary key is unique, and the failed insert has rolled back the balance too) look the row up with `findUniqueTransaction({ id, wallet: { userId } })`: found → 201 with it, not found → `AppError(409, 'This id is already in use')`.
- [ ] **Step 5: Run the file, then the whole integration suite.** Expected: all pass.
- [ ] **Step 6: Commit** `fix(api): a transaction sent twice with the same id is saved once`

---

### Task 2: Offline changes survive closing the app and never change owner

Today the queue is emptied before sending (`use-offline.ts:60-88`). Closing the app during that loses the rest. Signing out during it writes failed changes back, for the next user to inherit.

**Files:** Modify `client/src/hooks/use-offline.ts`, `client/src/contexts/auth.context.tsx`, a comment in `client/src/lib/axios.ts`. Test: create `client/src/test/PendingChanges.test.ts`; modify `Reconnect.test.tsx`, `AuthLogout.test.tsx` (its mock of `use-offline` needs `setQueueOwner`); `client/e2e/transactions.e2e.ts`.

**Interfaces:**
- Consumes: Task 1's `id`.
- Produces, in `use-offline.ts`:

```ts
export interface PendingChange { id: string; userId: string; type: 'CREATE_TRANSACTION'; payload: Record<string, unknown> }
export function setQueueOwner(userId: string | null): void;
export function queuePendingChange(change: Pick<PendingChange, 'type' | 'payload'>): void; // adds id and userId
export function syncPendingChanges(): Promise<boolean>; // unchanged: true if anything reached the server
```

- [ ] **Step 1: Write the failing unit tests** (mock `@/lib/axios` and `sonner`; `post` answers when the test says so; `queue()` parses `finance-app-pending-changes`, `[]` when absent):

```ts
it('a change stays in the queue until the server has it', async () => {
  add('Coffee'); add('Bus');
  const run = syncPendingChanges();
  expect(titles(queue())).toEqual(['Coffee', 'Bus']); // the app may be closed now
  await answer(true);
  expect(titles(queue())).toEqual(['Bus']);
  await answer(true);
  expect(await run).toBe(true);
  expect(queue()).toEqual([]);
});
it('a change that failed is sent again with the same id', async () => {
  add('Coffee');
  await sync(false); await sync(true);
  const ids = vi.mocked(axios.post).mock.calls.map(([, body]) => (body as { id: string }).id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(ids).toEqual([ids[0], ids[0]]);
});
it('a failed change is tried once per run and does not hold up the next', /* Coffee fails, Bus succeeds → queue is [Coffee], 2 posts, resolves true */);
it('signing out while sending: nothing comes back, nothing more is sent, no message', async () => {
  add('Coffee'); add('Bus');
  const run = syncPendingChanges();
  setQueueOwner(null); clearOfflineStorage();
  await answer(false); await run;
  expect(queue()).toEqual([]);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(toast.error).not.toHaveBeenCalled();
});
it("another user's changes are neither sent nor removed", /* queued as u1, setQueueOwner('u2'), sync → no post, still queued; back to u1 → sent */);
it('a change queued by v1.2.0 goes to the user who is signed in', /* storage holds [{ type, payload }]; setQueueOwner('u1') → sync posts it with an id; a retry has the same id */);
it('a change added while sending is sent in the same run', /* add during the first post → 2 posts, empty queue */);
it('an unreadable queue does not break the app', /* storage holds '{' → sync resolves false, add() works */);
```

- [ ] **Step 2: Run.** `npx vitest run src/test/PendingChanges.test.ts`. Expected: fail (no `setQueueOwner`).
- [ ] **Step 3: Implement the queue.** One `readQueue()` with a `try` (unreadable → `[]`) and one `writeQueue()` that removes the key when empty, because existing tests expect `null`. The owner is a module variable. `setQueueOwner(id)` also gives entries without `id` or `userId` a `crypto.randomUUID()` and this user, and stores them. The run never holds a copy of the queue:

```ts
const tried = new Set<string>();
let sent = false;
for (;;) {
  const change = readQueue().find((c) => c.userId === owner && !tried.has(c.id));
  if (!change) break;
  tried.add(change.id);
  try {
    await axios.post('/api/transactions', { ...change.payload, id: change.id });
    sent = true;
    writeQueue(readQueue().filter((c) => c.id !== change.id));
  } catch { /* stays in the queue */ }
}
```

  Messages keep their text. The failure count is what is still queued for this owner and was tried. No message without an owner. `CHANGES_SYNCED` fires as today, when something was sent.
- [ ] **Step 4: Tell it who is signed in.** In `auth.context.tsx` call `setQueueOwner(user.id)` before each `setUser(user)` in the first load, `login` and `register` (children start sending as soon as they mount). In `logout`, call `setQueueOwner(null)` right before `clearOfflineStorage()`. In `axios.ts`, say in the existing comment that the queue is kept on purpose: it belongs to its user.
- [ ] **Step 5: Run the unit suite.** Expected: all pass, `Reconnect.test.tsx` with only `setQueueOwner('u1')` added to its `beforeEach`.
- [ ] **Step 6: Write the browser scenarios** beside T19:
  - `T20 closing the app while an offline transaction is being sent`: add Coffee offline; route the POST so that the server gets it (`route.fetch()`) but the page gets no answer; go online; reload while it hangs; remove the route. Expected: one Coffee row, balance moved once, two POSTs with the same `id`, empty queue.
  - `T21 signing out while an offline transaction is being sent`: hold the POST, sign out from Profile, let the POST fail. Expected: login page, no error message, `finance-app-pending-changes` is `null`; a second user who signs in sends no POST.
- [ ] **Step 7: Run** `npx playwright test transactions auth`. Expected: pass.
- [ ] **Step 8: Commit** `fix(client): offline changes survive closing the app and stay with their user`

---

### Task 3: The Face ID lock keeps an open form

Today locking unmounts the app, so after 60 seconds away a half-filled form is gone.

**Files:** Modify `client/src/contexts/app-lock.tsx`, `client/src/components/lock-screen.tsx`, `client/src/components/bottom-sheet.tsx` (one selector), `client/src/test/setup.ts`. Test: `AppLock.test.tsx`; create `client/e2e/lock.e2e.ts`.

**Interfaces:** `useAppLock()` is unchanged. `LockScreen` keeps its props and renders itself into `document.body`.

A throwaway probe of the release 1 build (Chrome, sheet open, with and without its Wallet list) showed: a modal `<dialog>` keeps the text, returns focus on close, and Back still asks "Discard changes?" afterwards. It also showed what must be handled:

| Problem | Answer |
|---|---|
| A sheet sets `pointer-events: none` on `body` | `pointer-events-auto` on the dialog |
| A tap on the lock counts as a tap outside the sheet and closes it or asks | `onPointerDown` stops propagation |
| Escape reaches the sheet, which listens on `document` in the capture phase | A capture listener on `window` stops it while locked |
| Escape or Android's Back may close the dialog itself | Prevent `cancel`; on `close`, call `showModal()` again if the element `isConnected` |
| The sheet's tap filter drops taps outside an open list | Add `dialog` to the exceptions in `bottom-sheet.tsx`: `closest('[role="listbox"], [role="alertdialog"], dialog')` |

- [ ] **Step 1: Unit tests.** `setup.ts`: give `HTMLDialogElement.prototype` a `showModal` and `close` that set `open`, since jsdom has neither. In `AppLock.test.tsx`:

```ts
it('coming back after a minute locks, and what was typed is still there', async () => {
  // child: <input aria-label="Title" />; unlock, type 'Lunch', go away for AWAY_LOCK_MS + 1
  expect(screen.getByRole('dialog', { name: 'Unlock with Face ID' })).toHaveAttribute('open');
  // unlock again
  expect(screen.getByLabelText('Title')).toHaveValue('Lunch');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('a cold start renders nothing behind the lock', /* locked from the start: 'secret' is not in the document */);
```

  In "re-locks after more than a minute away", expect the open dialog instead of `secret` being gone. The other existing tests stay as they are.
- [ ] **Step 2: Run.** `npx vitest run src/test/AppLock.test.tsx`. Expected: the new behaviour fails.
- [ ] **Step 3: Implement.** Provider: a ref that turns true the first time the app is not locked; render `<>{opened.current && children}{value.locked && <LockScreen … />}</>` with children always in the same place, or they would remount. `LockScreen`: `createPortal` of `<dialog aria-labelledby>` holding today's content, full screen (`h-dvh w-dvw max-h-none max-w-none`), opaque `bg-background`. A layout effect calls `showModal()`; its cleanup calls `close()`, which gives focus back. Handle the table above. Update the comment that says the app is not rendered behind it.
- [ ] **Step 4: Browser scenarios** in `lock.e2e.ts`. Setup in an init script: `app_lock_credential` and `app_lock_user_id` in `localStorage`, `isUserVerifyingPlatformAuthenticatorAvailable` true, and a `navigator.credentials.get` the test can answer. Going away: `page.clock`, `document.visibilityState` overridden, `visibilitychange` dispatched.
  - `L1` Type a title in Add, go away 61s. The lock covers the screen; three Escapes, a tap on the lock and a tap on empty space change nothing. Unlock: the title is there, Back asks "Discard changes?".
  - `L2` The same with the Wallet list open, then with the calendar open: a refused Face ID, then "Try again" unlocks at the first tap.
  - `L3` Scrolled Transactions with a transaction open: after unlocking, the same page; Back shows the list at the same position.
  - `L4` Locked with a changed form, "Use password instead": login page, no question, no sheet, no dead Back.
  - `L5` Cold start: nothing of the app is in the page until Face ID succeeds.
- [ ] **Step 5: Run** `npx playwright test lock sheets navigation` and the unit suite. Expected: pass.
- [ ] **Step 6: Commit** `fix(client): the Face ID lock keeps an open form`

---

### Task 4: Home shows the right thing

Three bugs. After a month change the old month's numbers stay until the new ones arrive, because `useStats` still says `loading: false` in the first render of the new month. After a failed first load, Latest says "No transactions yet". A long press on a wallet card changes the main wallet only on the cards, and its failure is silent.

**Files:** Modify `client/src/hooks/use-stats.ts`, `client/src/hooks/use-wallets.ts`, `client/src/pages/Dashboard.tsx`, `client/src/components/finance/wallet-cards.tsx`. Test: `useStats.test.tsx`, `HomePage.test.tsx`, `WalletCards.test.tsx`, `client/e2e/home.e2e.ts`.

**Interfaces:** `useStats().loading` is true from the first render of a new query, as `useTransactions` already does. `setMainWallet(id)` only sends the change and throws on failure; it no longer refetches (`WalletCards` is its only caller).

- [ ] **Step 1: Write the failing tests.**

```ts
// useStats: collect every render
it('is loading from the first render of another month', async () => {
  // load October, clear the list of renders, rerender with November
  expect(renders[0]).toMatchObject({ loading: true });
});
it('a refresh of the same month keeps its numbers', /* refreshKey + 1 while the request hangs → monthlySummary unchanged */);

// HomePage (add error and refetch to the useTransactions mock)
it('says that Latest could not load and offers another try', () => {
  // { transactions: [], loading: false, error: 'Failed to fetch transactions' }
  expect(screen.queryByText(/No transactions yet/)).not.toBeInTheDocument();
  // the message, and "Try again" calls refetch
});
it('shows a placeholder during that other try', /* then { loading: true, error: null } → role status "Loading", no "No transactions yet" */);

// WalletCards
it('a long press updates every page', /* PUT …/main, then notifyDataChanged called once */);
it('says so when the main wallet could not be changed', /* PUT rejects → toast.error('Failed to set main wallet'), notifyDataChanged not called */);
```

- [ ] **Step 2: Run them.** Expected: fail, except the refresh one.
- [ ] **Step 3: Implement.**
  - `useStats`: a ref with the filters (JSON of `startDate`, `endDate`, `walletIds`, `categoryId`, `year`, `month`) whose result is shown, set where `loading` becomes false; return `loading: loading || shown.current !== key`.
  - `Dashboard`: take `error` and `refetch` of Latest. Empty with an error → the message and "Try again", styled as for wallets. Set `shownLatest` only when loaded without an error, or the retry would show "No transactions yet".
  - `WalletCards`: after `setMainWallet`, `notifyDataChanged()`; on failure, `toast.error` with its message.
- [ ] **Step 4: Browser scenarios.** `H15` with the stats of the previous month held back, tap "Previous month": this month's numbers are gone at once and a placeholder shows; release → the other month's. `H16` the first Latest request fails: message and "Try again"; tapping it shows the rows.
- [ ] **Step 5: Run** the unit suite, then `npx playwright test home`. Expected: pass.
- [ ] **Step 6: Commit** `fix(client): Home never shows another month's numbers or a false "No transactions yet"`

---

### Task 5: The update card appears only for an update

On a first visit the service worker takes over the page for the first time, and the app calls that an update. On small phones the card then covers the login form.

**Files:** Modify `client/src/components/pwa-prompt.tsx`. Test: create `client/src/test/PwaPrompt.test.tsx`; `client/e2e/navigation.e2e.ts` (NV18).

- [ ] **Step 1: Write the failing tests** (`navigator.serviceWorker` is an `EventTarget` with a `controller`; `useAuth` mocked):

```ts
it('the first service worker is not an update', /* controller null, one controllerchange → no "Update Available" */);
it('the next one is', /* a second controllerchange → the card */);
it('with a controller from the start, the first change is an update', /* → the card */);
it('waits until the user is signed in', /* user null → no card; rerender with a user → the card */);
```

- [ ] **Step 2: Run.** Expected: the first and the last fail.
- [ ] **Step 3: Implement.** In the effect, remember whether `navigator.serviceWorker.controller` exists; the first `controllerchange` without one only remembers it. Render the card only with `useAuth().user`. Remove the listener on unmount.
- [ ] **Step 4: Adjust NV18.** Browser tests block service workers, so there is never a controller: its `update()` helper dispatches the event twice. Add `NV19`: on `/login`, both events show no card; after signing in it is there.
- [ ] **Step 5: Run** the unit suite, then `npx playwright test navigation auth`. Expected: pass.
- [ ] **Step 6: Commit** `fix(client): no "Update Available" on a first visit or over the login form`

---

### Task 6: Full amounts, visible buttons, one time format (spec section 8)

The fourth fix of section 8, the shared Back button, shipped in release 1.

**Files:** Modify `client/src/components/finance/currency-summary.tsx`, `skeletons.tsx`, `page-header.tsx`, `finance/filter-chips.tsx`, `lib/format-utils.ts`, `api-token-settings.tsx`, and the callers below. Test: `HomeParts.test.tsx`, `Skeletons.test.tsx`, `ProfileLayout.test.tsx`, `format.test.ts`, `client/e2e/home.e2e.ts`.

**Interfaces:** Produces `onCard?: boolean` on `PillButton` and `FilterChips`: `bg-muted shadow-none hover:bg-border` for the pill, `bg-muted shadow-none` for an unselected chip. Its text has 4.87:1 in light and 5.75:1 in dark.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(formatDate('2026-12-25T01:12:00')).toBe('25 Dec 2026, 01:12'); // today 01.12
expect(formatDate('2026-12-25T00:05:00')).toBe('25 Dec 2026, 00:05');
// CurrencySummary: 'Income', 'Expense' and 'Net' each share a row with their amount; no amount has the class truncate
// Profile: "Edit profile" and the unselected Theme chips have bg-muted, not bg-card
// ApiTokenSettings while loading: console.error is not called (today: <div> cannot be inside <p>)
```

  Browser, `H17`: at 320×568 with an income of ₩999,999,999,999 and the same expense, each of the three amounts is complete (`scrollWidth <= clientWidth`) and inside the card.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.**
  - Summary: one card, three rows, label left in muted text, full amount right, 12px apart. `SummarySkeleton` has three rows with the same heights, so nothing jumps.
  - `onCard` on: "Edit profile" and the Theme chips (Profile), "Enable push" (`notification-settings.tsx`), "Add purchase" (`manual-class-card.tsx`), "Connect Binance" (`synced-class-card.tsx`), "Try again" and "Add a wallet" (`wallet-cards.tsx`, replacing its `className`). Pills on the page background stay as they are. The currency switch is release 3.
  - `formatDate`: locale `en-GB`, without `hour12`. The other time formats already use a colon.
  - `api-token-settings.tsx`: the status line is a `<div>`.
- [ ] **Step 4: Run** the unit suite, then `npx playwright test home profile assets`. Look at Home, Profile and Assets in light and dark at 390px and 320px. Expected: pass; every button is visible on its card.
- [ ] **Step 5: Commit** `fix(client): full Summary amounts, visible buttons on cards, 01:12 everywhere`

---

### Task 7: Documents, full check, release

**Files:** Modify `CLAUDE.md`, `DESIGN.md`, `client/e2e/SCENARIOS.md`.

- [ ] **Step 1: Update the documents.** `CLAUDE.md`: a queued change keeps its id and its user and leaves the queue only when saved; `POST /api/transactions` accepts an `id`; the lock covers a mounted app. `DESIGN.md`: the Summary has three rows; pills and chips on a card use Sunken Surface; the lock screen. Commit `docs: offline queue, lock, pills on cards`.
- [ ] **Step 2: Run everything on the final commit.** Together: backend `npx tsc --noEmit` and `npm test`, client `npx tsc -b` and `npm run build`. Then the client unit suite alone, the integration suite, and the browser suite. Expected: all pass.
- [ ] **Step 3: Whole-branch review** by a fresh reviewer on the most capable model, with Review Focus as its starting points.
- [ ] **Step 4: The owner checks on the iPhone**, with demo data over the home Wi-Fi. That test has no https, so its server adds what the page then lacks: `crypto.randomUUID`, and a fake Face ID that takes one tap. Check: type in Add, leave for over a minute, unlock, the text is there; the same with the keyboard open and with a list open; turn on Airplane Mode, add a transaction, turn it off, it appears once; change month on Home; Summary amounts; Profile buttons in light and dark. Real Face ID is checked in the live app after the release. iOS may close an app it needs memory from, and then the text is gone; that is outside our control.
- [ ] **Step 5: Ask the owner before merging.** Pushing to `main` releases v1.2.1. There is no migration, and v1.2.0 ignores the new `id`, so a rollback is safe. Use superpowers:finishing-a-development-branch.
