// Scenarios NV1–NV5 (see SCENARIOS.md)
import { type Page } from '@playwright/test';
import { test, expect, signUp, seedWallet, card, pullDown } from './helpers';

const pushedPage = (page: Page) => page.getByTestId('pushed-page');
const tabScroller = (page: Page) => page.getByTestId('app-scroll');
const scrollTop = (page: Page) => tabScroller(page).evaluate((el) => el.scrollTop);
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
const marked = (page: Page) => page.evaluate(() => (window as unknown as { marker?: number }).marker === 1);

// Profile scrolled down a little, then its Wallets row tapped
async function openWalletsFromProfile(page: Page) {
  await page.goto('/profile');
  await expect(page.getByRole('region', { name: 'Notifications' }).getByRole('switch', { name: 'Daily reminder' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {})); // text moves by a pixel when the web font arrives
  await tabScroller(page).evaluate((el) => el.scrollTo(0, 170));
  await page.getByRole('button', { name: /Wallets & categories/ }).click();
  await expect(pushedPage(page).getByRole('heading', { name: 'Wallets' })).toBeVisible();
}

test('NV1 Back from Wallets shows Profile where it was', async ({ page }) => {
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
});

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

test('NV2 a pushed page opened directly goes Back to its parent', async ({ page }) => {
  await signUp(page, 'nv2');
  for (const [path, title, parent] of [['/bills', 'Bills', '/profile'], ['/wallets', 'Wallets', '/profile'], ['/notifications', 'Notifications', '/']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    await back(page).click();
    await expect(page).toHaveURL((url) => url.pathname === parent);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  }
});

test('NV3 a wallet renamed on Wallets shows its new name on Home after Back', async ({ page }) => {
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
