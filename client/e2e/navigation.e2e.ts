// Scenarios NV1–NV11 (see SCENARIOS.md)
import { type Locator, type Page } from '@playwright/test';
import { test, expect, signUp, seedWallet, card, pullDown, avatarButton } from './helpers';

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
  // Back over Home, where the avatar (a link to Profile) sits in the same place
  await page.goto('/');
  await page.getByRole('link', { name: 'Notifications', exact: true }).click();
  await expect(pushedPage(page).getByRole('heading', { name: 'Notifications' })).toBeVisible();
  const [b, a] = [(await back(page).boundingBox())!, (await avatarButton(page).boundingBox())!];
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  expect(x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height, 'Back lies over the avatar').toBe(true);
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
