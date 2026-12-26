// Scenarios NV1–NV19 (see SCENARIOS.md)
import { type Locator, type Page } from '@playwright/test';
import { test, expect, PASSWORD, signUp, seedWallet, seedCategory, seedTx, thisMonth, row, card, pullDown, touchDrag, openAddSheet, saveButton, fillTransaction, tapReminder } from './helpers';

const pushedPage = (page: Page) => page.getByTestId('pushed-page');
const tabScroller = (page: Page) => page.getByTestId('app-scroll');
const scrollTop = (page: Page) => tabScroller(page).evaluate((el) => el.scrollTop);
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
const marked = (page: Page) => page.evaluate(() => (window as unknown as { marker?: number }).marker === 1);

const removeTransitions = (page: Page) => page.addInitScript(() => { delete (Document.prototype as Partial<Document>).startViewTransition; });

// While a page slides, Chrome ignores taps and finds only <html> at any point; just after, our guard drops a click
const settled = (page: Page) => expect(page.locator('html[data-nav], html[data-tap-guard]')).toHaveCount(0);

// Profile scrolled down a little, then its Wallets row tapped
async function openWalletsFromProfile(page: Page) {
  await page.goto('/profile');
  await expect(page.getByRole('region', { name: 'Notifications' }).getByRole('switch', { name: 'Daily reminder' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {})); // text moves by a pixel when the web font arrives
  await tabScroller(page).evaluate((el) => el.scrollTo(0, 170));
  await page.getByRole('button', { name: /Wallets & categories/ }).click();
  await expect(pushedPage(page).getByRole('heading', { name: 'Wallets' })).toBeVisible();
  await settled(page);
}

// NV1–NV3 also run with reduced motion (NV7) and without browser page transitions (NV8)
const basics: Record<string, (page: Page) => Promise<void>> = {
  'NV1 Back from Wallets shows Profile where it was': async (page) => {
    await signUp(page, 'nv1');
    await seedWallet(page, 'KRW', 1000, 'Cash');
    await openWalletsFromProfile(page);
    await expect(page).toHaveURL(/\/wallets$/);
    await expect(pushedPage(page)).toBeFocused();
    // It covers the whole screen, the tab bar included
    expect(await pushedPage(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize()! });
    const nav = (await page.locator('nav[aria-label="Main"]').boundingBox())!;
    const onTop = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="pushed-page"]'), [nav.x + nav.width / 2, nav.y + 5]);
    expect(onTop).toBe(true);

    await back(page).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(pushedPage(page)).toHaveCount(0);
    expect(await scrollTop(page)).toBe(170);
    await expect(page.getByRole('button', { name: /Wallets & categories/ })).toBeFocused();
  },
  'NV2 a pushed page opened directly goes Back to its parent': async (page) => {
    await signUp(page, 'nv2');
    for (const [path, title, parent] of [['/bills', 'Bills', '/profile'], ['/wallets', 'Wallets', '/profile'], ['/notifications', 'Notifications', '/']]) {
      await page.goto(path);
      await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible(); // the page, named after its h1
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
      await back(page).click();
      await expect(page).toHaveURL((url) => url.pathname === parent);
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    }
  },
  'NV3 a wallet renamed on Wallets shows its new name on Home after Back': async (page) => {
    await signUp(page, 'nv3');
    await seedWallet(page, 'KRW', 1000, 'Old name');
    await page.goto('/');
    await mark(page);
    await page.getByRole('link', { name: 'Manage Old name' }).click();
    await pushedPage(page).getByRole('button', { name: 'Edit Old name' }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit wallet' });
    await sheet.getByLabel('Wallet Name').fill('New name');
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet).toBeHidden();
    await back(page).click();
    await expect(page).toHaveURL((url) => url.pathname === '/');
    await expect(card(page, 'New name')).toBeVisible();
    await expect(card(page, 'Old name')).toHaveCount(0);
    expect(await marked(page)).toBe(true);
  },
};
for (const [name, run] of Object.entries(basics)) {
  test(name, ({ page }) => run(page));
  test.describe('NV7 reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });
    test(name, async ({ page }) => {
      await run(page);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    });
  });
  test(`NV8 without page transitions: ${name}`, async ({ page }) => {
    await removeTransitions(page);
    await run(page);
    expect(await page.evaluate(() => 'startViewTransition' in document)).toBe(false);
  });
}

test('NV1b reload on Wallets, then Back returns to Profile', async ({ page }) => {
  await signUp(page, 'nv1b');
  await openWalletsFromProfile(page);
  await page.reload();
  await expect(pushedPage(page).getByRole('heading', { name: 'Wallets' })).toBeVisible();
  await expect(tabScroller(page)).toContainText('Member since');
  await back(page).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await page.goForward(); // a step back in history, not a new entry
  await expect(page).toHaveURL(/\/wallets$/);
});

test('NV4 the browser Back button returns to the same Profile', async ({ page }) => {
  await signUp(page, 'nv4');
  await openWalletsFromProfile(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(pushedPage(page)).toHaveCount(0);
  expect(await scrollTop(page)).toBe(170);
});

test('NV5 pulling down on a pushed page refreshes it while the page underneath is scrolled', async ({ page }) => {
  await signUp(page, 'nv5');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await openWalletsFromProfile(page);
  await expect(card(page, 'Cash')).toBeVisible();
  await seedWallet(page, 'KRW', 1000, 'Added elsewhere', false);
  await mark(page);
  await pullDown(page);
  await expect(card(page, 'Added elsewhere')).toBeVisible();
  expect(await marked(page)).toBe(true);
  expect(await scrollTop(page)).toBe(170);
});

// Two quick taps in one place, as a finger does them. Locator taps would wait for the page to settle.
async function doubleTap(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.touchscreen.tap(...at);
  await page.waitForTimeout(100);
  await page.touchscreen.tap(...at);
}
// Records every click a page's own handlers get to see, and every URL
async function record(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { clicks: string[] };
    w.clicks = [];
    document.addEventListener('click', (e) => w.clicks.push((e.target as Element).tagName), true);
  });
  const urls: string[] = [];
  page.on('framenavigated', (f) => urls.push(new URL(f.url()).pathname));
  return { urls, clicks: () => page.evaluate(() => (window as unknown as { clicks: string[] }).clicks.length) };
}
const pause = (page: Page) => page.waitForTimeout(700); // long enough for a wrong second tap to show

test('NV6 double-clicking a wallet arrow opens Wallets once; one Back returns to Home', async ({ page }) => {
  await signUp(page, 'nv6');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await page.goto('/');
  const arrow = page.getByRole('link', { name: 'Manage Cash' });
  const sameTick = () => arrow.evaluate((el: HTMLElement) => { el.click(); el.click(); }); // before the page can change
  for (const twice of [() => arrow.dblclick(), () => doubleTap(page, arrow), sameTick]) {
    await expect(arrow).toBeVisible();
    await settled(page);
    await twice();
    await expect(pushedPage(page).getByRole('heading', { name: 'Wallets' })).toBeVisible();
    await pause(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await back(page).click();
    await expect(page).toHaveURL((url) => url.pathname === '/');
    await expect(pushedPage(page)).toHaveCount(0);
  }
});

test('NV9 the browser Back and Forward buttons never animate', async ({ page }) => {
  await signUp(page, 'nv9');
  await openWalletsFromProfile(page);
  await page.evaluate(() => {
    const w = window as unknown as { navs: string[] };
    w.navs = [];
    new MutationObserver(() => { const nav = document.documentElement.dataset.nav; if (nav) w.navs.push(nav); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav'] });
  });
  const navs = () => page.evaluate(() => (window as unknown as { navs: string[] }).navs);
  await page.goBack();
  await expect(pushedPage(page)).toHaveCount(0);
  await page.goForward();
  await expect(pushedPage(page)).toBeVisible();
  expect(await navs()).toEqual([]);
  await back(page).click(); // the recorder does see ours
  await expect(pushedPage(page)).toHaveCount(0);
  expect(await navs()).toEqual(['pop']);
});

// Double taps are tried without page transitions too: Chrome itself ignores taps while one runs, which would hide a
// missing guard of ours
const both: [string, (page: Page) => Promise<unknown>][] = [['', async () => {}], [', without page transitions', removeTransitions]];

for (const [how, prepare] of both) test(`NV10 a double tap acts once and presses nothing on the page it opens${how}`, async ({ page }) => {
  await prepare(page);
  await signUp(page, 'nv10');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  // A Profile row
  await page.goto('/profile');
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await expect(page.getByRole('region', { name: 'Notifications' }).getByRole('switch', { name: 'Daily reminder' })).toBeVisible();
  let seen = await record(page);
  await doubleTap(page, page.getByRole('button', { name: /Wallets & categories/ }));
  await expect(pushedPage(page).getByRole('heading', { name: 'Wallets' })).toBeVisible();
  await pause(page);
  expect(await seen.clicks()).toBe(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Back
  await doubleTap(page, back(page));
  await pause(page);
  await expect(page).toHaveURL(/\/profile$/);
  expect(await seen.clicks()).toBe(2);
  expect(seen.urls).toEqual(['/wallets', '/profile']);
  // Back over Home
  await page.goto('/');
  await page.getByRole('link', { name: 'Notifications', exact: true }).click();
  await expect(pushedPage(page).getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await pause(page);
  seen = await record(page);
  await doubleTap(page, back(page));
  await pause(page);
  await expect(page).toHaveURL((url) => url.pathname === '/');
  expect(await seen.clicks()).toBe(1);
  expect(seen.urls).toEqual(['/']);
});

for (const [how, prepare] of both) test(`NV11 a notification that opens Home returns to the same Home, listed once in history${how}`, async ({ page }) => {
  await prepare(page);
  await signUp(page, 'nv11');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  const notifications = [{ id: 'n1', kind: 'NUDGE', title: 'Nothing logged today', body: 'Add what you spent', url: '/?add=new', readAt: null, createdAt: new Date().toISOString() }];
  await page.route((url) => url.pathname === '/api/notifications', (route) =>
    route.fulfill({ json: { status: 'success', data: { notifications, nextCursor: null, unreadCount: 1 } } }));
  await page.route((url) => url.pathname === '/api/notifications/read', (route) => route.fulfill({ json: { status: 'success', data: { unreadCount: 0 } } }));
  await page.goto('/transactions');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(card(page, 'Cash')).toBeVisible();
  await tabScroller(page).evaluate((el) => { el.dataset.same = 'yes'; });
  await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
  // Double tapped: the second tap must not close the sheet it opens
  await settled(page);
  await doubleTap(page, pushedPage(page).getByText('Nothing logged today'));
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await expect(sheet).toBeVisible();
  await pause(page);
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await expect(pushedPage(page)).toHaveCount(0);
  await expect(tabScroller(page)).toHaveAttribute('data-same', 'yes');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
});

// The mouse held down on the middle of `target` (or `at`, from its top left corner)
async function hold(page: Page, target: Locator, at?: { x: number; y: number }) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + (at?.x ?? box.width / 2), box.y + (at?.y ?? box.height / 2));
  await page.mouse.down();
}
// Lifted elsewhere, so that nothing is clicked
async function letGo(page: Page) {
  await page.mouse.move(1, 1);
  await page.mouse.up();
}

async function homeWithRow(page: Page, tag: string) {
  await signUp(page, tag);
  const wallet = await seedWallet(page, 'KRW', 100000, 'Cash');
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'Kimbap', thisMonth(1));
  await page.goto('/');
  await expect(row(page, 'Kimbap')).toBeVisible();
}

test('NV12 a pressed button shrinks, and keeps its colour transitions; not a disabled one or a link in running text', async ({ page }) => {
  await homeWithRow(page, 'nv12');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const seeAll = page.getByRole('button', { name: 'See all transactions' });
  const add = page.getByRole('button', { name: 'Add transaction' });
  for (const button of [seeAll, add, nav.getByRole('link', { name: 'Assets' })]) {
    await expect(button).toHaveCSS('scale', 'none');
    await expect(button).toHaveCSS('transition-property', /(?=.*background-color)(?=.*scale)/);
    await expect(button).toHaveCSS('transition-duration', '0.1s');
    await hold(page, button);
    await expect(button).toHaveCSS('scale', '0.97');
    await letGo(page);
    await expect(button).toHaveCSS('scale', 'none');
  }
  await page.goto('/transactions');
  const chip = page.getByRole('radio', { name: /^Expense/ });
  await expect(chip).toHaveCSS('transition-property', /(?=.*color)(?=.*scale)/);
  await hold(page, chip);
  await expect(chip).toHaveCSS('scale', '0.97');
  await letGo(page);

  await chip.evaluate((el: HTMLButtonElement) => { el.disabled = true; });
  await page.context().clearCookies();
  const login = await page.context().newPage();
  await login.goto('/login');
  for (const still of [chip, login.getByRole('link', { name: 'Sign up' })]) {
    await still.page().bringToFront();
    await hold(still.page(), still);
    await expect.poll(() => still.evaluate((el) => el.matches(':active'))).toBe(true);
    await expect(still).toHaveCSS('scale', 'none');
    await letGo(still.page());
  }
});

test('NV13 a pressed row darkens instead of shrinking', async ({ page }) => {
  await homeWithRow(page, 'nv13');
  const muted = 'rgb(238, 240, 234)';
  const transaction = page.getByRole('button', { name: /Kimbap/ });
  await hold(page, transaction);
  await expect(transaction).toHaveCSS('background-color', muted);
  await expect(transaction).toHaveCSS('scale', 'none');
  await letGo(page);
  await expect(transaction).not.toHaveCSS('background-color', muted);

  await page.goto('/profile');
  const profileRow = page.getByRole('button', { name: /Wallets & categories/ });
  await hold(page, profileRow);
  await expect(profileRow).toHaveCSS('background-color', muted);
  await expect(profileRow).toHaveCSS('scale', 'none');
  await letGo(page);
});

test.describe('NV14 reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('a pressed button dims instead of shrinking', async ({ page }) => {
    await homeWithRow(page, 'nv14');
    const seeAll = page.getByRole('button', { name: 'See all transactions' });
    await hold(page, seeAll);
    await expect(seeAll).toHaveCSS('filter', 'brightness(0.94)');
    await expect(seeAll).toHaveCSS('scale', 'none');
    await letGo(page);
    await expect(seeAll).toHaveCSS('filter', 'none');
  });
});

test('NV15 a wallet card shrinks, its arrow alone does', async ({ page }) => {
  await signUp(page, 'nv15');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await page.goto('/');
  const cash = card(page, 'Cash');
  const arrow = page.getByRole('link', { name: 'Manage Cash' });
  await hold(page, cash, { x: 40, y: 100 });
  await expect(cash).toHaveCSS('scale', '0.97');
  await letGo(page);
  // 44px to the finger: just outside the circle still presses it
  await hold(page, arrow, { x: -3, y: 18 });
  await expect(arrow).toHaveCSS('scale', '0.97');
  await expect(cash).toHaveCSS('scale', 'none');
  await letGo(page);
});

test('NV16 a notification card shrinks under the finger, its button alone does', async ({ page }) => {
  await signUp(page, 'nv16');
  const notifications = [{ id: 'n1', kind: 'NUDGE', title: 'Nothing logged today', body: 'Add what you spent', url: '/?add=new', readAt: null, createdAt: new Date().toISOString() }];
  await page.route((url) => url.pathname === '/api/notifications', (route) =>
    route.fulfill({ json: { status: 'success', data: { notifications, nextCursor: null, unreadCount: 1 } } }));
  await page.goto('/notifications');
  const card = page.locator('[data-press="card"]');
  const action = card.getByRole('button', { name: 'Add expense' });
  await hold(page, card.getByText('Add what you spent'));
  await expect(card).toHaveCSS('scale', '0.97');
  await letGo(page);
  await hold(page, action);
  await expect(action).toHaveCSS('scale', '0.97');
  await expect(card).toHaveCSS('scale', 'none');
  await letGo(page);
});

test('NV17 a message covers neither Back, nor the bell, nor the X of a sheet, and can be swiped away', async ({ page, context }) => {
  await signUp(page, 'nv17');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await openWalletsFromProfile(page);
  const sheet = page.getByRole('dialog');
  const message = page.locator('[data-sonner-toast]');
  const edges = async (l: Locator) => { const b = (await l.boundingBox())!; return { top: b.y, bottom: b.y + b.height }; };
  const newest = message.first();
  const resting = () => expect.poll(async () => { const { top } = await edges(newest); await page.waitForTimeout(100); return (await edges(newest)).top - top; }).toBe(0);
  const rename = async (from: string, to: string) => {
    await page.getByRole('button', { name: `Edit ${from}` }).tap();
    await sheet.getByLabel('Wallet Name').fill(to);
    await saveButton(sheet).tap();
    await expect(message).toHaveText('Wallet updated');
    await expect(sheet).toHaveCount(0);
  };
  // Both within the 4s after which a message leaves by itself
  await rename('Cash', 'Pocket');
  await resting();
  const { top: y } = await edges(message);
  await touchDrag(page, { x: 200, y: y + 30 }, { x: 200, y: y - 40 });
  await expect(message).toHaveCount(0, { timeout: 1000 });
  await rename('Pocket', 'Purse');
  await back(page).tap({ timeout: 1500 });
  await expect(message).toBeVisible();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(pushedPage(page)).toHaveCount(0);

  await page.goto('/');
  const bell = page.getByRole('link', { name: 'Notifications' });
  await expect(bell).toBeVisible();
  await context.setOffline(true);
  await expect(newest).toBeVisible();
  await resting();
  const { top } = await edges(newest);
  expect(top).toBeGreaterThan((await edges(bell)).bottom);
  expect(top).toBeGreaterThan((await edges(page.getByRole('heading', { name: 'Home' }))).bottom);

  await context.setOffline(false);
  await openAddSheet(page);
  await expect(newest).toBeVisible();
  await resting();
  expect((await edges(newest)).bottom).toBeLessThan((await edges(page.getByRole('button', { name: 'Close' }))).top);
});

// As when a new service worker takes over. Twice: service workers are blocked here, so the first counts as a first visit
const update = (page: Page) => page.evaluate(() => {
  for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
});

test('NV18 the update card covers no control, and reloads the app', async ({ page }) => {
  await homeWithRow(page, 'nv18');
  for (let i = 0; i < 6; i++) await seedWallet(page, 'KRW', 1000, `Wallet ${i}`, false);
  const updateCard = page.locator('[data-slot="card"]', { hasText: 'Update Available' });
  const button = page.getByRole('button', { name: 'Update Now' });
  const top = async (l: Locator) => (await l.boundingBox())!.y;
  await update(page);
  const covers = async (l: Locator) => {
    const [a, b] = [(await updateCard.boundingBox())!, (await l.boundingBox())!];
    return a.y < b.y + b.height && b.y < a.y + a.height;
  };
  expect(await covers(page.getByRole('button', { name: 'Add transaction' }))).toBe(false);
  expect(await covers(page.getByRole('link', { name: 'Notifications' }))).toBe(false);

  // Below an open sheet
  const save = saveButton(await openAddSheet(page));
  await expect.poll(() => save.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); })).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await row(page, 'Kimbap').click();
  await settled(page);
  for (const name of ['Back', 'Edit', 'Delete transaction']) expect(await covers(pushedPage(page).getByRole('button', { name }))).toBe(false);
  // The end of a long page can be scrolled clear of it
  await page.goto('/wallets');
  const last = page.getByRole('button', { name: /^Delete / }).last();
  await expect(last).toBeVisible();
  await update(page);
  await expect(button).toBeVisible();
  await pushedPage(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect.poll(async () => (await top(last)) + 36 < (await top(updateCard))).toBe(true);

  await mark(page);
  await button.click();
  await expect.poll(() => marked(page)).toBe(false);
});

test('NV19 the update card waits for the user to sign in', async ({ page }) => {
  const email = await signUp(page, 'nv19');
  await page.context().clearCookies();
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  await update(page);
  await page.waitForTimeout(300);
  await expect(page.getByText('Update Available')).toHaveCount(0);
  await page.getByTestId('input-email').fill(email);
  await page.getByTestId('input-password').fill(PASSWORD);
  await page.getByTestId('submit-button').click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText('Update Available')).toBeVisible();
});

test('NV20 a tapped reminder opens over the right page without a reload', async ({ page }) => {
  await signUp(page, 'nv20');
  const wallet = await seedWallet(page);
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'Lunch', thisMonth(1));
  await page.goto('/transactions');
  await row(page, 'Lunch').click();
  await expect(pushedPage(page)).toBeVisible();
  await mark(page);
  await tapReminder(page, '/?add=new');
  await expect(page.getByRole('dialog', { name: 'Add transaction' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(pushedPage(page)).toHaveCount(0);
  expect(await marked(page)).toBe(true);
});

test('NV21 a reminder tapped over an open form leaves the form and its text', async ({ page }) => {
  await signUp(page, 'nv21');
  await seedWallet(page);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/transactions');
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Coffee' });
  await tapReminder(page, '/?month=2026-09');
  await expect(page.getByText('Finish or close this form first.')).toBeVisible();
  await expect(sheet.getByLabel('Title')).toHaveValue('Coffee');
  await expect(page).toHaveURL(/\/transactions$/);
});
