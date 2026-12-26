// Scenarios SH1–SH28 (see SCENARIOS.md)
import { type Locator, type Page } from '@playwright/test';
import { test, expect, api, signUp, seedWallet, seedCategory, seedTx, thisMonth, openAddSheet, fillTransaction, saveButton, touchDrag } from './helpers';

const addSheet = (page: Page) => page.getByRole('dialog', { name: 'Add transaction' });
const body = (sheet: Locator) => sheet.locator('[data-sheet-body]');
const box = async (l: Locator) => (await l.boundingBox())!;
const sheetEntry = (page: Page) => page.evaluate(() => window.history.state?.sheet as string | undefined);
// Its distance from fully open, in px
const offset = (sheet: Locator) => sheet.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
const settledOpen = (sheet: Locator) => expect.poll(() => offset(sheet)).toBe(0);
// The lowest offset seen during `run`, frame by frame
async function lowest(sheet: Locator, run: () => Promise<void>) {
  await sheet.evaluate((el) => {
    const w = window as unknown as { low: number };
    w.low = 0;
    const look = () => { w.low = Math.max(w.low, new DOMMatrix(getComputedStyle(el).transform).m42); if (el.isConnected) requestAnimationFrame(look); };
    look();
  });
  await run();
  return sheet.page().evaluate(() => (window as unknown as { low: number }).low);
}

async function openOnHome(page: Page, tag: string) {
  await signUp(page, tag);
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/transactions');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
  const sheet = await openAddSheet(page);
  await expect(sheet.getByLabel('Amount')).toBeVisible();
  await settledOpen(sheet);
  return sheet;
}
async function dragHeader(sheet: Locator, part: number, options: { ms?: number; hold?: number } = { hold: 200 }) {
  const { y, height } = await box(sheet);
  await touchDrag(sheet.page(), { x: 120, y: y + 30 }, { x: 120, y: y + 30 + height * part }, options);
}

const basics: Record<string, (page: Page) => Promise<void>> = {
  'SH1 dragging the header down 70% closes the sheet': async (page) => {
    const sheet = await openOnHome(page, 'sh1');
    await dragHeader(sheet, 0.7);
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => sheetEntry(page)).toBeUndefined();
    await expect(page.getByRole('button', { name: 'Add transaction' })).toBeFocused();
  },
  'SH2 dragged 20%, held and released, it settles open': async (page) => {
    const sheet = await openOnHome(page, 'sh2');
    const { height } = await box(sheet);
    const low = await lowest(sheet, () => dragHeader(sheet, 0.2));
    expect(low).toBeGreaterThan(height * 0.2 - 12);
    expect(low).toBeLessThan(height * 0.2 + 1);
    await settledOpen(sheet);
    await expect(sheet).toBeVisible();
  },
};
for (const [name, run] of Object.entries(basics)) {
  test(name, ({ page }) => run(page));
  test.describe('SH7 reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });
    test(name, ({ page }) => run(page));
  });
}

test('SH3 a quick 80px flick closes the sheet', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh3');
  const { y, height } = await box(sheet);
  expect(height).toBeGreaterThan(400);
  await touchDrag(page, { x: 120, y: y + 30 }, { x: 120, y: y + 110 }, { ms: 30 });
  await expect(sheet).toHaveCount(0);
});

test('SH4 scrolled content scrolls; at its top it drags the sheet; sideways it moves the category row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 }); // the form is taller. Chrome does not scroll by touch in the lowest 90px of it
  const sheet = await openOnHome(page, 'sh4');
  for (let i = 0; i < 8; i++) await seedCategory(page, 'EXPENSE', `Category ${i}`);
  await page.reload();
  await openAddSheet(page);
  await expect(sheet.getByRole('button', { name: 'Category 7' })).toBeAttached();
  await settledOpen(sheet);
  const scroller = body(sheet);
  await scroller.evaluate((el) => el.scrollTo(0, 150));
  const { x, y, height } = await box(scroller);
  const at = { x: x + 100, y: y + height / 2 };
  let low = await lowest(sheet, () => touchDrag(page, at, { x: at.x, y: at.y + 100 }, { hold: 100 }));
  expect(low).toBe(0);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeLessThan(100);
  // Up from the top: also a scroll
  await scroller.evaluate((el) => el.scrollTo(0, 0));
  low = await lowest(sheet, () => touchDrag(page, at, { x: at.x, y: at.y - 100 }, { hold: 100 }));
  expect(low).toBe(0);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);

  await scroller.evaluate((el) => el.scrollTo(0, 0));
  low = await lowest(sheet, () => touchDrag(page, at, { x: at.x, y: at.y + 60 }, { hold: 200 }));
  expect(low).toBeGreaterThan(40);
  await settledOpen(sheet);

  const chips = sheet.getByRole('group', { name: 'Category' });
  const row = await box(chips);
  low = await lowest(sheet, () => touchDrag(page, { x: 300, y: row.y + 20 }, { x: 120, y: row.y + 30 }, { hold: 100 }));
  expect(low).toBe(0);
  expect(await chips.evaluate((el) => el.scrollLeft)).toBeGreaterThan(80);
});

test('SH5 Back closes the sheet and stays on the page; the next Back leaves it', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh5');
  expect(await sheetEntry(page)).toBeDefined();
  await page.locator('#root').evaluate((el) => { el.dataset.same = 'yes'; });
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(page.locator('#root')).toHaveAttribute('data-same', 'yes');
  // Forward has nothing to show, and returns by itself
  await page.goForward();
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

test('SH6 after a reload with a sheet open, one Back leaves the page', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh6');
  await page.reload();
  await expect(page.getByLabel('Cash', { exact: true })).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

const question = (page: Page) => page.getByRole('alertdialog', { name: 'Discard changes?' });
const answer = (page: Page, name: 'Discard' | 'Keep editing') => question(page).getByRole('button', { name }).tap();
const title = (sheet: Locator) => sheet.getByPlaceholder('What was it for?');

test('SH8 a changed form dragged closed settles open and asks; "Keep editing" keeps the text', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh8');
  await title(sheet).fill('Coffee');
  await dragHeader(sheet, 0.7);
  await expect(question(page)).toBeVisible();
  await expect.poll(() => page.locator('[data-sheet-body]').evaluate((el) => new DOMMatrix(getComputedStyle(el.parentElement!).transform).m42)).toBe(0);
  // A finger on what is behind the question moves nothing
  await touchDrag(page, { x: 120, y: 250 }, { x: 120, y: 800 }, { ms: 50 });
  await page.waitForTimeout(600);
  await answer(page, 'Keep editing');
  await expect(question(page)).toHaveCount(0);
  expect(await offset(sheet)).toBe(0);
  await expect(title(sheet)).toHaveValue('Coffee');
  await expect(sheet).toBeFocused();
  await title(sheet).tap();
  await page.keyboard.type('!');
  await expect(title(sheet)).toHaveValue(/!/);
});

test('SH9 browser Back on a changed form asks; "Discard" closes the sheet on the same page', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh9');
  await title(sheet).fill('Coffee');
  await page.goBack();
  await expect(question(page)).toBeVisible();
  await answer(page, 'Discard');
  await expect(sheet).toHaveCount(0);
  await expect(question(page)).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await openAddSheet(page);
  await settledOpen(sheet);
  await expect(title(sheet)).toHaveValue('');
  await page.keyboard.press('Escape'); // clean again: no question
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

test('SH10 X, Escape and a tap outside close it, each leaving no dead Back', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh10');
  const ways = [
    () => sheet.getByRole('button', { name: 'Close' }).click(),
    () => page.keyboard.press('Escape'),
    () => page.touchscreen.tap(200, 20),
    () => page.mouse.click(200, 20),
  ];
  for (const close of ways) {
    await close();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => sheetEntry(page)).toBeUndefined();
    await openAddSheet(page);
    await settledOpen(sheet);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

test('SH11 a list or calendar open in the sheet is not outside it, and Escape closes only that', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh11');
  await sheet.getByRole('combobox', { name: 'Wallet' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await sheet.getByRole('combobox', { name: 'Wallet' }).tap();
  await page.getByRole('option', { name: 'Cash' }).tap();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await sheet.getByRole('combobox', { name: 'Wallet' }).tap();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.touchscreen.tap(200, 20); // outside both
  await expect(page.getByRole('listbox')).toHaveCount(0);

  await sheet.locator('button[aria-haspopup="dialog"]').tap(); // the date
  await expect(page.getByRole('grid')).toBeVisible();
  const day = page.getByRole('grid').getByRole('button').filter({ hasText: /^15$/ });
  await day.tap();
  await expect(page.getByRole('grid')).toBeVisible();
  // Dragging the calendar is not dragging the sheet
  const at = await box(day);
  const low = await lowest(sheet, () => touchDrag(page, { x: at.x + 10, y: at.y + 10 }, { x: at.x + 10, y: at.y + 90 }, { hold: 100 }));
  expect(low).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('grid')).toHaveCount(0);
  await sheet.locator('button[aria-haspopup="dialog"]').tap();
  await expect(page.getByRole('grid')).toBeVisible();
  await page.touchscreen.tap(200, 20);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await page.waitForTimeout(600); // long enough for a wrongly closed sheet to go
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('button[aria-haspopup="dialog"]')).toContainText('15');
});

test('SH12 a second tap on Save while the sheet leaves does not save twice', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh12');
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/transactions')) posts.push(r.url()); });
  await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
  const { x, y, width, height } = await box(saveButton(sheet));
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/transactions'));
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await saved;
  await expect.poll(() => offset(sheet).catch(() => 1)).toBeGreaterThan(0);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#root').getByText('Coffee')).toBeVisible();
  expect(posts).toHaveLength(1);
});

test('SH13 a deep link that opens the sheet does not come back with Back', async ({ page }) => {
  await signUp(page, 'sh13');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await page.goto('/?add=new');
  const sheet = addSheet(page);
  await expect(sheet).toBeVisible();
  await settledOpen(sheet);
  await title(sheet).tap(); // it opened without one, so its entry comes now
  expect(await sheetEntry(page)).toBeDefined();
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await page.waitForTimeout(300);
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
});

test('SH14 a desktop double-click on a notification that opens the sheet leaves it open', async ({ page }) => {
  await signUp(page, 'sh14');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  const notifications = [{ id: 'n1', kind: 'NUDGE', title: 'Nothing logged today', body: 'Add what you spent', url: '/?add=new', readAt: null, createdAt: new Date().toISOString() }];
  await page.route((url) => url.pathname === '/api/notifications', (route) =>
    route.fulfill({ json: { status: 'success', data: { notifications, nextCursor: null, unreadCount: 1 } } }));
  await page.route((url) => url.pathname === '/api/notifications/read', (route) => route.fulfill({ json: { status: 'success', data: { unreadCount: 0 } } }));
  await page.goto('/');
  await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
  const item = page.getByText('Nothing logged today');
  await expect(item).toBeVisible();
  await expect(page.locator('html[data-nav], html[data-tap-guard]')).toHaveCount(0); // Chrome ignores taps while a page slides
  const at = await box(item);
  await page.mouse.click(at.x + 20, at.y + 5);
  await expect.poll(() => page.evaluate(() => !!document.querySelector('[role=dialog]')), { intervals: [10] }).toBe(true);
  await page.mouse.click(at.x + 20, 20); // the dimmed page above the sheet
  await settledOpen(addSheet(page));
  await page.waitForTimeout(600);
  await expect(addSheet(page)).toBeVisible();
});

test('SH15 signing out with a sheet open leaves the login page and no dead Back', async ({ page }) => {
  await signUp(page, 'sh15');
  await page.goto('/profile');
  let answer!: () => void;
  const held = new Promise<void>((r) => { answer = r; });
  await page.route('**/api/auth/logout', async (route) => { await held; await route.continue(); });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: /Change password/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Change password' });
  await settledOpen(sheet);
  answer();
  await expect(page).toHaveURL(/\/login$/);
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
  // Nothing of the sheet is left between the login page and what was before the app
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('SH16 Back with "Delete bill?" over its sheet closes both and deletes nothing', async ({ page }) => {
  await signUp(page, 'sh16');
  await api(page, 'post', '/api/bills', { name: 'Rent', amount: 500, currency: 'KRW', dayOfMonth: 5, remindDaysBefore: 1 });
  await page.goto('/profile');
  await page.getByRole('button', { name: /^Bills/ }).click();
  await page.getByRole('button', { name: 'Rent' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit bill' });
  await settledOpen(sheet);
  await sheet.getByRole('button', { name: /delete/i }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/bills$/);
  await page.getByRole('button', { name: 'Rent' }).tap(); // the page reacts to taps, and the bill is still there
  await expect(sheet).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('SH17 opening and closing a sheet moves nothing underneath and animates no page', async ({ page }) => {
  await signUp(page, 'sh17');
  const wallet = await seedWallet(page, 'KRW', 1000, 'Cash');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  for (let i = 1; i <= 12; i++) await seedTx(page, wallet, food, `Row ${i}`, thisMonth(1, 1, i));
  await page.goto('/transactions');
  await expect(page.getByText('Row 12')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  const scroller = page.getByTestId('app-scroll');
  await scroller.evaluate((el) => el.scrollTo(0, 200));
  await page.evaluate(() => {
    const w = window as unknown as { navs: string[] };
    w.navs = [];
    new MutationObserver(() => w.navs.push('nav')).observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav', 'data-tap-guard'] });
  });
  for (const close of [() => page.goBack(), () => page.keyboard.press('Escape')]) {
    const sheet = await openAddSheet(page);
    await settledOpen(sheet);
    await close();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => sheetEntry(page)).toBeUndefined();
    expect(await scroller.evaluate((el) => el.scrollTop)).toBe(200);
  }
  expect(await page.evaluate(() => (window as unknown as { navs: string[] }).navs)).toEqual([]);
});

// What can be open above a sheet, outside its element
const layers: [string, (sheet: Locator) => Locator, (page: Page) => Locator][] = [
  ['the Wallet list', (sheet) => sheet.getByRole('combobox', { name: 'Wallet' }), (page) => page.getByRole('listbox')],
  ['the calendar', (sheet) => sheet.locator('button[aria-haspopup="dialog"]'), (page) => page.getByRole('grid')],
];
async function pageReacts(page: Page) {
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Profile' }).tap({ timeout: 3000 });
  await expect(page).toHaveURL(/\/profile$/);
}
for (const [name, trigger, layer] of layers) {
  test(`SH18 Back with ${name} open closes it with the sheet, and the page reacts to taps`, async ({ page }) => {
    const sheet = await openOnHome(page, 'sh18');
    await trigger(sheet).tap();
    await expect(layer(page)).toBeVisible();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(layer(page)).toHaveCount(0);
    await pageReacts(page);
  });

  test(`SH19 a save that completes with ${name} open closes it with the sheet, and the page reacts to taps`, async ({ page }) => {
    const sheet = await openOnHome(page, 'sh19');
    let answer!: () => void;
    const held = new Promise<void>((r) => { answer = r; });
    await page.route('**/api/transactions', async (route) => { if (route.request().method() === 'POST') await held; await route.fallback(); });
    await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
    await sheet.locator('button[type="submit"]').tap();
    await trigger(sheet).tap();
    await expect(layer(page)).toBeVisible();
    // Frame by frame while the sheet leaves: is the list or calendar on screen?
    await sheet.evaluate((el) => {
      const w = window as unknown as { above: boolean[] };
      w.above = [];
      const look = () => {
        if (!el.isConnected) return;
        if (new DOMMatrix(getComputedStyle(el).transform).m42 > 0) w.above.push(!!document.querySelector('[role=listbox], [role=grid]')?.checkVisibility({ visibilityProperty: true }));
        requestAnimationFrame(look);
      };
      look();
    });
    answer();
    await expect(sheet).toHaveCount(0);
    const above = await page.evaluate(() => (window as unknown as { above: boolean[] }).above);
    expect(above.length).toBeGreaterThan(5);
    expect(above.filter(Boolean).length).toBeLessThan(3);
    await expect(layer(page)).toHaveCount(0);
    await pageReacts(page);
  });
}

// Playwright's own tap lasts no time at all; a finger rests a moment, and by then the list has gone
const press = (page: Page, at: { x: number; y: number }) => touchDrag(page, at, at, { ms: 0, hold: 250 });
const middle = async (target: Locator) => {
  const { x, y, width, height } = await box(target);
  return { x: x + width / 2, y: y + height / 2 };
};

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(`SH20 motion: ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } });
    test('a tap that closes the Wallet list presses nothing under it', async ({ page }) => {
      const sheet = await openOnHome(page, 'sh20');
      await seedWallet(page, 'KRW', 1000, 'Savings', false);
      await page.reload();
      await openAddSheet(page);
      await settledOpen(sheet);
      const posts: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/transactions')) posts.push(r.url()); });
      await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
      const wallet = sheet.getByRole('combobox', { name: 'Wallet' });
      const list = page.getByRole('listbox');
      // Save, a type chip, a text field, and the list's own button
      const targets = await Promise.all([saveButton(sheet), sheet.getByRole('button', { name: 'Income', exact: true }), sheet.getByLabel('Amount'), wallet].map(middle));
      for (const at of targets) {
        await wallet.tap();
        await expect(list).toBeVisible();
        await press(page, at);
        await expect(list).toHaveCount(0);
        await page.waitForTimeout(300); // long enough for what must not happen
        await expect(list).toHaveCount(0);
        await expect(sheet).toBeVisible();
        await expect(sheet.getByRole('button', { name: 'Expense', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(sheet.getByLabel('Amount')).not.toBeFocused();
        expect(posts).toEqual([]);
      }
      // Choosing still works, with a finger and with the keyboard
      await wallet.tap();
      const savings = page.getByRole('option', { name: 'Savings' });
      await expect(savings).toBeInViewport(); // the list first renders above the screen
      await press(page, await middle(savings));
      await expect(wallet).toHaveText('Savings');
      await wallet.press('Enter');
      await expect(savings).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(page.getByRole('option', { name: 'Cash' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(wallet).toHaveText('Cash');
      await expect(list).toHaveCount(0);

      await press(page, targets[0]);
      await expect(sheet).toHaveCount(0);
      await expect(page.locator('#root').getByText('Coffee')).toBeVisible();
      expect(posts).toHaveLength(1);
    });

    test('a tap that closes the calendar presses nothing under it', async ({ page }) => {
      const sheet = await openOnHome(page, 'sh20');
      const posts: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/transactions')) posts.push(r.url()); });
      await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
      const date = sheet.locator('button[aria-haspopup="dialog"]');
      const calendar = page.getByRole('grid');
      const targets = await Promise.all([saveButton(sheet), sheet.getByRole('button', { name: 'Close' }), date].map(middle));
      for (const at of targets) {
        await date.tap();
        await expect(calendar).toBeInViewport();
        await press(page, at);
        await expect(calendar).toHaveCount(0);
        await page.waitForTimeout(300); // long enough for what must not happen
        await expect(calendar).toHaveCount(0);
        await expect(sheet).toBeVisible();
        await expect(question(page)).toHaveCount(0);
        expect(posts).toEqual([]);
      }
      // The calendar itself works, with a finger and with the keyboard
      await date.tap();
      const month = await calendar.getAttribute('aria-label');
      await page.getByRole('button', { name: /previous month/i }).tap();
      await expect(calendar).not.toHaveAttribute('aria-label', month!);
      await calendar.getByRole('button').filter({ hasText: /^15$/ }).tap();
      await expect(date).toContainText('15');
      await page.getByLabel('Time', { exact: true }).fill('07:45');
      await expect(date).toContainText('07:45');
      await calendar.getByRole('button').filter({ hasText: /^15$/ }).focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await expect(date).toContainText('16');
      await page.keyboard.press('Escape');
      await expect(calendar).toHaveCount(0);
      await expect(sheet).toBeVisible();
      await expect(question(page)).toHaveCount(0);
      await expect(date).toBeFocused();

      await press(page, targets[0]);
      await expect(sheet).toHaveCount(0);
      await expect(page.locator('#root').getByText('Coffee')).toBeVisible();
      expect(posts).toHaveLength(1);
    });
  });
}

test('SH21 a bill cannot be deleted while it saves, nor saved while it is deleted', async ({ page }) => {
  await signUp(page, 'sh21');
  await api(page, 'post', '/api/bills', { name: 'Rent', amount: 500, currency: 'KRW', dayOfMonth: 5, remindDaysBefore: 1 });
  await page.goto('/bills');
  let answer!: () => void;
  const hold = () => { const held = new Promise<void>((r) => { answer = r; }); return held; };
  let held = hold();
  await page.route('**/api/bills/*', async (route) => { await held; await route.fallback(); });
  await page.getByRole('button', { name: 'Rent' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit bill' });
  const question = page.getByRole('alertdialog');
  await settledOpen(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: 'Delete' })).toBeDisabled();
  answer();
  await expect(sheet).toHaveCount(0);
  await expect(question).toHaveCount(0);

  held = hold();
  await page.getByRole('button', { name: 'Rent' }).click();
  await settledOpen(sheet);
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await question.getByRole('button', { name: 'Delete' }).click();
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await expect(question).toBeVisible();
  answer();
  await expect(question).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('No bills yet')).toBeVisible();
});

test('SH22 Back on a changed form moves neither the sheet nor the page; Back on the question keeps editing', async ({ page }) => {
  await signUp(page, 'sh22');
  const wallet = await seedWallet(page, 'KRW', 1000, 'Cash');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  for (let i = 1; i <= 12; i++) await seedTx(page, wallet, food, `Row ${i}`, thisMonth(1, 1, i));
  await page.goto('/profile');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Transactions' }).click();
  await expect(page.getByText('Row 12')).toBeVisible();
  await expect(page.locator('html[data-nav], html[data-tap-guard]')).toHaveCount(0);
  const scroller = page.getByTestId('app-scroll');
  await scroller.evaluate((el) => el.scrollTo(0, 200));
  const sheet = await openAddSheet(page);
  await settledOpen(sheet);
  await title(sheet).fill('Coffee');
  await page.evaluate(() => {
    const w = window as unknown as { navs: string[] };
    w.navs = [];
    new MutationObserver(() => w.navs.push('nav')).observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav', 'data-tap-guard'] });
  });
  for (let i = 0; i < 2; i++) {
    expect(await lowest(sheet, async () => {
      await page.goBack();
      await expect(question(page)).toBeVisible();
      await page.waitForTimeout(300);
    })).toBe(0);
    await expect.poll(() => sheetEntry(page)).toBeDefined();
    await page.goBack();
    await expect(question(page)).toHaveCount(0);
    await expect(title(sheet)).toHaveValue('Coffee');
    await expect.poll(() => sheetEntry(page)).toBeDefined();
  }
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(200);
  expect(await page.evaluate(() => (window as unknown as { navs: string[] }).navs)).toEqual([]);
  await expect(page).toHaveURL(/\/transactions$/);

  await page.goBack();
  await answer(page, 'Discard');
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(200);
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
});

for (const [name, trigger, layer] of layers) {
  test(`SH23 Back on a changed form with ${name} open asks, and both answers work`, async ({ page }) => {
    const sheet = await openOnHome(page, 'sh23');
    await title(sheet).fill('Coffee');
    await trigger(sheet).tap();
    await expect(layer(page)).toBeVisible();
    await page.goBack();
    await press(page, await middle(question(page).getByRole('button', { name: 'Keep editing' })));
    await expect(question(page)).toHaveCount(0);
    if (await layer(page).count()) await page.keyboard.press('Escape');
    await expect(layer(page)).toHaveCount(0);
    await expect(title(sheet)).toHaveValue('Coffee');
    await trigger(sheet).tap();
    await expect(layer(page)).toBeVisible();
    await page.goBack();
    await press(page, await middle(question(page).getByRole('button', { name: 'Discard' })));
    await expect(sheet).toHaveCount(0);
    await expect(layer(page)).toHaveCount(0);
    await pageReacts(page);
  });
}

test('SH24 choosing a wallet, a day or a type asks; a sheet filled from a bill does not', async ({ page }) => {
  const sheet = await openOnHome(page, 'sh24');
  const savings = await seedWallet(page, 'KRW', 1000, 'Savings', false);
  const { data } = await api(page, 'post', '/api/bills', { name: 'Rent', amount: 500, currency: 'KRW', walletId: savings, dayOfMonth: 5, remindDaysBefore: 1 });
  await page.goto(`/?add=bill:${data.bill.id}`);
  await expect(title(sheet)).toHaveValue('Rent');
  await expect(sheet.getByRole('combobox', { name: 'Wallet' })).toHaveText('Savings');
  await settledOpen(sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  const changes = [
    async () => {
      await sheet.getByRole('combobox', { name: 'Wallet' }).tap();
      await page.getByRole('option', { name: 'Savings' }).tap();
      await expect(page.getByRole('listbox')).toHaveCount(0); // until then Escape is for the list
    },
    async () => {
      await sheet.locator('button[aria-haspopup="dialog"]').tap();
      await page.getByRole('grid').getByRole('button').filter({ hasText: /^15$/ }).tap();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('grid')).toHaveCount(0);
    },
    () => sheet.getByRole('button', { name: 'Transfer', exact: true }).tap(),
  ];
  for (const change of changes) {
    await openAddSheet(page);
    await settledOpen(sheet);
    await expect(sheet.getByRole('combobox', { name: 'Wallet' })).toHaveText('Cash');
    await change();
    await page.keyboard.press('Escape');
    await answer(page, 'Discard');
    await expect(sheet).toHaveCount(0);
  }
});

test('SH25 an edited transaction asks; "Discard" returns to its unchanged details', async ({ page }) => {
  await signUp(page, 'sh25');
  const wallet = await seedWallet(page, 'KRW', 1000, 'Cash');
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'Coffee', thisMonth(1));
  await page.goto('/transactions');
  await page.getByText('Coffee').click();
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await edit.click();
  const sheet = page.getByRole('dialog', { name: 'Edit transaction' });
  await settledOpen(sheet);
  await title(sheet).fill('Tea');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await answer(page, 'Discard');
  await expect(sheet).toHaveCount(0);
  await edit.tap();
  await expect(title(sheet)).toHaveValue('Coffee');
  await settledOpen(sheet);
  await page.keyboard.press('Escape'); // clean again
  await expect(sheet).toHaveCount(0);
  await expect(question(page)).toHaveCount(0);
});

test('SH26 Back on a changed form returns to the entry of the tap that opened it, and leaves no other', async ({ page }) => {
  await page.addInitScript(() => { // hears a Back before the app does
    const w = window as unknown as { onPop?: () => void };
    window.addEventListener('popstate', () => { const run = w.onPop; w.onPop = undefined; run?.(); }, true);
  });
  const sheet = await openOnHome(page, 'sh26');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // The page's own entry, seen by its number, and what is ahead of it: one sheet's entry, never more
  const place = () => page.evaluate(() => [window.history.length, window.history.state?.idx, window.history.state?.sheet, window.history.state?.depth]);
  let length: unknown;
  for (let i = 0; i < 3; i++) {
    await openAddSheet(page);
    await settledOpen(sheet);
    await title(sheet).fill('Coffee');
    const opened = await place();
    length ??= opened[0];
    expect(opened[0]).toBe(length);
    for (const back of [
      () => page.goBack(),
      // Twice, so quickly that the second gets in before the step forward. Once is enough for these.
      () => page.evaluate(() => { (window as unknown as { onPop?: () => void }).onPop = () => window.history.back(); window.history.back(); }),
      () => page.evaluate(() => { window.history.back(); window.history.back(); }),
    ].slice(0, i ? 1 : undefined)) {
      await back();
      await expect(question(page)).toBeVisible();
      await expect.poll(place).toEqual(opened);
      await page.waitForTimeout(200);
      expect(await place()).toEqual(opened);
      await answer(page, 'Keep editing');
      await expect(question(page)).toHaveCount(0);
      await expect(title(sheet)).toHaveValue('Coffee');
      await expect(page).toHaveURL((url) => url.pathname === '/');
    }
    await page.goBack();
    await answer(page, 'Discard');
    await expect(sheet).toHaveCount(0);
    await expect.poll(place).toEqual([length, opened[1], undefined, undefined]);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

for (const kind of ['transaction', 'transfer'] as const) {
  test(`SH27 a ${kind} that is being saved cannot be closed; after a failure it can, with its text`, async ({ page }) => {
    const sheet = await openOnHome(page, 'sh27');
    await seedWallet(page, 'KRW', 1000, 'Savings', false);
    await page.reload();
    await openAddSheet(page);
    await settledOpen(sheet);
    const answers: ((ok: boolean) => void)[] = [];
    await page.route(`**/api/${kind}s`, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const ok = await new Promise<boolean>((r) => { answers.push(r); });
      return ok ? route.fallback() : route.fulfill({ status: 500, json: { message: 'Down' } });
    });
    if (kind === 'transfer') {
      await sheet.getByRole('button', { name: 'Transfer', exact: true }).tap();
      await sheet.getByRole('combobox', { name: 'To wallet' }).tap();
      await page.getByRole('option', { name: 'Savings' }).tap();
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await sheet.getByLabel('Amount').fill('500');
    } else {
      await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
    }
    const save = sheet.locator('button[type="submit"]');
    const opened = await sheetEntry(page);
    const closings = [
      () => sheet.getByRole('button', { name: 'Close' }).tap(),
      () => page.keyboard.press('Escape'),
      () => page.touchscreen.tap(200, 20),
      () => dragHeader(sheet, 0.6),
      async () => { await page.goBack(); },
    ];
    await save.tap();
    await expect(save).toHaveText('Saving…');
    for (const close of closings) {
      await close();
      await page.waitForTimeout(300);
      await expect(question(page)).toHaveCount(0);
      await settledOpen(sheet);
      await expect.poll(() => sheetEntry(page)).toBe(opened);
    }
    answers.shift()!(false);
    await expect(sheet.getByRole('alert')).toHaveText('Down');
    await expect(sheet.getByLabel('Amount')).toHaveValue('500');
    for (const close of closings) {
      await close();
      await answer(page, 'Keep editing');
      await expect(question(page)).toHaveCount(0);
    }
    await expect(sheet.getByLabel('Amount')).toHaveValue('500');
    await expect.poll(() => sheetEntry(page)).toBe(opened);

    await save.tap();
    await expect.poll(() => answers.length).toBe(1);
    // Another type would take the form, and its error, away
    for (const name of ['Expense', 'Income', 'Transfer']) {
      await expect(sheet.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(question(page)).toHaveCount(0);
    answers.shift()!(true);
    await expect(sheet).toHaveCount(0);
    await pageReacts(page);
  });
}

test('SH28 a reminder tapped while a transaction is open: Back asks before the typed text is lost', async ({ page }) => {
  // Playwright's own scripts count as taps. Here only real ones do, as for a page that a notification opens.
  await page.addInitScript(() => {
    let last = -Infinity;
    for (const type of ['pointerup', 'keydown']) window.addEventListener(type, (e) => { if (e.isTrusted) last = performance.now(); }, true);
    Object.defineProperty(navigator, 'userActivation', { get: () => ({ isActive: performance.now() - last < 5000 }) });
  });
  await signUp(page, 'sh28');
  const wallet = await seedWallet(page, 'KRW', 1000, 'Cash');
  const id = await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'Lunch', thisMonth(1));
  await page.goto(`/transactions/${id}`);
  await expect(page.getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await page.goto('/?add=new'); // what the service worker does with the open app
  const sheet = addSheet(page);
  await settledOpen(sheet);
  await expect(title(sheet)).toBeVisible();
  const { length, entry } = await page.evaluate(() => ({ length: window.history.length, entry: window.history.state?.sheet }));
  expect(entry).toBeUndefined();
  await title(sheet).tap();
  await page.keyboard.type('Coffee');
  expect(await sheetEntry(page)).toBeDefined();
  expect(await page.evaluate(() => window.history.length)).toBe(length + 1);
  await page.goBack();
  await answer(page, 'Keep editing');
  await expect(question(page)).toHaveCount(0);
  await expect(title(sheet)).toHaveValue('Coffee');
  await page.goBack();
  await answer(page, 'Discard');
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => sheetEntry(page)).toBeUndefined();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/transactions/${id}$`));

  // Closed before anything else is touched, it leaves no dead Back
  await page.goto('/?add=new');
  await settledOpen(sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/transactions/${id}$`));
});
