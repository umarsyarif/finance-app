// Scenarios L1–L8 (see SCENARIOS.md): the Face ID lock, with a fake Face ID
import { type Page } from '@playwright/test';
import { test, expect, signUp, seedWallet, seedCategory, seedTx, thisMonth, openAddSheet, fillTransaction, row, pushedPage, backButton, tapReminder, monthLabel } from './helpers';

const now = new Date();
const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const lastMonth = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`;

type Fake = Window & { faceId?: (ok: boolean) => void; away: (ms: number) => void };

// An app with the lock turned on. Face ID waits for `faceId`; `away` puts the app in the background for a while.
async function lockOn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('app_lock_credential', JSON.stringify({ id: 'AAAA', publicKey: '', counter: 0 }));
    localStorage.setItem('app_lock_user_id', 'u1');
    const w = window as unknown as Fake;
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
    navigator.credentials.get = () => new Promise((resolve, reject) => {
      w.faceId = (ok) => { w.faceId = undefined; if (ok) resolve({} as Credential); else reject(new DOMException('', 'NotAllowedError')); };
    });
    const now = Date.now;
    let skipped = 0;
    Date.now = () => now() + skipped;
    const show = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    w.away = (ms) => { show('hidden'); skipped += ms; show('visible'); };
  });
}
const lock = (page: Page) => page.getByRole('dialog', { name: 'Unlock with Face ID' });
const faceId = async (page: Page, ok: boolean) => {
  await page.waitForFunction(() => !!(window as unknown as Fake).faceId);
  await page.evaluate((good) => (window as unknown as Fake).faceId!(good), ok);
};
async function open(page: Page, tag: string, path: string) {
  await lockOn(page);
  await signUp(page, tag);
  const wallet = await seedWallet(page, 'KRW', 1000, 'Cash');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  return {
    wallet,
    food,
    start: async () => {
      await page.goto(path);
      await expect(lock(page)).toBeVisible();
      await faceId(page, true);
      await expect(lock(page)).toHaveCount(0);
    },
  };
}
async function away(page: Page) {
  await page.evaluate(() => (window as unknown as Fake).away(61_000));
  await expect(lock(page)).toBeVisible();
}
// "Discard changes?". Not by role: behind the lock Playwright would not find it
const question = (page: Page) => page.locator('[role=alertdialog]');

test('L1 the lock covers an open form, nothing gets through, and the text is still there', async ({ page }) => {
  const app = await open(page, 'l1', '/');
  await app.start();
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Lunch' });
  await away(page);

  // Every point of the screen belongs to the lock
  expect(await page.evaluate(() => [[1, 1], [innerWidth - 1, 1], [innerWidth / 2, innerHeight / 2], [1, innerHeight - 1], [innerWidth - 1, innerHeight - 1]]
    .every(([x, y]) => !!document.elementFromPoint(x, y)?.closest('dialog')))).toBe(true);
  await faceId(page, false);
  // Checked after each: a second Escape would close the question that the first one opened
  for (const tryIt of [
    () => page.keyboard.press('Escape'),
    () => page.keyboard.press('Enter'),
    () => page.keyboard.type(' x'),
    () => page.touchscreen.tap(200, 20),
    () => page.mouse.click(200, 60),
    () => page.keyboard.press('Escape'),
  ]) {
    await tryIt();
    await page.waitForTimeout(400); // long enough for a question to open and a sheet to go
    await expect(question(page)).toHaveCount(0);
    await expect(page.locator('[data-sheet-body]')).toHaveCount(1);
    await expect(lock(page)).toBeVisible();
  }

  await lock(page).getByRole('button', { name: 'Try again' }).tap();
  await faceId(page, true);
  await expect(lock(page)).toHaveCount(0);
  await expect(sheet.getByLabel('Title')).toHaveValue('Lunch');
  await expect(sheet.getByLabel('Title')).toBeFocused();
  await page.goBack();
  await expect(question(page)).toBeVisible();
});

for (const [name, show, shown] of [
  ['the Wallet list', 'button[role="combobox"]', 'listbox'],
  ['the calendar', 'button[aria-haspopup="dialog"]', 'grid'],
] as const) {
  test(`L2 the lock over ${name}: "Try again" works at the first tap`, async ({ page }) => {
    const app = await open(page, 'l2', '/');
    await app.start();
    const sheet = await openAddSheet(page);
    await fillTransaction(sheet, { title: 'Lunch' });
    await sheet.locator(show).first().tap();
    await expect(page.getByRole(shown)).toBeVisible();
    await away(page);
    await faceId(page, false);
    await lock(page).getByRole('button', { name: 'Try again' }).tap();
    await faceId(page, true);
    await expect(lock(page)).toHaveCount(0);
    await expect(question(page)).toHaveCount(0);
    await expect(sheet.getByLabel('Title')).toHaveValue('Lunch');
    // The form reacts to the next taps
    await page.keyboard.press('Escape');
    await expect(page.getByRole(shown)).toHaveCount(0);
    if (await question(page).count()) await page.getByRole('button', { name: 'Keep editing' }).tap();
    await sheet.getByRole('button', { name: 'Income', exact: true }).tap();
    await expect(sheet.getByRole('button', { name: 'Save income' })).toBeVisible();
  });
}

test('L3 unlocking shows the same page, and Back the list where it was', async ({ page }) => {
  const app = await open(page, 'l3', '/transactions');
  for (let i = 1; i <= 15; i++) await seedTx(page, app.wallet, app.food, `Lunch ${i}`, thisMonth(1, 9, i));
  await app.start();
  await row(page, 'Lunch 3').scrollIntoViewIfNeeded();
  const scroller = page.getByTestId('app-scroll');
  await row(page, 'Lunch 3').click();
  await expect(pushedPage(page).getByRole('heading', { name: 'Lunch 3' })).toBeVisible();
  const at = await scroller.evaluate((el) => el.scrollTop);
  expect(at).toBeGreaterThan(100);
  await away(page);
  await faceId(page, true);
  await expect(lock(page)).toHaveCount(0);
  await expect(pushedPage(page).getByRole('heading', { name: 'Lunch 3' })).toBeVisible();
  await backButton(page).click();
  await expect(pushedPage(page)).toHaveCount(0);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(at);
});

test('L4 "Use password instead" over a changed form signs out without asking', async ({ page }) => {
  const app = await open(page, 'l4', '/');
  await app.start();
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Lunch' });
  await away(page);
  await faceId(page, false);
  await lock(page).getByRole('button', { name: 'Use password instead' }).tap();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  await expect(lock(page)).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await expect(question(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
  expect(await page.evaluate(() => window.history.state?.sheet)).toBeUndefined();
});

test('L5 a cold start puts nothing of the app in the page until Face ID succeeds', async ({ page }) => {
  await open(page, 'l5', '/');
  await page.goto('/');
  await expect(lock(page)).toBeVisible();
  await faceId(page, false);
  await expect(page.locator('#root')).not.toContainText(/Home|Total|Cash/);
  await expect(page.getByRole('navigation', { name: 'Main', includeHidden: true })).toHaveCount(0);
  await lock(page).getByRole('button', { name: 'Try again' }).tap();
  await faceId(page, true);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});

test('L6 what was added elsewhere while away is there after unlocking', async ({ page }) => {
  const app = await open(page, 'l6', '/transactions');
  await seedTx(page, app.wallet, app.food, 'Lunch', thisMonth(1));
  await app.start();
  await expect(row(page, 'Lunch')).toBeVisible();
  await away(page);
  await seedTx(page, app.wallet, app.food, 'From the shortcut', thisMonth(1, 13));
  await faceId(page, true);
  await expect(row(page, 'From the shortcut')).toBeVisible();
});

test('L7 a reminder tapped while locked shows nothing before unlocking, then its page', async ({ page }) => {
  const app = await open(page, 'l7', '/transactions');
  await app.start();
  await away(page);
  await tapReminder(page, `/?month=${lastMonth}`);
  await page.waitForTimeout(500); // long enough for a page to change
  await expect(lock(page)).toBeVisible();
  const covers = await lock(page).evaluate((el) => {
    const { width, height } = el.getBoundingClientRect();
    return width === innerWidth && height === innerHeight && el.contains(document.elementFromPoint(innerWidth / 2, 40));
  });
  expect(covers).toBe(true);
  await faceId(page, true);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText(monthLabel(-1), { exact: true })).toBeVisible();
});

test('L8 a reminder tapped before the first unlock opens after it', async ({ page }) => {
  await open(page, 'l8', '/transactions');
  await page.goto('/transactions');
  await expect(lock(page)).toBeVisible();
  await tapReminder(page, `/?month=${lastMonth}`);
  await faceId(page, true);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText(monthLabel(-1), { exact: true })).toBeVisible();
});
