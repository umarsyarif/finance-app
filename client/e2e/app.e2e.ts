/**
 * End-to-end scenarios: real browser, real API, real Postgres/Redis.
 * Run: npm run test:e2e   (needs `make infra` and a migrated DB)
 *
 * Each scenario checks behavior the mocked vitest suites cannot see:
 * cookies and token refresh, browser timezone, offline mode, double taps,
 * data left behind across users.
 */
import { test, expect, signUp, api, seedWallet, seedCategory, seedTx, txCount, prevMonth, logOutViaUi, row, pushedPage, openAddSheet, fillTransaction, saveButton, thisMonth, monthLabel } from './helpers';

test('stays signed in after the access token cookie expires', async ({ page, context }) => {
  await signUp(page, 'refresh');
  await seedWallet(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();

  await context.clearCookies({ name: 'access_token' }); // what the browser does after 2h
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});

test('double-tapping Add Expense creates exactly one transaction', async ({ page }) => {
  await signUp(page, 'dbltap');
  const wallet = await seedWallet(page);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Coffee', amount: '4500', category: 'Food' });
  await saveButton(sheet).dblclick();

  await expect(row(page, 'Coffee')).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await txCount(page, wallet)).toBe(1);
});

test('saving an edit without changes keeps the date, time and amount', async ({ page }) => {
  await signUp(page, 'edit');
  const wallet = await seedWallet(page);
  const cat = await seedCategory(page, 'EXPENSE');
  const when = thisMonth(5, 12, 7);
  const id = await seedTx(page, wallet, cat, 'edit-me', when, 1234.5);
  await page.goto('/transactions');

  await row(page, 'edit-me').click();
  await pushedPage(page).getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeHidden();

  const { data } = await api(page, 'get', `/api/transactions/${id}`);
  expect(data.transaction.date).toBe(when);
  expect(data.transaction.amount).toBe(1234.5);
});

test('Transactions page shows every transaction of a busy month', async ({ page }) => {
  await signUp(page, 'busy');
  const wallet = await seedWallet(page);
  const cat = await seedCategory(page, 'EXPENSE');
  for (let i = 0; i < 105; i++) {
    await seedTx(page, wallet, cat, `bulk-${i}`, thisMonth(1 + (i % 8), 14), 10);
  }
  await page.goto('/transactions');

  await expect(page.locator('#root').getByText(/^bulk-\d+$/)).toHaveCount(100);
  await page.getByRole('button', { name: 'Load more' }).click();

  await expect(page.locator('#root').getByText(/^bulk-\d+$/)).toHaveCount(105);
  await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden();
});

test('offline: browsing to another month does not show this month\'s transactions', async ({ page, context }) => {
  await signUp(page, 'offline');
  const wallet = await seedWallet(page);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, wallet, cat, 'oct-only', thisMonth(5));
  await page.goto('/transactions');
  await expect(page.getByText('oct-only')).toBeVisible();

  await context.setOffline(true);
  await prevMonth(page);

  await expect(page.getByText(monthLabel(-1))).toBeVisible();
  await expect(page.getByText('oct-only')).toBeHidden();
  await context.setOffline(false);
});

test('logging out removes the user\'s transactions from this device', async ({ page }) => {
  await signUp(page, 'alice');
  const wallet = await seedWallet(page);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, wallet, cat, 'alice-secret', thisMonth(5));
  await page.goto('/transactions');
  await expect(page.getByText('alice-secret')).toBeVisible();

  await logOutViaUi(page);

  // Shared device: whatever the next person (or anyone with the phone) can read from storage
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain('alice-secret');
});

test('offline with nothing cached still lets you change month', async ({ page, context }) => {
  await signUp(page, 'offline-empty');
  await seedWallet(page);
  await page.goto('/transactions');
  await expect(page.getByText(monthLabel(0))).toBeVisible();

  await context.setOffline(true);
  await prevMonth(page);

  await expect(page.getByText(monthLabel(-1))).toBeVisible();
  await context.setOffline(false);
});

test('back button after logout does not reveal the previous page\'s data', async ({ page }) => {
  await signUp(page, 'back');
  const wallet = await seedWallet(page);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, wallet, cat, 'private-row', thisMonth(5));
  await page.goto('/transactions');
  await expect(page.getByText('private-row')).toBeVisible();
  await logOutViaUi(page);

  await page.goBack();

  await expect(page.getByText('private-row')).toBeHidden();
});

test('a new browser context reusing the stored cookies is still signed in', async ({ page, browser }) => {
  await signUp(page, 'persist');
  await seedWallet(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();

  // Browser restart: only persistent cookies survive; sign-in always sets a 30-day session
  const state = await page.context().storageState();
  const restarted = await browser.newContext({
    ...test.info().project.use,
    storageState: { ...state, cookies: state.cookies.filter((c) => c.expires !== -1) },
  });
  const again = await restarted.newPage();
  await again.goto('/');

  await expect(again).toHaveURL(/\/$/);
  await expect(again.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await restarted.close();
});

test('Home for a rupiah-only user are shown in rupiah', async ({ page }) => {
  await signUp(page, 'idr');
  const wallet = await seedWallet(page, 'IDR', 500000);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, wallet, cat, 'nasi', new Date().toISOString(), 25000);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(page.getByText(/25,000/).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('₩');
});

test.describe('in Jakarta (UTC+7)', () => {
  test.use({ timezoneId: 'Asia/Jakarta' });

  test('a late-night transaction on the last day of the month stays in that month', async ({ page }) => {
    await signUp(page, 'jkt');
    const wallet = await seedWallet(page, 'IDR');
    const cat = await seedCategory(page, 'EXPENSE');
    // 23:30 Jakarta time on the last day of last month
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    const ymd = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
    await seedTx(page, wallet, cat, 'jkt-late', `${ymd}T23:30:00+07:00`);
    await page.goto('/transactions');
    await expect(page.getByText(monthLabel(0))).toBeVisible();

    await prevMonth(page);

    await expect(page.getByText(monthLabel(-1))).toBeVisible();
    await expect(page.getByText('jkt-late')).toBeVisible({ timeout: 3000 });
  });
});
