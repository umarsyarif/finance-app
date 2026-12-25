# UI/UX upgrade: motion, transaction page, titles, tidier screens (design)

Date: 2026-12-26 · Status: approved 2026-12-26

Items marked **(call)** were proposed by Claude and accepted with the design.

## Why

The owner uses the app many times a day on an iPhone, as an installed PWA. It looks calm but feels like a web page:
screens swap instantly, sheets cannot be dragged, and taps give almost no feedback. The goal is for it to feel like
an Apple app: smooth, immediate, and predictable about where things come from and go to.

## Goals

- Opening a transaction, going back, and closing a sheet feel continuous and follow the finger where a finger is involved.
- Every transaction has a title, and optionally a note.
- A transaction has its own page and URL.
- Home and Transactions show real data sooner, with less chrome above it.

## Non-goals

- Swipe a row to edit or delete; tap a Summary category to see its transactions (both later).
- New colors, fonts or branding. `DESIGN.md` stays the visual base.
- Titles for transfers. A transfer keeps its single optional note.
- Swipe between tabs, haptics, sound, translucent glass bars.

## This would be a failure if

- Adding a transaction takes longer than today.
- Going back from a pushed page loses the scroll position, month, search or filter.
- Any existing transaction text is lost, or rolling back a release breaks saving.
- Motion delays input, or the iPhone's own back swipe plays a second animation on top of ours.

## Constraints

- iOS 18 or later has browser page transitions. Older versions change page without animation; everything still works.
- No new runtime dependency.
- `client/src/components/ui/` is shadcn code and is not hand-edited.
- A push to `main` with `feat:` or `fix:` commits releases and deploys, so each release below must be complete on its own.
- `prefers-reduced-motion`, WCAG AA contrast and 44px touch targets still apply.

## Approaches considered

| | What | Trade-off |
|---|---|---|
| A. CSS only | Better fades and press states | Smallest, but sheets still cannot be dragged |
| **B. Browser page transitions + one draggable sheet (chosen)** | Native View Transitions for pages, our own drag code for sheets | Close to iOS with no library; animates pages on iOS 18+ only |
| C. Motion library | Springs and gestures everywhere | Most fluid; new dependency and more code to rework |

Vaul (a drawer library) was ruled out: its last release was December 2024.

---

## 1. Motion

### Pages

There are two kinds of page:

- **Tab pages:** Home, Transactions, Assets, Profile. Switching tabs is a short crossfade (about 150ms). The tab bar
  stays still.
- **Pushed pages:** transaction detail, Wallets, Bills, Notifications. They slide in from the right over the page they
  came from, which shifts slightly left and dims. Back plays the reverse. About 350ms with a strong ease-out.

Rules for pushed pages:

- The page underneath stays alive, so Back shows it at the same place: scroll, month, search, filter, wallet, and any
  extra rows loaded with "Load more". It cannot be scrolled, tapped or reached by a screen reader while covered.
- Its data still stays correct. Anything changed on a pushed page (a transaction, wallet, category, or read
  notification) refreshes the page underneath quietly, with no skeleton and no jump.
- They cover the tab bar. **(call)**
- They only ever sit one level above a tab page.
- Opened by a direct link or after a reload with nothing underneath, a pushed page stands alone and Back goes to its
  parent: detail to Transactions, Wallets and Bills to Profile, Notifications to Home.
- A link from a pushed page to a tab page (such as tapping a notification) leaves the pushed page behind.
- Pull to refresh works on a pushed page using that page's own scroll, never the covered page's.

**Only navigation started inside the app animates** (a tap on a row, tab, link or our Back button). The iPhone's edge
swipe, and the browser's back and forward buttons, change the page with no animation of ours, because iOS already
plays its own.

Switching between tabs behaves as it does today: the tab opens fresh at the top. **(call)** Keeping all four tabs alive
is possible later but is a larger change.

### Sheets

One shared bottom sheet replaces the five separate uses in Add, Edit, Wallets, Profile and Assets/Bills.

- A small handle at the top. Dragging the handle or header moves the sheet with the finger, 1:1. Dragging the content
  does the same only when it is already scrolled to the top and the finger moves down.
- Pulling up past fully open resists. The backdrop fades with the sheet's position.
- On release, where the sheet was heading decides: a quick flick or a drag past about half closes it, otherwise it
  settles back. Motion continues at the finger's speed.
- A sheet can be grabbed while it is still moving.
- No bounce, in line with `DESIGN.md`.
- The X button, tapping outside and Escape still work. Focus handling and screen reader behaviour stay as they are.
- **Unsaved input is protected.** In Add and Edit transaction (including transfers), once the user has changed
  something or a photo has filled the form, any way of closing asks "Discard changes?" first and the sheet settles
  back open. **(call)** Easier closing would otherwise make it easy to lose typing.
- **Back closes the sheet, not the page.** With a sheet open, the edge swipe or browser Back closes the sheet and stays
  on the page, asking "Discard changes?" first when there is unsaved input. **(call)** Without this, a stray swipe
  would leave the page and lose what was typed.

### Touch feedback

Buttons, pills, chips and tappable cards shrink slightly (to about 97%) the moment they are touched. List rows darken
instead of shrinking. The browser's gray tap flash is removed.

### Reduced motion

Slides become short fades, sheets settle instantly, and press feedback is color only. Dragging a sheet still follows
the finger.

---

## 2. Title and note

### Data

What the app stores today as `description` is already used as a title ("Bus", "Kimbap"). So:

- The existing `description` column **is** the title. Every current transaction keeps its text and shows it as the title.
- One new optional column, `note`, holds the longer text.

The migration only adds an empty column. No existing data is moved or rewritten.

The alternative was a new `title` column with old text moved into it. The names would read better in code, but it
rewrites every row, an older version could not save transactions after a rollback, and an app that has not refreshed
yet would show blank names or save duplicates. A comment in the schema explains that `description` is the title.

### API

- Create and update accept an optional `note`, up to 1000 characters. A blank note is stored as empty, and sending a
  blank one on update clears it. Leaving `note` out of an update keeps it.
- Reads return `note`.
- `description` behaves as it does today, so older app versions and transactions queued offline keep working.
- Transfers, photo scan and the iOS Shortcut are unchanged. They already fill `description`, which now shows as the title.

### In the app

- The Add and Edit field is labelled "Title", required, up to 100 characters when typing. Longer existing titles stay
  whole and can still be saved.
- Rows show the title, or the category name if a transaction has none. The note does not appear in rows. **(call)**
- Search matches title, note and category.
- A bill's name prefills the title.

---

## 3. Transaction page

URL: `/transactions/:id`. Replaces the details sheet on Home and Transactions.

```
 ‹ Back                         Edit

 [icon]
 −₩18,500
 Lunch with Rina

 ┌──────────────────────────────────┐
 │ Type                     Expense │
 │ Category              Eating out │
 │ Wallet                Toss Bank  │
 │ Date        25 Dec 2026, 12:12   │
 └──────────────────────────────────┘
 ┌──────────────────────────────────┐
 │ Note                             │
 │ Gukbap place near Sinchon        │
 └──────────────────────────────────┘

            Delete transaction
```

- The Note card appears only when there is a note.
- A transfer shows Type, From, To and Date, with both amounts, and Edit opens the transfer form.
- It appears at once using the row that was tapped, then refreshes from the server.
- Edit opens the existing sheet over the page. Saving updates the page and the list underneath.
- Delete keeps the current confirmation dialog until release 3, then goes Back.
- Not found: "This transaction no longer exists" and a Back button. Offline with nothing to show: "Connect to the
  internet to see this transaction", and a Back button.

---

## 4. Home

```
 Home                            (🔔•)

 ┌──────────────────────────────────┐
 │ Total                 [KRW] IDR  │
 │ ₩4,633,800                       │
 │ 2 wallets                        │
 └──────────────────────────────────┘
 [ wallet cards, swipe ]
 Latest
 ...
```

- The greeting, name, avatar and theme button are removed. Theme stays in Profile.
- The bell, with its unread dot, sits beside the title.
- The currency switch moves into the Total card. It stays hidden with a single currency.
- The small label above the title goes away here ("Overview") and on every other page, for consistency. **(call)**

## 5. Transactions

```
 Transactions

 ┌──────────────────────────────────┐
 │ [icon] Toss Bank Main ₩4,522,800 │
 │ ▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
 │ 5% of income spent   +2.8M/−127K │   (real amounts in full)
 └──────────────────────────────────┘
 ( ‹   December 2026   › )      (🔍)
 [All 6] [Income 1] [Expense 5]

 FRI, 25 DEC                −₩20,000     ← sticks while scrolling
 ...
```

- The wallet card gets a compact version here only. Swiping it still picks the wallet. It drops the arrow to Wallets,
  which stays on Home's cards and in Profile. **(call)** If the name and balance do not fit on one line, the name shortens.
- Search is an icon beside the month. Tapping it turns that row into a focused search field with a close button.
  Closing clears the search.
- Day headers stick to the top while their day scrolls. The transaction count is replaced by the day's total: income
  minus expense of the rows shown, transfers excluded, signed, in muted text. No total is shown for a day with only
  transfers, or for the last loaded day while more rows remain to load.

## 6. Add and Edit transaction

Order: type and scan, amount, title, category, wallet, date, then an "Add note" button that opens the note field. If
there is already a note, the field is open.

- Opening Add puts the cursor in the amount. iOS may refuse to open the keyboard by itself; then the field is ready
  and one tap opens it. Edit does not take focus. **(call)**
- The amount shows separators while typing (`48,500`), and the cursor stays where the user was typing.
- Amounts are whole numbers, since neither KRW nor IDR uses decimals in practice. **(call)** An existing amount with
  decimals is kept exactly unless the amount itself is edited.
- Pasting understands `48,500`, `Rp 48.500` and `48,500.00`, all as 48500. Decimals after a final separator followed
  by one or two digits are dropped.
- This applies to transactions and to both transfer amounts. Bills, wallets and assets keep their current fields.

## 7. Delete with Undo

For transactions and transfers, Delete acts immediately, returns to the list, and shows "Deleted. Undo" for 6 seconds.
Deleting really happens at once, so closing the app does not bring the item back. Undo creates it again with the same
details, and the wallet balance follows. If Undo fails, the message says so and offers "Try again". If the delete
itself fails, nothing disappears and an error shows.

Wallets, categories and bills keep their confirmation dialog.

## 8. Fixes

- **Summary amounts cut off:** Income, Expense and Net become three lines in the same card, label left and full amount
  right. The loading placeholder matches.
- **Back buttons:** Wallets and Bills have none. Notifications has its own small "Home" link. All pushed pages get the
  same Back button.
- **Buttons that vanish:** white pills on white cards ("Edit profile", the Light and Dark theme chips) use
  the muted background. The currency switch gets the same treatment in release 3, when it moves onto a white card.
- **Time format:** `01:12` everywhere. Details currently show `01.12`.

---

## Releases

1. **Your requests and motion.** Titles and notes, pushed pages, the transaction page, the shared sheet, touch
   feedback, Home header removed with the bell beside the title.
2. **Fixes.** Section 8. The shared Back button ships in release 1 with pushed pages.
3. **Improvements.** The rest of sections 4, 5, 6 and 7. The title field, "Add note" and field order are in release 1.

**First step of release 1:** a small trial of the slide, the edge swipe (with and without a sheet open) and the
draggable sheet, checked in the iOS Simulator and then on the owner's iPhone as a Home Screen app. If the edge swipe still animates twice or flickers,
stop and choose again before building the rest.

## Checks

- API: create, update, clear and leave out a note; a request without `note` behaves as today; transfers unchanged.
- The previous release's code can still create and edit transactions on the migrated database.
- Unit: amount formatting and pasting, day totals, sheet close-or-stay decision.
- Browser: open detail from a scrolled, searched, filtered list and come Back to the same state; reload on detail then
  Back; edit and delete from detail; Undo restores the balance for a transaction and a cross-currency transfer;
  dragging a sheet closed; the "Discard changes?" question, including from browser Back; a wallet renamed on the
  Wallets page shows its new name on the page underneath; reduced motion.
- By hand on iPhone: edge swipe, keyboard on Add, sheet drag with the keyboard open, light and dark.
- Existing tests that cover the greeting, avatar, details sheet, Description label and delete dialog are updated.

## Documentation

Update `DESIGN.md` (motion, top bar, transaction page, sheets, delete with Undo, screen map) and `CLAUDE.md` (title and
note, page structure, shared sheet) in the release that changes them.

## Left to the builder

File layout, how the covered page is kept alive, the exact curves, and the drag implementation. Findings that save time:

- `BrowserRouter` in the installed React Router 7.3 ignores the `viewTransition` option, and it applies updates inside
  `React.startTransition`, so `flushSync` does not force them. The transition callback has to wait for the new
  location to be committed.
- `<Routes location={…}>` gives everything inside it that location, so a covered page does not notice the URL change.
- The global reduced-motion rule in `index.css` does not reach `::view-transition-*`; those need their own rule.
- If the tab bar gets its own transition name, set it only during tab switches. Otherwise it draws above a page
  sliding over it.
- `usePullToRefresh` reads `window.scrollY`, which belongs to the covered page while a pushed page is open.
- `useUnreadCount` refetches on mount, on `dataVersion` or when the app becomes visible, and the Wallets page refreshes
  only itself. Both relied on the previous page remounting.
- A list refetch loads page 1 only, which would shrink a list extended with "Load more".
- `useBlocker` needs a data router, so closing a sheet with Back needs its own history entry.
- Pushed pages use `useAppShell()`, which today comes from the layout's outlet context.
