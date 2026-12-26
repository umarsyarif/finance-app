// Scenarios T1–T30 (see SCENARIOS.md)
import { type BrowserContext, type Page, type Request } from '@playwright/test';
import { test, expect, api, signUp, seedWallet, seedCategory, seedTx, walletBalance, prevMonth, nextMonth, thisMonth, row, listRow, pushedPage as details, backButton, card, fillTransaction, saveButton, openAddSheet, openSearch, touchDrag } from './helpers';

const monthLabel = (offset: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

async function setup(page: Page, tag: string) {
  await signUp(page, tag);
  const wallet = await seedWallet(page, 'KRW', 100000, 'Daily');
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  const refund = await seedCategory(page, 'INCOME', 'Refund');
  const tx = await seedTx(page, wallet, food, 'Lunch', thisMonth(3, 13), 12000);
  await page.goto('/transactions');
  return { wallet, food, refund, tx };
}

async function deleteLunch(page: Page) {
  await row(page, 'Lunch').click();
  await details(page).getByRole('button', { name: 'Delete transaction' }).click();
  await expect(details(page)).toHaveCount(0);
}

const editSheet = (page: Page) => page.getByRole('dialog', { name: 'Edit transaction' });

test('T1 a row opens its page, which shows amount, description, category, wallet and local time', async ({ page }) => {
  await setup(page, 't1');
  await row(page, 'Lunch').click();

  const shown = details(page);
  await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}$/);
  await expect(shown.getByText('-₩12,000')).toBeVisible();
  await expect(shown.getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await expect(shown.getByText('Food', { exact: true })).toBeVisible();
  await expect(shown.getByText('Daily', { exact: true })).toBeVisible();
  await expect(shown.getByText(/13:00/)).toBeVisible();
});

test('T2 the page contains no placeholder text', async ({ page }) => {
  await setup(page, 't2');
  await row(page, 'Lunch').click();

  await expect(details(page)).not.toContainText('메모');
  await expect(details(page)).not.toContainText('확인');
});

test('T3 edit amount and title updates list and balance', async ({ page }) => {
  const { wallet } = await setup(page, 't3');
  await row(page, 'Lunch').click();
  await details(page).getByRole('button', { name: 'Edit' }).click();

  const sheet = editSheet(page);
  await fillTransaction(sheet, { title: 'Dinner', amount: '15000' });
  await saveButton(sheet).click();

  await expect(details(page).getByRole('heading', { name: 'Dinner' })).toBeVisible();
  await expect(details(page).getByText('-₩15,000')).toBeVisible();
  await backButton(page).click();
  await expect(details(page)).toHaveCount(0);
  await expect(row(page, 'Dinner')).toBeVisible();
  await expect(row(page, 'Lunch')).toHaveCount(0);
  await expect(card(page, 'Daily')).toContainText('₩85,000');
  expect(await walletBalance(page, wallet)).toBe(85000);
});

test('T4 switching to an income category moves the balance', async ({ page }) => {
  const { wallet } = await setup(page, 't4');
  await row(page, 'Lunch').click();
  await details(page).getByRole('button', { name: 'Edit' }).click();

  const sheet = editSheet(page);
  await fillTransaction(sheet, { type: 'Income', category: 'Refund' });
  await saveButton(sheet).click();

  await expect(details(page).getByText('+₩12,000')).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(112000);
});

test('T5 delete removes the row at once and restores the balance', async ({ page }) => {
  const { wallet } = await setup(page, 't5');
  await deleteLunch(page);
  await expect(row(page, 'Lunch')).toHaveCount(0);
  await expect(page.getByText('No transactions this month.')).toBeVisible();
  await expect(card(page, 'Daily')).toContainText('₩100,000');
  expect(await walletBalance(page, wallet)).toBe(100000);
});

test('T6 Undo brings a deleted transaction back with everything it had', async ({ page }) => {
  const { wallet, tx } = await setup(page, 't6');
  await api(page, 'patch', `/api/transactions/${tx}`, { note: 'Gukbap' });
  await page.reload();
  await deleteLunch(page);
  await expect(card(page, 'Daily')).toContainText('₩100,000');
  const undo = page.getByRole('button', { name: 'Undo' });
  const box = (await undo.boundingBox())!;
  expect(Math.round(Math.min(box.width, box.height))).toBeGreaterThanOrEqual(44);
  await undo.click();

  await expect(page.getByText('Restored')).toBeVisible();
  await expect(card(page, 'Daily')).toContainText('₩88,000');
  await row(page, 'Lunch').click();
  for (const text of ['Gukbap', 'Food', 'Daily']) await expect(details(page).getByText(text, { exact: true })).toBeVisible();
  await expect(details(page).getByText(/13:00/)).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(88000);
});

test('T7 month navigation shows labels and empty states', async ({ page }) => {
  await setup(page, 't7');
  await expect(page.getByText(monthLabel(0))).toBeVisible();

  await prevMonth(page);
  await expect(page.getByText(monthLabel(-1))).toBeVisible();
  await expect(page.getByText('No transactions this month.')).toBeVisible();

  await nextMonth(page);
  await nextMonth(page);
  await expect(page.getByText(monthLabel(1))).toBeVisible();
  await expect(page.getByText('No transactions this month.')).toBeVisible();
});

test('T8 each month lists only its own transactions', async ({ page }) => {
  const { wallet, food } = await setup(page, 't8');
  const now = new Date();
  await seedTx(page, wallet, food, 'last-month-row', new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString());
  await page.reload();

  await expect(row(page, 'Lunch')).toBeVisible();
  await expect(row(page, 'last-month-row')).toBeHidden();
  await prevMonth(page);
  await expect(row(page, 'last-month-row')).toBeVisible();
  await expect(row(page, 'Lunch')).toBeHidden();
});

test('T9 a note typed when adding is found by search and not shown in the row', async ({ page }) => {
  await setup(page, 't9');
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Kimbap', amount: '3000', category: 'Food' });
  await sheet.getByRole('button', { name: 'Add note' }).click();
  await expect(sheet.getByLabel('Note')).toBeFocused();
  await sheet.getByLabel('Note').fill('Near Sinchon');
  await saveButton(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(row(page, 'Kimbap')).toBeVisible();
  await expect(page.getByText('Near Sinchon')).toHaveCount(0);

  await (await openSearch(page)).fill('sinchon');
  await expect(row(page, 'Kimbap')).toBeVisible();
  await expect(row(page, 'Lunch')).toHaveCount(0);
});

const scroller = (page: Page) => page.getByTestId('app-scroll');
const slideOver = (page: Page) => expect(page.locator('html[data-nav], html[data-tap-guard]')).toHaveCount(0);

// The second wallet, last month with 120 rows (a page is 100), the second page loaded, a search and a filter, scrolled to a row of page two
async function busyList(page: Page, tag: string) {
  await signUp(page, tag);
  await seedWallet(page, 'KRW', 0, 'Main');
  const wallet = await seedWallet(page, 'KRW', 100000, 'Daily', false);
  const food = await seedCategory(page, 'EXPENSE', 'Food');
  const refund = await seedCategory(page, 'INCOME', 'Refund');
  const now = new Date();
  for (let i = 0; i < 120; i++) { // bulk-0 is the newest
    const date = new Date(now.getFullYear(), now.getMonth() - 1, 20, 12, -i).toISOString();
    await seedTx(page, wallet, i % 10 === 5 ? refund : food, i % 10 === 6 ? `other-${i}` : `bulk-${i}`, date, 100 + i);
  }
  await page.goto('/transactions');
  await card(page, 'Daily').scrollIntoViewIfNeeded();
  await prevMonth(page);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(listRow(page, 'bulk-119')).toBeAttached();
  await (await openSearch(page)).fill('bulk');
  await page.getByRole('radio', { name: /Expense/ }).click();
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await listRow(page, 'bulk-112').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const state = async () => ({
    wallet: await card(page, 'Daily').evaluate((el) => Math.round(el.getBoundingClientRect().left)),
    search: await page.locator('input[type="search"]').inputValue(),
    filter: await scroller(page).locator('[role="radio"][aria-checked="true"]').textContent(),
    rows: await scroller(page).getByText(/^bulk-\w+$/).count(),
    scroll: await scroller(page).evaluate((el) => el.scrollTop),
  });
  const before = await state();
  expect(before).toMatchObject({ search: 'bulk', filter: expect.stringContaining('Expense'), rows: 96 });
  expect(before.scroll).toBeGreaterThan(1000);
  return { state, before };
}

test('T10 Back from a transaction shows the list as it was: wallet, month, search, filter, loaded rows and scroll', async ({ page }) => {
  test.slow();
  const { state, before } = await busyList(page, 't10');
  for (const back of [() => backButton(page).click(), () => page.goBack()]) {
    await listRow(page, 'bulk-112').click();
    await expect(details(page).getByRole('heading', { name: 'bulk-112' })).toBeVisible();
    await slideOver(page);
    await back();
    await expect(details(page)).toHaveCount(0);
    await slideOver(page);
    expect(await state()).toEqual(before);
    await expect(page.getByRole('button', { name: /bulk-112/ })).toBeFocused();
  }
});

test('T11 after a reload on the page, Back shows Transactions', async ({ page }) => {
  await setup(page, 't11');
  await row(page, 'Lunch').click();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await page.reload();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await backButton(page).click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(details(page)).toHaveCount(0);
  await expect(row(page, 'Lunch')).toBeVisible();
});

test('T12 an unknown id shows the not-found text and Back works', async ({ page }) => {
  const { tx } = await setup(page, 't12');
  await page.goto(`/transactions/${tx}`); // opened directly, one that exists
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  for (const id of ['11111111-2222-4333-8444-555555555555', 'not-an-id']) {
    await page.goto(`/transactions/${id}`);
    await expect(page.getByRole('region', { name: 'This transaction no longer exists' })).toBeVisible();
    await expect(details(page).getByRole('button')).toHaveText(['Back']);
    await backButton(page).click();
    await expect(page).toHaveURL(/\/transactions$/);
    await expect(row(page, 'Lunch')).toBeVisible();
  }
});

test('T13 a title edited from that list is there after Back, at the same scroll position, without a skeleton', async ({ page }) => {
  test.slow();
  const { state, before } = await busyList(page, 't13');
  await listRow(page, 'bulk-112').click();
  // From here on: did the list ever show a skeleton, lose rows or move?
  await scroller(page).evaluate((el) => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const [top, rows] = [el.scrollTop, el.querySelectorAll('button').length];
    new MutationObserver(() => {
      if (el.querySelector('[aria-label="Loading"]')) w.seen.push('skeleton');
      if (el.querySelectorAll('button').length !== rows) w.seen.push('rows');
      if (el.scrollTop !== top) w.seen.push('scroll');
    }).observe(el, { subtree: true, childList: true, characterData: true });
  });
  await details(page).getByRole('button', { name: 'Edit' }).click();
  await fillTransaction(editSheet(page), { title: 'bulk-renamed' });
  await saveButton(editSheet(page)).click();
  await expect(details(page).getByRole('heading', { name: 'bulk-renamed' })).toBeVisible();
  await expect(editSheet(page)).toHaveCount(0);
  await backButton(page).click();
  await expect(listRow(page, 'bulk-renamed')).toBeInViewport();
  await slideOver(page);
  expect(await state()).toEqual(before);
  await expect(listRow(page, 'bulk-112')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
});

test('T14 a deleted transaction is gone from the list before the list is refreshed; Forward shows the not-found text', async ({ page }) => {
  const { wallet, food } = await setup(page, 't14');
  await seedTx(page, wallet, food, 'Coffee', thisMonth(2), 1000);
  const tab = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
  await tab('Home').click();
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await tab('Transactions').click();
  await row(page, 'Lunch').click();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await slideOver(page);

  const gets: string[] = [];
  let answer!: () => void;
  const answered = new Promise<void>((r) => { answer = r; });
  await page.route(/\/api\/transactions[/?]/, async (route) => {
    if (route.request().method() === 'GET') {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname !== '/api/transactions' || searchParams.has('page')) gets.push(pathname); // the rest: the wallet cards' totals
      await answered;
    }
    await route.fallback();
  });
  await details(page).getByRole('button', { name: 'Delete transaction' }).click();
  await expect(details(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByRole('main')).toBeFocused(); // the row that had it is gone
  await expect(page.getByRole('main')).toHaveCSS('outline-style', 'none');
  await expect(row(page, 'Coffee')).toBeVisible();
  await expect(row(page, 'Lunch')).toHaveCount(0);
  answer();
  await expect(card(page, 'Daily')).toContainText('₩99,000');
  await expect(row(page, 'Lunch')).toHaveCount(0);
  expect(gets).toEqual(['/api/transactions']); // the list, once; the page did not ask for what it deleted

  await page.goForward();
  await expect(details(page).getByRole('heading', { name: 'This transaction no longer exists' })).toBeVisible();
  await page.goBack();
  await expect(details(page)).toHaveCount(0);
  await page.goBack(); // it went back once: Home is the page before Transactions
  await expect(page).toHaveURL((url) => url.pathname === '/');
});

test('T15 a row on Home opens its page with the keyboard; Back returns to that row', async ({ page }) => {
  await setup(page, 't15');
  await page.goto('/');
  const home = page.getByRole('button', { name: /Lunch/ });
  expect((await home.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await home.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Lunch' })).toBeFocused();
  await slideOver(page);
  await page.keyboard.press('Tab');
  await expect(backButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(details(page)).toHaveCount(0);
  await expect(home).toBeFocused();
});

test('T16 Back on a changed Edit form asks and stays on the page; the next Back leaves it', async ({ page }) => {
  await setup(page, 't16');
  await row(page, 'Lunch').click();
  await details(page).getByRole('button', { name: 'Edit' }).click();
  const title = editSheet(page).getByLabel('Title');
  await title.fill('Typed');
  const question = page.getByRole('alertdialog', { name: 'Discard changes?' });
  await page.goBack();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(title).toHaveValue('Typed');
  await page.goBack();
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(editSheet(page)).toHaveCount(0);
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await expect(page).toHaveURL(/\/transactions\/.+/);

  // Nor does a Back during a save close anything
  await details(page).getByRole('button', { name: 'Edit' }).click();
  await title.fill('Dinner');
  let answer!: () => void;
  const answered = new Promise<void>((r) => { answer = r; });
  await page.route('**/api/transactions/*', async (route) => {
    if (route.request().method() === 'PATCH') await answered;
    await route.fallback();
  });
  // Escape in the very moment "Saving…" appears
  await saveButton(editSheet(page)).evaluate(async (el: HTMLElement) => {
    el.click();
    while (!document.querySelector('[role=dialog]')!.textContent!.includes('Saving…')) await null;
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  await expect(editSheet(page).getByRole('button', { name: 'Saving…' })).toBeVisible();
  await page.goBack();
  await page.waitForTimeout(300);
  await expect(editSheet(page)).toBeVisible();
  await expect(question).toHaveCount(0);
  answer();
  await expect(editSheet(page)).toHaveCount(0);
  await expect(details(page).getByRole('heading', { name: 'Dinner' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(details(page)).toHaveCount(0);
});

test('T17 offline: a row of the list opens; Edit and Delete say that they failed and lose nothing', async ({ page, context }) => {
  const { wallet, tx } = await setup(page, 't17');
  await expect(row(page, 'Lunch')).toBeVisible();
  await context.setOffline(true);
  await row(page, 'Lunch').click();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  const badge = (await page.locator('[data-slot="card"]', { hasText: /^Offline$/ }).boundingBox())!;
  const edit = (await details(page).getByRole('button', { name: 'Edit' }).boundingBox())!;
  expect(badge.x).toBeGreaterThan(page.viewportSize()!.width / 2 + 20); // the pull-to-refresh spinner
  expect(badge.x + badge.width).toBeLessThan(edit.x);
  await details(page).getByRole('button', { name: 'Edit' }).click();
  await expect(editSheet(page).getByText(/Failed to fetch/)).toBeVisible(); // the form needs the wallets and categories
  await page.keyboard.press('Escape');
  await expect(editSheet(page)).toHaveCount(0);
  await details(page).getByRole('button', { name: 'Delete transaction' }).click();
  await expect(page.getByText("Couldn't delete this transaction. Try again.")).toBeVisible();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();

  await api(page, 'patch', `/api/transactions/${tx}`, { description: 'Changed elsewhere' });
  await context.setOffline(false); // the page notices by itself
  await expect(details(page).getByRole('heading', { name: 'Changed elsewhere' })).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(88000);
});

test('T18 a save shows at once although the refresh fails; the next edit and a reload start from it', async ({ page }) => {
  const { wallet } = await setup(page, 't18');
  await row(page, 'Lunch').click();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await slideOver(page);
  await page.route(/\/api\/transactions[/?]/, (route) => (route.request().method() === 'GET' ? route.abort() : route.fallback()));
  const edit = async (values: Parameters<typeof fillTransaction>[1]) => {
    await details(page).getByRole('button', { name: 'Edit' }).click();
    await fillTransaction(editSheet(page), values);
    await saveButton(editSheet(page)).click();
    await expect(editSheet(page)).toHaveCount(0);
  };
  await edit({ amount: '20000' });
  await expect(details(page).getByText('-₩20,000')).toBeVisible();
  await edit({ title: 'Dinner' });
  await expect(details(page).getByRole('heading', { name: 'Dinner' })).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(80000);

  await expect.poll(() => page.evaluate(() => window.history.state.usr.transaction.description)).toBe('Dinner');
  await page.reload();
  await expect(details(page).getByRole('heading', { name: 'Dinner' })).toBeVisible();
  await expect(details(page).getByText('-₩20,000')).toBeVisible();
  await page.goBack(); // no entry was added
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(details(page)).toHaveCount(0);
});

test('T19 a transaction added offline appears after the reconnect, exactly once', async ({ page, context }) => {
  const { wallet } = await setup(page, 't19');
  await expect(row(page, 'Lunch')).toBeVisible();
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
  await context.setOffline(true);
  await saveButton(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Saved offline. It will sync when you are back online.')).toBeVisible();
  await expect(row(page, 'Coffee')).toHaveCount(0);

  const sent: string[] = [];
  page.on('request', (r) => {
    const { pathname, searchParams } = new URL(r.url());
    // The list itself; a wallet card asks for up to 1000
    if (pathname === '/api/transactions' && (r.method() === 'POST' || searchParams.get('limit') === '100')) sent.push(r.method());
  });
  await context.setOffline(false);
  await expect(row(page, 'Coffee')).toBeVisible();
  await expect(card(page, 'Daily')).toContainText('₩87,500');
  await page.waitForTimeout(500);
  await expect(row(page, 'Coffee')).toHaveCount(1);
  expect(sent).toEqual(['POST', 'GET']);
  expect(await walletBalance(page, wallet)).toBe(87500);
});

async function addOffline(page: Page, context: BrowserContext, title: string) {
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { amount: '500', title, category: 'Food' });
  await context.setOffline(true);
  await saveButton(sheet).click();
  await expect(sheet).toHaveCount(0);
}
const queue = (page: Page) => page.evaluate(() => localStorage.getItem('finance-app-pending-changes'));
const isCreate = (r: Request) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/transactions';

test('T20 closing the app while an offline transaction is being sent', async ({ page, context }) => {
  const { wallet } = await setup(page, 't20');
  await addOffline(page, context, 'Coffee');
  const sent: string[] = [];
  page.on('request', (r) => { if (isCreate(r)) sent.push(r.postDataJSON().id); });

  // The server saves it, but the app is closed before the answer arrives
  let saved = () => {};
  const reachedServer = new Promise<void>((r) => { saved = r; });
  await page.route('**/api/transactions', async (route) => {
    if (!isCreate(route.request())) return route.fallback();
    await route.fetch();
    saved();
  });
  await context.setOffline(false);
  await reachedServer;
  expect(await queue(page)).toContain('Coffee');
  await page.unroute('**/api/transactions');
  await page.reload();

  await expect(row(page, 'Coffee')).toBeVisible();
  await expect.poll(() => queue(page)).toBeNull();
  await expect(row(page, 'Coffee')).toHaveCount(1);
  expect(await walletBalance(page, wallet)).toBe(87500);
  expect(sent).toHaveLength(2);
  expect(sent[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(sent[1]).toBe(sent[0]);
});

test('T21 signing out while an offline transaction is being sent', async ({ page, context }) => {
  await setup(page, 't21');
  await addOffline(page, context, 'Coffee');

  let fail = () => {};
  const failed = new Promise<void>((r) => { fail = r; });
  let sent = 0;
  await page.route('**/api/transactions', async (route) => {
    if (!isCreate(route.request())) return route.fallback();
    sent += 1;
    await failed;
    await route.abort();
  });
  await context.setOffline(false);
  await expect.poll(() => sent).toBe(1);
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  fail();
  await page.waitForTimeout(500);
  await expect(page.getByText(/Failed to sync/)).toHaveCount(0);
  expect(await queue(page)).toBeNull();

  await signUp(page, 't21b');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(sent).toBe(1);
});

test('T22 saving again after the answer was lost saves the transaction once', async ({ page }) => {
  const { wallet } = await setup(page, 't22');
  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { amount: '500', title: 'Coffee', category: 'Food' });
  // The server saves it, but the connection drops before the answer arrives
  await page.route('**/api/transactions', async (route) => {
    if (!isCreate(route.request())) return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await saveButton(sheet).click();
  await expect(sheet.getByRole('alert')).toHaveText('Failed to submit transaction');
  await page.unroute('**/api/transactions');
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  await expect(row(page, 'Coffee')).toHaveCount(1);
  expect(await walletBalance(page, wallet)).toBe(87500);
});

test('T24 swiping the compact cards picks the wallet; a long press makes it the main one', async ({ page }) => {
  const { food } = await setup(page, 't24');
  const trip = await seedWallet(page, 'KRW', 5000, 'Trip', false);
  await seedTx(page, trip, food, 'Hotel', thisMonth(2), 700);
  await page.reload();
  await expect(row(page, 'Lunch')).toBeVisible();
  const from = (await card(page, 'Daily').boundingBox())!;
  const y = from.y + from.height / 2;
  // Resting on the next card, the finger still down: nothing changes yet, which on an iPhone would stop the swipe
  const swipe = touchDrag(page, { x: from.x + from.width - 20, y }, { x: from.x + 20, y }, { hold: 700 });
  await expect.poll(async () => (await card(page, 'Trip').boundingBox())!.x).toBeLessThan(150);
  await page.waitForTimeout(300);
  await expect(row(page, 'Lunch')).toBeVisible();
  await swipe;
  await expect(row(page, 'Hotel')).toBeVisible();
  await expect(card(page, 'Trip')).toContainText('₩4,300');
  await expect(card(page, 'Trip').getByText('Main')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Manage / })).toHaveCount(0);

  await expect.poll(async () => Math.round((await card(page, 'Trip').boundingBox())!.x)).toBeLessThan(60); // the swipe has settled
  const to = (await card(page, 'Trip').boundingBox())!;
  const point = { x: to.x + 60, y: to.y + 30 };
  await touchDrag(page, point, point, { hold: 700 });
  await expect(card(page, 'Trip').getByText('Main')).toBeVisible();
  await expect(card(page, 'Daily').getByText('Main')).toHaveCount(0);
});

test('T25 on a narrow screen a long name shortens and a long balance is complete', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, 't25');
  const id = await seedWallet(page, 'KRW', 999999999999, 'Savings for the house and the garden');
  await page.goto('/transactions');
  const wallet = card(page, 'Savings for the house and the garden');
  const balance = wallet.getByText('₩999,999,999,999', { exact: true });
  await expect(balance).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {})); // the fallback font is wider
  const [box, shown] = [(await wallet.boundingBox())!, (await balance.boundingBox())!];
  expect(shown.x + shown.width).toBeLessThanOrEqual(box.x + box.width - 15); // inside the padding
  expect(await balance.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const name = (await wallet.getByRole('heading').boundingBox())!;
  expect(name.x + name.width).toBeLessThanOrEqual(shown.x);

  // With an everyday balance some of the name is left; the "Main" tag gives way first
  await api(page, 'patch', `/api/wallets/${id}`, { balance: 7208500 });
  await page.reload();
  await expect(wallet).toContainText('₩7,208,500');
  expect((await wallet.getByRole('heading').boundingBox())!.width).toBeGreaterThanOrEqual(44);
});

test('T26 a day header stays at the top while its day scrolls, hides the rows under it, and the next one replaces it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 400 }); // each day is longer than the screen
  const { wallet, food } = await setup(page, 't26');
  for (let i = 0; i < 12; i++) await seedTx(page, wallet, food, `row-${i}`, thisMonth(i < 6 ? 2 : 1, 8 + (i % 6)), 100);
  await page.reload();
  const header = (day: number) => page.getByRole('heading', { level: 2 }).filter({ hasText: new RegExp(`(^|\\D)${day} `) }).locator('..');
  await expect(header(2)).toContainText('-₩600');
  const top = async (day: number) => Math.round((await header(day).boundingBox())!.y - (await scroller(page).boundingBox())!.y);
  const scrollTo = (day: number, past: number) =>
    header(day).evaluate((el, by) => { const s = el.closest('[data-testid=app-scroll]')!; s.scrollTop += el.parentElement!.getBoundingClientRect().top - s.getBoundingClientRect().top + by; }, past);

  for (const day of [2, 1]) {
    await scrollTo(day, 100);
    expect(await top(day)).toBe(0);
    // Nothing shows through or beside it, over its whole height and width
    const covered = await header(day).evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      const points = [1, innerWidth / 2, innerWidth - 2].flatMap((x) => [1, height / 2, height - 1].map((y) => [x, top + y]));
      return points.every(([x, y]) => el.contains(document.elementFromPoint(x, y))) && getComputedStyle(el).backgroundColor;
    });
    expect(covered).toMatch(/^(rgb\(|oklch\([^/]*\)$|color\([^/]*\)$)/); // an opaque colour
  }
  expect(await top(2)).toBeLessThan(0);
});

test('T27 Back from a search result shows the field, its text and the results', async ({ page }) => {
  await setup(page, 't27');
  await (await openSearch(page)).fill('lun');
  await row(page, 'Lunch').click();
  await expect(details(page).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  await backButton(page).click();
  await expect(details(page)).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Search this month' })).toHaveValue('lun');
  await expect(row(page, 'Lunch')).toBeVisible();
  await page.getByRole('button', { name: 'Close search' }).click();
  await expect(page.getByText(monthLabel(0))).toBeVisible();
});

test('T28 a search that matches only a row not loaded yet offers Load more, which finds it', async ({ page }) => {
  const { wallet, food } = await setup(page, 't28');
  await seedTx(page, wallet, food, 'needle', thisMonth(1, 0), 100);
  await Promise.all(Array.from({ length: 100 }, (_, i) => seedTx(page, wallet, food, `hay-${i}`, thisMonth(2, 0, 1 + (i % 59)), 1)));
  await page.reload();
  await expect(page.getByRole('radio', { name: 'All 100' })).toBeVisible();
  await (await openSearch(page)).fill('needle');
  await expect(page.getByText('Nothing matches.')).toBeVisible();
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(row(page, 'needle')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

test('T29 an Undo whose answer is lost can be tried again, and saves one transaction', async ({ page }) => {
  const { wallet } = await setup(page, 't29');
  await deleteLunch(page);
  await page.route('**/api/transactions', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fetch(); // saved
    await route.abort();
  }, { times: 1 });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText("Couldn't restore")).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(88000);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Restored')).toBeVisible();
  await expect(row(page, 'Lunch')).toHaveCount(1);
  expect(await walletBalance(page, wallet)).toBe(88000);
});

test('T30 Undo without a connection says so, stays, and works once connected', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const { wallet } = await setup(page, 't30');
  await deleteLunch(page);
  await expect(page.locator('[data-sonner-toaster]')).toHaveAttribute('data-sonner-theme', 'dark');
  await context.setOffline(true);
  await expect(page.getByText(/^You're offline/)).toBeVisible(); // a newer message must not cover Undo
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('No connection to the server')).toBeVisible();
  await page.waitForTimeout(6500); // longer than a message usually stays
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Restored')).toBeVisible();
  await expect(row(page, 'Lunch')).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(88000);
});
