# E2E UI scenarios

Real browser (Pixel 7 viewport unless noted), real backend and database. Every
scenario is driven through the UI for the feature under test; the API is only
used to set up preconditions and to verify what was persisted.

Files: `auth.e2e.ts`, `dashboard.e2e.ts`, `transactions.e2e.ts`,
`wallets.e2e.ts`, `home.e2e.ts`, `settings.e2e.ts`, `profile.e2e.ts`, `capture.e2e.ts`, `transfers.e2e.ts`, `assets.e2e.ts`, `notifications.e2e.ts`, `navigation.e2e.ts`, `sheets.e2e.ts`, plus the earlier
regression suite `app.e2e.ts`.

## Auth (`auth.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| A0 | Open /register directly | The sign-up form |
| A1 | Register through the form | Lands on dashboard, signed in, empty-wallet prompt shown |
| A2 | Register with mismatched passwords | Error shown, stays on register |
| A3 | Register with a password under 8 chars | Error shown, stays on register |
| A4 | Register with an email that already exists (different case) | "Email already exist" error |
| A5 | Login with wrong password | "Invalid email or password", stays on login |
| A6 | Login, then reload | Still signed in |
| A7 | Visit a protected page signed out | Redirected to /login |
| A8 | Visit /login while signed in | Sent to the dashboard, not a 404 |
| A9 | Sign out from Profile | Back on /login; protected pages redirect again |
| A10 | The avatar on Profile shows the user's initials | Initials of the registered name |
| A11 | Open the app while the session cannot be renewed because the connection drops; tap Try again once it is back | "Couldn't connect" on the same address, never the login page; then the page |
| A12 | The same while the app is open, on a pull to refresh | The page and its rows stay |

## Dashboard (`dashboard.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| D1 | Add income via the sheet | Balance and Income go up; row appears in Latest |
| D2 | Add expense via the sheet | Balance goes down, Expense goes up; row in Latest |
| D3 | Submit the sheet with no title / zero amount | Validation error, nothing created |
| D4 | Amount above the server cap | Server message shown, nothing created |
| D5 | Create a category inline from the sheet's category box | New category is selected and the transaction saves with it |
| D6 | Swipe to another wallet card on Transactions | Selected wallet and its list follow it |
| D7 | Add from the + sheet while the 2nd wallet is shown on Transactions | Saved to that wallet; Transactions stays on it |
| D8 | Long-press a wallet card on Transactions | That wallet becomes Main (tag moves, persists after reload) |
| D9 | "See all transactions" link | Opens /transactions |
| D10 | Bottom navigation (Home, Transactions, Assets, Profile) | Each tab opens its page |
| D11 | Long-press an IDR card while a KRW wallet is Main | Both stay Main: one Main wallet per currency |
| D12 | Type 48500 as the amount, delete and type around the comma, save | "48,500" while typing; the cursor stays where the digit was; 48500 is saved |
| D13 | Tap +, before the wallets and categories have loaded; type; close | The cursor is in Amount during the tap itself (an iPhone opens the keyboard for nothing later); closed, + has the focus again |

## Transactions (`transactions.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| T1 | Open a row | Its own page `/transactions/<id>` shows amount, title, category, wallet, date in local time |
| T2 | The page contains no placeholder/debug text | Only real transaction data |
| T3 | Edit amount and title | The page, the list and the wallet card update; persisted |
| T4 | Edit category from expense to income category | Balance moves accordingly |
| T5 | Delete, one tap | Back on the list; row gone, balance restored |
| T6 | Delete, then Undo | The row is back with its title, note, category and time; the balance is right on the page and on the server; Undo is at least 44px |
| T7 | Navigate to previous / next / future month | Correct month label; empty state for months with no data |
| T8 | Month view only lists that month's rows | No rows from adjacent months |
| T9 | Add with a note, then search a word only the note contains | The row is found; the note is not shown in the row |
| T10 | The second of two wallets, last month with 120 rows, "Load more", a search, a filter, scrolled down: open a row, then our Back and the browser's | Wallet, month, search, filter, loaded rows and scroll are unchanged; focus is on the row |
| T11 | Reload on the page, then Back | Transactions |
| T12 | Open an existing id directly, an unknown one, and one that is not a UUID | The first is shown; the others say "This transaction no longer exists", with only Back, which works |
| T13 | From the T10 list, edit the title, then Back | The new title at the same scroll position; the list never showed a skeleton, lost a row or moved |
| T14 | Delete while the refresh of the list is slow; Forward; Back twice | The row is gone at once; the list is asked for once, the transaction not again; Forward says that it no longer exists; it had gone back once. Focus is on the list's page |
| T15 | Open a Latest row on Home with Enter, then Back with the keyboard | The page is named after the transaction and has focus; Back returns focus to the row |
| T16 | On the page: Edit, change the title, Back with each answer; then Back during a slow save | The question and the ignored Back work as on other pages, and the page stays; the next Back leaves it |
| T17 | Offline: open a row of the list, Edit, Delete; then online again | The row is shown; Edit and Delete say that they failed; the page picks up a change made elsewhere. The Offline badge is clear of Edit and of the refresh spinner |
| T18 | Every refresh fails: edit the amount, then the title; reload; Back | Both saves show at once, the second keeps the first; the reload starts from the saved values; one Back leaves |
| T19 | Fill the Add form, go offline, save, go online | The list shows the row by itself, once; it is sent once, and the list asked for once, after that |
| T20 | The server saves an offline transaction, but the app is closed before the answer arrives; open it again | One row, the balance moves once, both requests carry the same id, the queue is empty |
| T21 | Sign out while an offline transaction is being sent, and sending fails | Login page, no error, empty queue; the next user sends nothing |
| T22 | Add online; the server saves it but the answer is lost; Save again | One transaction, and the balance moves once |
| T24 | Swipe the compact cards and rest the finger on the next one; lift it; hold the second one | Nothing changes under the finger; once lifted, the list follows; the held wallet becomes the main one; no arrow to Wallets here |
| T25 | At 320px, a long wallet name with a balance of ₩999,999,999,999 | The name shortens, the balance is complete |
| T26 | Scroll through two days with several rows | The day's header with its total stays at the top edge, no row shows through or beside it, and the next day's header replaces it |
| T27 | Search, open a result, go back, close the search | The field, its text and the results are still there; closing brings the month back |
| T28 | 101 transactions this month; search for the oldest | "Nothing matches." with Load more, which finds it |
| T29 | The answer to an Undo is lost; Try again | One row, one balance change |
| T30 | Dark theme: Undo without a connection; wait; connect; Try again | Messages are dark, and "You're offline" does not cover Undo; the failure says so and stays; then the row is back |

## Wallets & categories (`wallets.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| W1 | Create wallet (IDR, initial balance) | Card shows name, IDR, balance in rupiah |
| W2 | Edit wallet name only | Name changes, balance unchanged |
| W3 | Change currency of a wallet with transactions | Error toast, currency unchanged |
| W4 | Delete empty wallet with confirmation | Card gone |
| W5 | Delete wallet with transactions | Error toast explaining why; card stays |
| W6 | Create category (income) | Card shows name and type |
| W7 | Rename category | New name shown, persisted |
| W8 | Flip type of a category in use | Error toast; type unchanged |
| W9 | Delete category in use | Error toast; card stays |
| W10 | Delete unused category | Card gone |
| W11 | Open "Add wallet" right after editing a wallet | Empty form, not the previous wallet's values |
| W12 | Rename an IDR wallet | Currency stays IDR |
| W13 | Pick an icon for a category | Saved; shown on the Categories tab and on its transaction rows instead of the letter |
| W14 | Give a wallet a description | Cards show "<description> · KRW" instead of the transaction count |
| W15 | Touch areas of the Edit and Delete icons of a wallet and a category | 44px each, with a gap between them |

## Home (`home.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| H1 | KRW and IDR wallets; toggle KRW -> IDR | Total, cards, Latest and Summary switch to IDR; no KRW card or row |
| H2 | Tap a Home card | Lands on /transactions with that wallet's rows only |
| H3 | Swipe the Transactions cards to the 2nd wallet | List switches to the 2nd wallet's rows |
| H4 | Home month switcher -> previous month | Summary shows the empty state for that month; Total and Latest unchanged |
| H5 | Visit /stats | Ends on Home showing Summary |
| H6 | Tap the IDR card, reload Transactions | Still on the IDR wallet's list |
| H7 | Only KRW wallets | No Currency radiogroup |
| H8 | Income transaction this month | Listed under Summary's Income bars with its amount |
| H9 | Summary numbers | Income, Expense, Net and category share match the seeded month |
| H10 | Yearly chart | Income and expense bars drawn |
| H11 | Add from the + sheet while on Home | Summary and Latest update without a reload |
| H12 | New user with one wallet, no transactions | "No transactions yet" prompt and zeroes, no error |
| H13 | Pull down at the top of Home after a transaction is added elsewhere | Latest shows it without a page reload |
| H14 | Scroll Home to the end, pull down there, then open Transactions | Only the content scrolls, the tab bar stays; no refresh; Transactions starts at the top |
| H15 | Home, previous month, while its numbers take long | A placeholder at once, never the numbers of the month before; then the chosen month's |
| H16 | Latest fails to load; "Try again" | The message instead of "No transactions yet"; then the rows |
| H17 | Twelve-digit amounts on a 320px wide phone | Income, Expense and Net are complete, each on one line inside the card |
| H18 | A wallet card's month request fails, then works on a pull to refresh | "Couldn't load this month" without amounts, never "No activity"; then the numbers |
| H19 | At 320px with a balance of Rp 999,999,999,999, switch the currency inside the Total card and reload | The total is complete, the chips stay inside the card, and the choice is kept |

## Profile (`profile.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| P1 | Visit /settings | Redirects to /profile; card shows name and "Member since" |
| P2 | Upload a photo, then remove it | Photo on Profile, also after a reload; gone after Remove |
| P3 | Edit profile, Change password, Shortcut token | Name saves; both sheets open |
| P4 | Visit every page, then pick Dark on Profile | No greeting, avatar link or theme button anywhere; the theme changes |
| P5 | Pick a wallet icon and red colour | Card tile filled red with an icon |
| P6 | Sign out from Profile | Back on /login |

## Settings (`settings.e2e.ts`, on /profile)
| ID | Scenario | Expected |
|---|---|---|
| G1 | Edit profile sheet shows current name and email | Prefilled |
| G2 | Change name and save on Profile | The card and its initials show the new name |
| G3 | Change password sheet | Works (old password stops working) |
| G4 | Appearance: pick Dark | `dark` class on <html>, persists after reload |
| G5 | All Profile sections on a phone-width screen | Each section visible |
| G6 | 404 page while signed in | 404 content with a working "Back to Home" |

## Cross-cutting checks (every scenario)
- No uncaught page errors (`pageerror`) during the scenario.

## AI capture (`capture.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| C1 | Generate, use and revoke the Shortcut token | Token starts with `ft_`; capture endpoint answers 503 (no Gemini key in e2e); after Revoke, "No token yet" and the endpoint answers 401 |
| C1b | Regenerating replaces the token | Old token gets 401; new token gets 503 (accepted, no Gemini key) |
| C1c | Token status fails to load | "Couldn't load token status" shown; no Generate button and no "No token yet" |
| C2 | A scanned photo fills the form | "Reading photo…" with Save disabled; then amount, description, category and wallet are filled and the hint "Filled from photo. Check before saving." shows; upload is JPEG; no transaction saved until Save |
| C3 | A failed scan shows the reason | Server message (e.g. "Couldn't find an amount") shown; form stays editable |
| C4 | Editing a transaction has no Scan photo option | No "Scan photo" control in the Edit transaction dialog |
| C5 | An income draft switches the type | Income type and the draft's category (Salary) are selected |
| C6 | A non-image file is rejected before any request | "This image format isn't supported. Try a JPEG or PNG screenshot." shown; no request reaches `/api/capture/photo` |

## Transfers (`transfers.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| TR1 | KRW → IDR through the sheet | Both balances update; each wallet lists its side; stats unchanged |
| TR2 | Same-currency transfer | Only one amount field; both balances update |
| TR3 | Edit from its page, opened from either side | Both sides show the same From, To and new amounts; balances follow |
| TR4 | Delete from its page | Both rows gone; balances restored |
| TR5 | Income/Expense filter chips | Transfer rows hidden; shown under All |
| TR6 | The refresh hangs: edit the amounts, then the note | Both saves show at once; the second keeps the amounts |
| TR7 | Type both amounts of a KRW to IDR transfer | Both show separators, and the rate line is right |
| TR8 | Undo the delete of a KRW to IDR transfer | Both rows and both balances are back |

## Assets (`assets.e2e.ts`)
`GET /api/assets` and the Binance connect PUT are mocked with `page.route` (the real ones call the internet); the lots endpoints are real.
| ID | Scenario | Expected |
|---|---|---|
| AS1 | Nav shows Assets; Profile → "Wallets & categories" | Tabs Home, Transactions, Assets, Profile; the row opens `/wallets` with the wallet list |
| AS2 | Add two gold purchases, sell one gram, delete a lot | `POST /api/assets/lots` bodies are correct (direction, sign); the card shows the mocked grams and value; the purchase list shows the lots; after delete, the portfolio is refetched |
| AS3 | Portfolio with Gold and BTC | The crypto card lists BTC with its value; the legend shows "Gold" and "BTC" with percentages |
| AS4 | Toggle KRW → IDR | The portfolio is requested with `currency=IDR`; the total shows `Rp` |
| AS5 | Connect sheet, PUT answers 400 (not read-only) | Instructions show "Enable Reading" and the IP; the error shows inline; the secret field is cleared |
| AS6 | Assets on a 320px wide phone | "Add purchase" and "Connect Binance" do not cover "Gold" and "Crypto" |

## Notifications (`notifications.e2e.ts`)
`GET /api/notifications` and `POST /api/notifications/read` are mocked with `page.route`; bills and settings are real. The e2e backend runs with empty VAPID keys, so no push is ever sent.
| ID | Scenario | Expected |
|---|---|---|
| N1 | Mocked list: a BILL (unread, today) and a SHORTCUT_SAVED (read, yesterday) | Home bell reads "Notifications, 1 unread"; the page shows "Today"/"Yesterday", "Record payment" and "View"; "Mark all read" posts `{ all: true }` |
| N2 | Create a bill via Profile → Bills → Add bill, then open `/?add=bill:<id>` | The list shows the bill and "Every month on the 5th"; the Add transaction sheet opens with the bill's amount, name and wallet "Cash"; saving creates one transaction |
| N3 | Profile → Notifications: Daily reminder off, time 20:30, Monthly summary off; reload | `GET /api/notifications/settings` returns the saved values and the switches show them |
| N4 | Mocked list with one unread: Home, bell, Mark all read, Back | The bell is 44px and had a dot; after Back it reads "Notifications" with no dot, without a reload |

## Pushed pages (`navigation.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| NV1 | Profile scrolled down → Wallets → Back | Wallets covers the whole screen, tab bar included, and has focus; Profile is back at the same scroll position with focus on the row |
| NV1b | Profile → Wallets, reload, Back | Profile is mounted underneath again; Back steps back in history to it |
| NV2 | Open `/bills`, `/wallets`, `/notifications` directly, then Back | No tab bar; Back goes to `/profile`, `/profile`, `/` |
| NV3 | Home → card arrow → rename the wallet → Back | Home shows the new name without a page reload |
| NV4 | Browser Back from Wallets | The same Profile at the same scroll position |
| NV5 | Pull down on Wallets while Profile underneath is scrolled | Wallets shows a wallet added elsewhere, without a page reload; Profile does not move |
| NV6 | Double-click, double-tap and click twice at once on a wallet card's arrow, then Back | Wallets opens once; one Back returns to Home |
| NV7 | NV1–NV3 with reduced motion | Same results |
| NV8 | NV1–NV3 in a browser without page transitions | Same results |
| NV9 | Browser Back and Forward | No animation of ours; our own Back does animate |
| NV10 | Double-tap a Profile row, Back, and Back over Home; with and without page transitions | Each acts once; the page that opens gets no click |
| NV11 | Transactions → Home → bell → double-tap a notification that opens Home; with and without page transitions | The same Home with the Add sheet open; one browser Back leaves Home for Transactions |
| NV12 | Hold down "See all transactions", +, a tab link, a filter chip; then a disabled button and the "Sign up" link in its sentence | The first four shrink to 97% and keep their colour transitions; the last two do not shrink |
| NV13 | Hold down a transaction row and a Profile row | The row darkens and does not shrink |
| NV14 | Hold down a button with reduced motion | It dims and does not shrink |
| NV15 | Hold a wallet card, then its arrow (just outside the circle) | Card or arrow alone shrinks; the arrow answers over 44px |
| NV16 | Hold a notification card, then its button | The card or the button alone shrinks |
| NV17 | Rename a wallet and swipe the message up; rename it again and tap Back while the message shows; go offline on Home; go online and open the Add sheet | The message leaves with the swipe; Back works at once; on Home the message is below the title and the bell; over a sheet it is above the X |
| NV18 | An update arrives: look at Home, an open sheet, a transaction, the end of a long Wallets page; "Update Now" | The card covers no control of a page's bar, the tab bar or the sheet, and the end of the page scrolls clear of it; the app reloads |
| NV19 | A new version arrives on the login page; sign in | No card over the login form; it shows on Home |
| NV20 | Tap a reminder ("Add today's expenses?") while a transaction's page is open | The Add sheet over Home, without a reload |
| NV21 | Tap a reminder while the Add form holds text | The form and its text stay; a message says the reminder is in Notifications |

## Bottom sheets (`sheets.e2e.ts`)
| ID | Scenario | Expected |
|---|---|---|
| SH1 | Drag the header down 70% | The sheet closes, its history entry is gone, focus is back on the + button |
| SH2 | Drag it down 20%, hold, release | It follows the finger, then settles fully open |
| SH3 | Flick it 80px, quickly | It closes |
| SH4 | On the content: drag while scrolled, upwards, at the top, and sideways over the category chips | Scrolls, scrolls, drags the sheet, scrolls the chips |
| SH5 | Browser Back with a sheet open, Forward, Back | The sheet closes and the page stays, without a reload; Forward shows nothing; the next Back leaves the page |
| SH6 | Reload with a sheet open, then Back | One Back leaves the page |
| SH7 | SH1 and SH2 with reduced motion | Same results |
| SH8 | Type a title and drag the sheet closed; drag again over the question; "Keep editing" | The sheet settles open and "Discard changes?" shows; the text stays and focus is back in the sheet |
| SH9 | Type a title, Back, "Discard"; open and close the sheet again; Back | The sheet closes on the same page; the new sheet is empty and closes without asking; one Back leaves the page |
| SH10 | Close it with X, Escape, a tap and a click outside | Each closes it and leaves no dead Back |
| SH11 | Open the Wallet list and the calendar in a sheet; pick, drag, Escape, tap outside | Only the list or calendar reacts; the sheet stays |
| SH12 | Tap Save again while the sheet slides away | Saved once |
| SH13 | Open `/?add=new`, tap a field, then Back twice | The sheet closes and does not return; then the page before |
| SH14 | Double-click a notification that opens the Add sheet | The second click, on the page above the sheet, does not close it |
| SH15 | A slow sign-out ends while a sheet is open | Login page, nothing of the sheet left, no dead Back |
| SH16 | Back while "Delete bill?" covers the Edit bill sheet | Both close, nothing is deleted, and the page reacts to taps |
| SH17 | Open and close a sheet over a scrolled page | The page does not move and no page transition runs |
| SH18 | Back while the Wallet list or the calendar is open in a sheet | Both close, and the page reacts to taps |
| SH19 | A slow save completes while the Wallet list or the calendar is open | The list or calendar does not stay on screen while the sheet leaves; the page reacts to taps |
| SH20 | With the Wallet list open, hold a finger 250ms on Save, a type chip, Amount and the list's own button, with and without reduced motion | Only the list closes: nothing is saved, switched or focused; choosing from the list works by touch and keyboard, and the next tap on Save saves once |
| SH20 | The same with the calendar open: Save, X and the date button; then its month arrow, a day, the time, the keyboard and Escape | Only the calendar closes: nothing is saved or asked; its controls work, and the next tap on Save saves once |
| SH21 | A bill: tap Save and look at Delete while it runs; then delete it slowly | Delete is unavailable during a save; "Delete bill?" stays, with both buttons unavailable, until the delete is done |
| SH22 | Changed form over a scrolled page: Back, Back on the question, twice; then Back, "Discard", Back | The first Back asks, the second keeps editing; the sheet and the page do not move and no page transition runs; after "Discard" one Back leaves the page |
| SH23 | Changed form with the Wallet list or the calendar open: Back, then each answer | The question is on top and both answers work; the page reacts to taps |
| SH24 | Close after choosing a wallet, a day, or Transfer; close a sheet filled from a bill | The first three ask, the last does not |
| SH25 | Change a transaction in the Edit sheet, X, "Discard", Edit again | Its details are unchanged; the untouched Edit sheet closes without asking |
| SH26 | Changed form: Back, also twice in quick succession, "Keep editing", Back, "Discard"; three times | The text stays; the history returns to the entry made by the tap that opened the sheet, and never grows; after "Discard" one Back leaves the page |
| SH27 | Slow save of a transaction or transfer: X, Escape, a tap outside, drag down, Back; let it fail and close; save again and let it succeed | Nothing closes or asks while it saves, and the type chips are disabled; after the failure each way asks and the values are there; the success closes the sheet |
| SH28 | Transaction page open, then `/?add=new` without a tap (a reminder): type, Back, "Keep editing", Back, "Discard", Back; again, but only Escape | No history entry before the first tap, one after it; Back asks and the text stays; one more Back shows the transaction, also after Escape |

## Face ID lock (`lock.e2e.ts`, fake Face ID)

| # | Steps | Expected |
|---|---|---|
| L1 | Type a title in the Add sheet, leave for 61s; Escape three times, keys, taps on the lock; unlock; Back | The lock covers the whole screen and stays; the title is there and has the focus; Back asks "Discard changes?" |
| L2 | The same with the Wallet list open, then the calendar; Face ID refused, "Try again" | One tap is enough; the text is there and the form reacts to taps |
| L3 | Leave with a transaction open over a scrolled list, unlock, Back | The same transaction; the list where it was |
| L4 | Leave with a changed form, "Use password instead" | Login page, no question, no sheet |
| L5 | Open the app with the lock on | Nothing of the app is in the page until Face ID succeeds |
| L6 | A transaction is added elsewhere (the iOS Shortcut) while the app is locked | It is in the list after unlocking |
| L7 | Tap a reminder while the app is locked | Only the lock shows; after unlocking, the reminder's page |
| L8 | Open the app fresh; tap a reminder while the lock is up; unlock | The page of the reminder |
