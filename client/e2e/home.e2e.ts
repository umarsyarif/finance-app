// Scenarios H1–H19 (see SCENARIOS.md)
import { type Page } from '@playwright/test';
import { test, expect, api, signUp, seedWallet, seedCategory, seedTx, thisMonth, prevMonth, card, row, openAddSheet, fillTransaction, saveButton, pullDown } from './helpers';

const total = (page: Page) => page.getByRole('region', { name: 'Total' });
const summary = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Summary' }) });
const latest = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Latest' }) });
const currencyGroup = (page: Page) => page.getByRole('radiogroup', { name: 'Currency' });

// KRW user with a month of data: income 3,000,000, expenses 50,000 + 20,000
async function setup(page: Page, tag: string) {
  await signUp(page, tag);
  const wallet = await seedWallet(page, 'KRW', 100000, 'Main KRW');
  const salary = await seedCategory(page, 'INCOME', 'Salary');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  const transport = await seedCategory(page, 'EXPENSE', 'Transport');
  await seedTx(page, wallet, salary, 'pay', thisMonth(2), 3000000);
  await seedTx(page, wallet, food, 'lunch', thisMonth(3), 50000);
  await seedTx(page, wallet, transport, 'bus', thisMonth(5), 20000);
  await page.goto('/');
  await expect(summary(page)).toBeVisible();
  return { wallet };
}

// A KRW wallet and an IDR wallet, each with one expense this month
async function setupTwoCurrencies(page: Page, tag: string) {
  await signUp(page, tag);
  const krw = await seedWallet(page, 'KRW', 1001000, 'Won');
  const idr = await seedWallet(page, 'IDR', 525000, 'Rupiah', false);
  const cat = await seedCategory(page, 'EXPENSE', 'Food');
  await seedTx(page, krw, cat, 'krw-row', thisMonth(2), 1000);
  await seedTx(page, idr, cat, 'idr-row', thisMonth(2), 25000);
  await page.goto('/');
  await expect(total(page)).toBeVisible();
  return { krw, idr };
}

test('H1 toggling the currency switches total, cards, Latest and Summary', async ({ page }) => {
  await setupTwoCurrencies(page, 'h1');
  await expect(total(page)).toContainText('₩1,000,000');
  await expect(card(page, 'Won')).toBeVisible();
  await expect(row(page, 'krw-row')).toBeVisible();

  await currencyGroup(page).getByRole('radio', { name: 'IDR' }).click();

  await expect(total(page)).toContainText(/Rp\s500,000/);
  await expect(card(page, 'Rupiah')).toBeVisible();
  await expect(card(page, 'Won')).toHaveCount(0);
  await expect(row(page, 'idr-row')).toBeVisible();
  await expect(latest(page)).not.toContainText('krw-row');
  await expect(summary(page)).toContainText(/-Rp\s25,000/);
  await expect(summary(page)).not.toContainText('₩');
});

test('H2 tapping a Home card opens that wallet on Transactions', async ({ page }) => {
  await signUp(page, 'h2');
  const alpha = await seedWallet(page, 'KRW', 1000, 'Alpha');
  const beta = await seedWallet(page, 'KRW', 2000, 'Beta', false);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, alpha, cat, 'alpha-row', thisMonth(2));
  await seedTx(page, beta, cat, 'beta-row', thisMonth(2));
  await page.goto('/');

  await card(page, 'Beta').click();

  await expect(page).toHaveURL(/\/transactions$/);
  await expect(row(page, 'beta-row')).toBeVisible();
  await expect(row(page, 'alpha-row')).toBeHidden();
});

test('H3 swiping the Transactions cards switches the list', async ({ page }) => {
  await signUp(page, 'h3');
  const alpha = await seedWallet(page, 'KRW', 1000, 'Alpha');
  const beta = await seedWallet(page, 'KRW', 2000, 'Beta', false);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, alpha, cat, 'alpha-row', thisMonth(2));
  await seedTx(page, beta, cat, 'beta-row', thisMonth(2));
  await page.goto('/transactions');
  await expect(row(page, 'alpha-row')).toBeVisible();

  await card(page, 'Beta').scrollIntoViewIfNeeded();

  await expect(row(page, 'beta-row')).toBeVisible();
  await expect(row(page, 'alpha-row')).toBeHidden();
});

test('H4 the Home month switcher drives only the Summary', async ({ page }) => {
  await setup(page, 'h4');
  const prev = new Date();
  prev.setMonth(prev.getMonth() - 1, 1);
  await expect(total(page)).toContainText('₩');
  const before = await total(page).innerText();

  await prevMonth(page);

  await expect(summary(page)).toContainText(`No transactions in ${prev.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`);
  expect(await total(page).innerText()).toBe(before);
  await expect(row(page, 'lunch')).toBeVisible();
});

test('H5 /stats redirects to Home', async ({ page }) => {
  await setup(page, 'h5');
  await page.goto('/stats');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
});

test('H6 the chosen wallet survives a reload of Transactions', async ({ page }) => {
  const { idr } = await setupTwoCurrencies(page, 'h6');
  expect(idr).toBeTruthy();
  await currencyGroup(page).getByRole('radio', { name: 'IDR' }).click();
  await card(page, 'Rupiah').click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(row(page, 'idr-row')).toBeVisible();

  await page.reload();

  await expect(row(page, 'idr-row')).toBeVisible();
  await expect(row(page, 'krw-row')).toBeHidden();
});

test('H7 no Currency toggle with a single currency', async ({ page }) => {
  await setup(page, 'h7');
  await expect(currencyGroup(page)).toHaveCount(0);
});

test('H8 income is listed under the Summary income bars', async ({ page }) => {
  await setup(page, 'h8');
  const income = summary(page).locator('div', { has: page.getByRole('heading', { name: 'Income', level: 3 }) }).last();
  await expect(income).toContainText('Salary');
  await expect(income).toContainText('+₩3,000,000');
});

test('H9 summary numbers match the month\'s transactions', async ({ page }) => {
  await setup(page, 'h9');
  await expect(summary(page)).toContainText('₩2,930,000');
  await expect(summary(page)).toContainText('+₩3,000,000');
  await expect(summary(page)).toContainText('-₩70,000');
  await expect(summary(page)).toContainText('71% of spending');
});

test('H10 the yearly chart draws income and expense bars', async ({ page }) => {
  await setup(page, 'h10');
  await expect(page.getByRole('heading', { name: `${new Date().getFullYear()} by month` })).toBeVisible();
  // Bars for months without data have zero height; this month has both an income and an expense bar
  await expect.poll(() => page.locator('.recharts-bar-rectangle path').evaluateAll(
    (paths) => paths.filter((p) => p.getBoundingClientRect().height > 0).length
  )).toBeGreaterThanOrEqual(2);
});

test('H11 adding from the + sheet updates the Summary without a reload', async ({ page }) => {
  await setup(page, 'h11');
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'taxi', amount: '30000', category: 'Transport' });
  await saveButton(sheet).click();

  await expect(summary(page)).toContainText('-₩100,000');
  await expect(row(page, 'taxi')).toBeVisible();
});

test('H12 a user with no transactions sees the empty state and zeroes', async ({ page }) => {
  await signUp(page, 'h12');
  await seedWallet(page, 'KRW', 0);
  await page.goto('/');
  await expect(page.getByText('No transactions yet. Tap + to add one.')).toBeVisible();
  await expect(summary(page)).toContainText('₩0');
  await expect(summary(page)).toContainText('No transactions in');
});

test('H13 pulling down at the top refreshes Home without a reload', async ({ page }) => {
  await signUp(page, 'h13');
  const won = await seedWallet(page, 'KRW', 10000, 'Won');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Latest' })).toBeVisible();
  await expect(row(page, 'late-lunch')).toHaveCount(0);

  await seedTx(page, won, food, 'late-lunch', thisMonth(1), 9000);
  await page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
  await pullDown(page);

  await expect(row(page, 'late-lunch')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1); // no page reload
});

test('H14 Home scrolls inside the shell: the tab bar stays, a pull while scrolled down does nothing', async ({ page }) => {
  await setup(page, 'h14');
  const scroller = page.getByTestId('app-scroll');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const before = await nav.boundingBox();
  await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0); // the document itself never scrolls
  expect(await nav.boundingBox()).toEqual(before);

  let refreshed = 0;
  page.on('request', (r) => { if (r.url().includes('/api/wallets/user')) refreshed++; });
  // Watch from inside the page: the status can come and go between two checks from here
  await page.evaluate(() => {
    const w = window as unknown as { sawPull: boolean };
    w.sawPull = false;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Refreshing"], [aria-label="Pull to refresh"]')) w.sawPull = true;
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await pullDown(page);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { sawPull: boolean }).sawPull)).toBe(false);
  expect(refreshed).toBe(0);

  await nav.getByRole('link', { name: 'Transactions' }).click();
  await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);
});

test('H15 another month never shows the numbers of the one before', async ({ page }) => {
  await setup(page, 'h15');
  await expect(summary(page)).toContainText('+₩3,000,000');
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/stats/**', async (route) => { await held; await route.continue(); });
  // The Summary as of every change of the page, from the tap on
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const month = document.querySelector('[aria-label="Previous month"]')!.parentElement!;
    const before = month.textContent;
    new MutationObserver(() => {
      if (month.textContent === before) return;
      w.seen.push([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === 'Summary')?.textContent ?? 'placeholder');
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  await prevMonth(page);
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  expect([...new Set(await page.evaluate(() => (window as unknown as { seen: string[] }).seen))]).toEqual(['placeholder']);
  release();
  await expect(summary(page)).toContainText('No transactions in');
  await expect(summary(page)).not.toContainText('3,000,000');
});

test('H16 when Latest could not load it says so, and "Try again" loads it', async ({ page }) => {
  await signUp(page, 'h16');
  const wallet = await seedWallet(page, 'KRW', 100000, 'Main KRW');
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'lunch', thisMonth(1), 5000);
  const isLatest = (url: URL) => url.pathname === '/api/transactions' && url.searchParams.get('limit') === '5';
  await page.route(isLatest, (route) => route.fulfill({ status: 500, json: { message: 'Something went wrong' } }));
  await page.goto('/');
  await expect(latest(page)).toContainText('Something went wrong');
  await expect(latest(page)).not.toContainText('No transactions yet');
  await page.unroute(isLatest);
  await latest(page).getByRole('button', { name: 'Try again' }).click();
  await expect(row(page, 'lunch')).toBeVisible();
  await expect(latest(page).getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('H17 twelve-digit amounts are complete on a small phone', async ({ page }) => {
  await signUp(page, 'h17');
  const wallet = await seedWallet(page, 'IDR', 0, 'Rupiah');
  await seedTx(page, wallet, await seedCategory(page, 'INCOME', 'Sale'), 'house', thisMonth(1), 1);
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'House'), 'house', thisMonth(1, 13), 999_999_999_999);
  await page.goto('/');
  const card = summary(page).locator('div').first();
  await expect(card).toContainText('Net');
  // The placeholder has the same height, or the page would jump when the numbers arrive
  expect((await card.boundingBox())!.height).toBeCloseTo(40 + 3 * 22.5 + 2 * 12, 0);
  // Here a wider font may move the longest amount to a line of its own
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [label, amount] of [['Income', /^\+Rp\s1$/], ['Expense', /^-Rp\s999,999,999,999$/], ['Net', /^-Rp\s999,999,999,998$/]] as const) {
    const line = card.locator('div', { hasText: label });
    const value = line.locator('p').last();
    await expect(value).toHaveText(amount);
    expect(await value.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getClientRects().length === 1 && el.clientHeight < 30)).toBe(true);
    const [outer, inner] = [(await card.boundingBox())!, (await value.boundingBox())!];
    expect(inner.x).toBeGreaterThan(outer.x + 20);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width - 19);
  }
});

test('H18 a wallet card whose numbers could not be loaded says so, and shows them after a refresh', async ({ page }) => {
  const { wallet } = await setup(page, 'h18');
  // Only the card's own request: Latest asks for several wallets
  const cardRequest = (url: URL) => url.pathname === '/api/transactions' && url.searchParams.get('limit') === '1000' && url.searchParams.get('walletId') === wallet;
  await page.route(cardRequest, (route) => route.fulfill({ status: 500, json: { status: 'error', message: 'x' } }));
  await page.reload();
  await expect(card(page, 'Main KRW')).toContainText("Couldn't load this month");
  await expect(card(page, 'Main KRW')).not.toContainText('₩0');
  await page.unrouteAll();
  await pullDown(page);
  await expect(card(page, 'Main KRW')).toContainText('2% of income spent');
});

test('H19 the currency switch sits inside the Total card, also on a narrow screen with a long total', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, 'h19');
  await seedWallet(page, 'KRW', 1000, 'Won');
  await seedWallet(page, 'IDR', 999999999999, 'Rupiah', false);
  await page.goto('/');
  await expect(total(page)).toContainText('₩1,000');
  await total(page).getByRole('radio', { name: 'IDR' }).click();
  const amount = total(page).getByText(/Rp\s999,999,999,999/);
  await expect(amount).toBeVisible();
  const box = (await total(page).boundingBox())!;
  for (const part of [amount, ...(await total(page).getByRole('radio').all())]) {
    const [left, right] = await part.evaluate((el) => { const { left } = el.getBoundingClientRect(); return [left, left + el.scrollWidth]; });
    expect(left).toBeGreaterThan(box.x);
    expect(right).toBeLessThan(box.x + box.width);
  }
  await page.reload();
  await expect(total(page).getByRole('radio', { name: 'IDR' })).toBeChecked();
  await expect(amount).toBeVisible();
});
