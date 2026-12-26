---
name: Finance Tracker
description: A calm, tidy personal ledger for KRW and IDR wallets.
colors:
  canvas: "#F4F5F1"
  surface: "#FDFDFB"
  surface-muted: "#EEF0EA"
  ink: "#17181A"
  ink-muted: "#65686E"
  hairline: "#E6E8E2"
  lime: "#A6DD3C"
  lime-soft: "#EEF7D9"
  income: "#0F7D61"
  expense: "#C8412C"
  canvas-dark: "#111311"
  surface-dark: "#1B1D1B"
  surface-muted-dark: "#252825"
  ink-dark: "#F2F3EF"
  ink-muted-dark: "#9EA29B"
  hairline-dark: "#2E312D"
  lime-soft-dark: "#2A3518"
  income-dark: "#3CC796"
  expense-dark: "#F0735E"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  tile: "14px"
  field: "20px"
  card: "24px"
  sheet: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    height: "52px"
    padding: "0 24px"
  button-pill:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 18px"
  button-icon:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "44px"
  chip-filter:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 16px 0 6px"
  chip-filter-selected:
    backgroundColor: "{colors.lime-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
  input-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    height: "52px"
    padding: "0 18px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "20px"
  icon-tile:
    backgroundColor: "{colors.surface-muted}"
    rounded: "{rounded.tile}"
    size: "48px"
  nav-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.sheet}"
    height: "80px"
  nav-action:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    size: "60px"
---

# Design System: Finance Tracker

## 1. Overview

**Creative North Star: "The Tidy Wallet"**

Everything has a place and nothing is out of place. The app feels like a well-organised wallet: soft rounded compartments on a calm, faintly warm canvas, each holding exactly one thing. Amounts are the content. They are set large, in tabular figures, with a clear sign, and the rest of the interface steps back so they can be read in a glance on a phone held in one hand.

The visual language is borrowed from a modern mobile task app: off-white canvas, near-white cards with generous radii, pill-shaped controls, near-black ink for primary actions, and a single fresh lime used sparingly for selection and progress. It is strictly **Restrained**: tinted neutrals plus one accent, with the only other colors reserved for meaning (income and expense). There are no dark hero cards in the light theme; depth comes from tone, not drama.

This system rejects the **generic SaaS dashboard** (gray sidebars, rows of identical stat cards, gradient accents, dense admin tables) and anything **childish or gamified** (cartoon icons, confetti, badges, streaks). It is a calm personal tool, not a product demo and not a game.

Layout is a single phone column with a 24px gutter, content max width 480px centered on larger screens, and a fixed bottom navigation. Vertical rhythm alternates tight groups (12px inside a card) with clear separations (24 to 32px between sections), so screens read as a few tidy compartments rather than one long list. Motion is responsive, not choreographed: pages and sheets move the way they do on iOS, other state changes are short, nothing bounces (see Motion and touch feedback).

**Key Characteristics:**
- Soft compartments: near-white cards (24px radius) on a tinted canvas, no heavy borders.
- Pills everywhere you tap: filters, actions, segmented controls, nav.
- Near-black ink for the one primary action; lime only for "selected" and "progress".
- Big, tabular, signed numbers; muted small meta text beneath.
- One raised center button in the nav: add a transaction from anywhere.

## 2. Colors

A tinted-neutral palette leaning very slightly toward the lime hue, one fresh accent, and two meaning colors that are never used decoratively.

### Primary
- **Fresh Lime** (`lime`): the brand accent. Fills selected filter chips' count dot, progress bar fills, the active-tab indicator dot, and small status tags. Always paired with ink text or ink icons on top. Never used for text on light surfaces, never for money direction.
- **Lime Mist** (`lime-soft` / `lime-soft-dark`): background of a selected filter chip or segmented option. Large-area companion to Fresh Lime.

### Neutral
- **Ink** (`ink` / `ink-dark`): primary text, amounts, primary buttons, the nav's raised add button. In dark theme it inverts to a warm off-white.
- **Muted Ink** (`ink-muted` / `ink-muted-dark`): meta lines (dates, counts, wallet names under titles), placeholder text, inactive nav labels. Passes 4.5:1 on surface and canvas in both themes.
- **Canvas** (`canvas` / `canvas-dark`): the screen background behind cards.
- **Surface** (`surface` / `surface-dark`): cards, inputs, pills, sheets, nav bar.
- **Sunken Surface** (`surface-muted` / `surface-muted-dark`): icon tiles, progress-bar tracks, pressed state of pills.
- **Hairline** (`hairline` / `hairline-dark`): 1px dividers between rows inside a card and the optional input border. Never a card outline.

### Meaning colors (not decorative)
- **Income Teal** (`income` / `income-dark`): positive amounts and the income series in charts. Deliberately a cool teal-green, clearly distinct from Fresh Lime.
- **Expense Coral** (`expense` / `expense-dark`): negative amounts, the expense series in charts, destructive actions and error text.

### Named Rules
**The One Voice Rule.** Fresh Lime covers at most 10% of any screen. If two lime things compete for attention, one of them is wrong.

**The Lime Is Not Text Rule.** Lime never carries text or icons on light surfaces (it fails contrast). Text sits on lime, never in lime.

**The Signed Amount Rule.** Every amount shows its direction with a sign (+ / −) as well as color. Income Teal and Expense Coral appear only on amounts, chart series and destructive states.

**The No Pure Values Rule.** No `#000` and no `#fff` anywhere; use Ink and Surface.

## 3. Typography

**Display / Body Font:** Plus Jakarta Sans (with `system-ui, sans-serif`), loaded in weights 400, 500, 600, 700.

**Character:** A geometric sans with soft, open shapes: friendly without being cute, tidy without being cold. One family carries everything; hierarchy comes from size and weight, not from mixing fonts.

### Hierarchy
- **Display** (700, 32px, 1.1, −0.02em): page titles ("Transactions", "Wallets"), allowed to wrap to two lines as in the reference. One per screen.
- **Headline** (700, 24px, 1.2, tabular): the headline amount of a card (wallet balance, month total).
- **Title** (700, 19px, 1.3): card titles, wallet names, sheet titles.
- **Body** (500, 15px, 1.5): row titles, button and chip text, input text. Line length capped at 65ch where text runs.
- **Label** (500, 12px, 1.4, +0.01em): meta lines, nav labels, percentages, captions.

Steps are 12 / 15 / 19 / 24 / 32 (each about 1.25× the previous).

### Named Rules
**The Tabular Money Rule.** Every amount uses `font-variant-numeric: tabular-nums` so columns of numbers align and totals don't jitter as they update.

**The One Display Rule.** Exactly one Display-size element per screen: the page title. Amounts top out at Headline.

## 4. Elevation

Near-flat, tonal layering. Depth comes from Surface sitting on Canvas, not from shadows. Shadows exist only for things that float above the page: the bottom navigation, sheets and popovers.

### Shadow Vocabulary
- **Resting card** (`box-shadow: 0 1px 2px rgba(23, 24, 26, 0.04)`): barely there; separates a card from canvas in bright light. Omit in dark theme.
- **Floating bar** (`box-shadow: 0 -8px 24px rgba(23, 24, 26, 0.06)`): bottom navigation.
- **Raised action** (`box-shadow: 0 8px 20px rgba(23, 24, 26, 0.18)`): the nav's center add button.
- **Sheet** (`box-shadow: 0 -12px 40px rgba(23, 24, 26, 0.12)`): bottom sheets and dialogs.

### Named Rules
**The Flat Card Rule.** Cards never get more than the resting shadow and never get a border outline. If a card needs a border to be visible, the canvas/surface contrast is wrong.

## 5. Components

### Buttons
- **Shape:** fully rounded pills (`rounded.pill`).
- **Primary:** Ink fill, Surface text, 52px tall, full width in forms and sheets ("Add expense", "Sign in"). One per screen or sheet.
- **Pill (secondary):** Surface fill, Ink text, 44px tall, optional 18px leading icon. Used for page-level actions next to the title ("Add", "This month"). On a card it takes Sunken Surface and no shadow (`onCard`), or it would disappear into the card.
- **Icon button:** 44px Surface circle with an Ink icon (notification bell, mark all read). The "open" affordance on cards uses a 36px Sunken Surface circle with an arrow-up-right icon and a 44px touch target.
- **Destructive:** Surface pill with Expense Coral text; confirm step uses an Expense Coral fill with Surface text.
- **Hover / Press / Focus:** press shrinks (see Motion and touch feedback); focus shows a 2px Ink ring with 2px offset (Ink-dark ring in dark theme). Lime is never the focus color (too low contrast).

### Chips (filters and segmented controls)
- **Style:** 44px pill, Surface fill, Muted Ink text. A leading 32px Sunken Surface circle holds the count in Ink label weight 600 ("5 All", "3 Income"). On a card, unselected chips take Sunken Surface and no shadow (`onCard`).
- **Selected:** Lime Mist fill, Ink text weight 600, count circle turns Surface. No checkmark needed.
- **Use:** transaction type filters (All / Income / Expense), the Wallets vs Categories switch, theme choice in Profile. Rows of chips scroll horizontally, never wrap.

### Cards / Containers
- **Corner style:** 24px (`rounded.card`); sheets 28px top corners.
- **Background:** Surface on Canvas.
- **Shadow:** resting card only (see Elevation).
- **Border:** none. Rows inside a card are separated by 1px Hairline inset 16px from the left.
- **Internal padding:** 20px; 16px between stacked elements inside.
- **Never nested.** A list of rows lives in one card; a card never contains another card.

### Wallet Card (signature)
The reference's project card, translated. Top row: 48px icon tile tinted with the wallet's own color at low opacity (wallet icon in that color, darkened for contrast), wallet name in Title, meta line in Label Muted Ink ("12 transactions · KRW"), and the 36px open circle on the right. Below: the balance in Headline (tabular, signed only if negative). Bottom: an 8px progress track (Sunken Surface) with a Fresh Lime fill showing this month's spending as a share of this month's income, a caption "62% of income spent" in Label Muted Ink, and income / expense amounts on the right in Label with sign and meaning color. Over 100% the fill switches to Expense Coral and the caption says so in words. Numbers that could not be loaded are left out; the card never claims "No activity" without knowing it.

**Compact** (Transactions): 40px tile, name in 17px and balance in 17px on one line, then the progress track with its caption and amounts. No meta line and no open circle. When the line gets tight the Main tag goes first, then the name shortens; the balance is always complete.

### Transaction Row
48px icon tile (category initial or icon on Sunken Surface), title in Body 600 (the category name when there is none; the note never shows in rows), meta in Label Muted Ink ("Food · 3 Oct, 13:00"), amount right-aligned in Body 700 tabular with sign and meaning color. Whole row is a 64px+ tap target that opens the transaction page.

### Inputs / Fields
- **Style:** 52px tall, Surface fill, 20px radius, no border on Canvas; 1px Hairline border when placed on a Surface card. Leading 18px Muted Ink icon for search.
- **Amount input (signature):** in the transaction and transfer sheets, the amount is entered in Display size, tabular, with the currency symbol in Muted Ink before it and thousands separators while typing ("48,500"). Whole amounts only, on the number keyboard; the cursor stays where the user is typing. Add opens with the cursor in it.
- **Focus:** 2px Ink ring, 2px offset.
- **Error:** Expense Coral 1px border plus a Label-size message below in Expense Coral, written as what to do ("Enter an amount above 0").
- **Disabled:** 50% opacity, no pointer.

### Navigation
- **Top of a tab page:** no header bar. The Display title, with nothing above it, and, on the right, an optional action; on Home that is the notification bell with a lime unread dot.
- **Top of a pushed page:** "Back" with a chevron on the left, an optional action on the right ("Edit"), sticky while the page scrolls. Pushed pages (transaction, Wallets, Bills, Notifications) cover the bottom bar.
- **Bottom bar:** Surface, 28px top corners, floating bar shadow, safe-area padding. Five slots: Home, Transactions, **Add** (center), Assets, Profile. Tabs are 24px icons over a Label caption; inactive in Muted Ink, active in Ink weight 600 with a 4px Fresh Lime dot beneath.
- **Center Add button (signature):** 60px Ink circle with a Surface "+" icon, raised 20px above the bar with the raised-action shadow. Always opens the Add Transaction sheet; it is never a tab and never shows an active state. In dark theme it becomes an Ink-dark (off-white) circle with an Ink icon.

### Sheets and Dialogs
Bottom sheets for create/edit flows: 28px top corners, a 4px × 36px handle, the title, a 44px close button, 24px side padding, at most 92% of the viewport. Centered dialogs only for deleting a wallet, category or bill and for "Discard changes?", with the destructive choice on the right. Deleting a transaction or transfer asks nothing: it can be undone (see Messages).

- The sheet follows the finger 1:1 by its header, or by its content when that is scrolled to the top and the finger moves down. Pulling above fully open resists; the backdrop fades with the sheet's position.
- On release, where the finger's speed was taking it decides: past half closes, otherwise it settles open. A critically damped spring continues at that speed, so it never bounces, and it can be caught while moving.
- X, a tap outside, Escape and Back (button or edge swipe) close it and stay on the page.
- Add and Edit transaction ask "Discard changes?" once something was changed or a photo filled the form, and ignore every close while saving.

### Messages
Short messages drop in at the top, over the page and below a sheet. Their buttons are Pills of at least 44px. A message stays in place while pages slide beneath it.

- **"Deleted" with "Undo":** 6 seconds, after deleting a transaction or transfer. Undo says "Restoring…", then "Restored".
- **"Couldn't restore" with the reason and "Try again":** stays until it works or is closed, because the transaction would be lost otherwise.
- **"Couldn't connect":** a full screen on Canvas with "Try again", only when the app opens and nobody answers. The user stays signed in.

### Motion and touch feedback
- **Tabs:** 150ms crossfade; the bottom bar stays still.
- **Pushed pages:** slide in from the right over the page they came from, which shifts 25% left and dims; Back plays the reverse. 350ms, `cubic-bezier(0.32, 0.72, 0, 1)`. The page underneath stays as it was (scroll, month, filters).
- **Only navigation started in the app animates.** The iOS edge swipe and browser Back/Forward bring their own animation or none. Browsers without page transitions change page instantly.
- **Press:** buttons, links, pills, chips and tappable cards shrink to 97% (`scale`, 100ms). Rows darken to Sunken Surface instead (`data-press="row"`). `data-press="card"` with `data-press-area` presses a card that holds its own buttons; `data-press="none"` for links in running text. The browser's tap highlight is off.
- **Reduced motion:** page changes are 120ms fades, sheets arrive instantly (dragging still follows the finger), press dims instead of shrinking.

### Screen map
How each existing screen adopts the system.

- **Home:** title "Home" with the notification bell. Total card, with the currency chips inside it on the right (only with two currencies), wallet cards in a horizontal snap-scroll row (one card plus a peek of the next; long-press sets main, shown by a small Lime Mist "Main" tag), "Latest" with five Transaction Rows and "See all transactions", then the month switcher, the Summary (Income, Expense, Net in one card, a line each: label left, full amount right, never cut; category bars below) and the year chart.
- **Transactions:** compact wallet cards; month switcher with a search icon beside it, which turns the line into the search field (title, note, category; X or Escape closes and clears it); filter chips All / Income / Expense with counts; rows grouped by day, each day a Label header ("Thu 3 Dec") with the day's signed total on the right over one card of rows. The header sticks to the top while its rows scroll by. Transfers do not count in the total; "Load more" as a full-width Pill at the end.
- **Transaction page:** tile, signed amount in Headline, title, one card of label/value rows (Type, Category, Wallet, Date; a transfer shows From and To with both amounts), a Note card only when there is a note, then "Delete transaction" ("Delete transfer") as a destructive Pill. "Edit" in the top bar opens the sheet over the page.
- **Add / Edit transaction (sheet):** type chips (Add also has Transfer and a scan button), Display-size amount, "Title", category chips scrolling horizontally with "+ New", wallet and date selectors, "Add note" (opens the note field; already open when there is a note), Primary button.
- **Wallets & Categories:** title "Wallets"; Pill "Add wallet" / "Add category"; segmented chips "Wallets n" / "Categories n". Wallets: stacked cards. Categories: one card of rows (icon tile, name, type, edit and delete).
- **Profile:** profile card, counts, then grouped cards (Money, Appearance with Light / Dark / System chips, Notifications, Security) and "Sign out".
- **Lock screen (Face ID):** covers the whole app on Canvas, also over an open sheet and the bottom bar; what was open is still there after unlocking.
- **Auth (Login / Register):** no bottom bar. Canvas background, app mark, Display title, fields stacked, Primary button full width, secondary link in Body Muted Ink.
- **Empty states:** one short sentence in Body Muted Ink plus the single Pill that fixes it ("Add a wallet"). No illustrations.

## 6. Do's and Don'ts

### Do:
- **Do** keep a 24px screen gutter and at least 24px between sections; 12 to 16px inside cards.
- **Do** show every amount with a sign, tabular figures, and its currency symbol (₩ for KRW, Rp for IDR).
- **Do** use Fresh Lime only for selection, progress and the active-tab dot, on at most 10% of the screen.
- **Do** make every tappable element at least 44px and give it a visible 2px Ink focus ring.
- **Do** design both themes together; each token has a light and a dark value and both meet WCAG AA.
- **Do** use bottom sheets for create and edit; reserve centered dialogs for what cannot be undone.
- **Do** write UI copy as plain, short sentences; tell people what to do in errors.

### Don't:
- **Don't** build a **generic SaaS dashboard**: no gray sidebar, no rows of identical stat cards, no gradient accents, no dense admin tables.
- **Don't** make it **childish or gamified**: no cartoon icons, confetti, badges, streaks or mascots.
- **Don't** use a dark hero card in the light theme; the black "pinned" card from the reference is intentionally not adopted.
- **Don't** introduce purple or any second brand accent. Category colors come only from the user's own choices, shown at low opacity in icon tiles.
- **Don't** put text or icons in lime on light surfaces, or use lime (or any green) for money direction.
- **Don't** use `#000` or `#fff`, side-stripe borders (`border-left` thicker than 1px as an accent), gradient text, or decorative glassmorphism.
- **Don't** nest cards or outline cards with borders.
- **Don't** animate layout properties or use bounce/elastic easing.
- **Don't** use em dashes in UI copy.
