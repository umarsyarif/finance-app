// Scenarios D1–D13 (see SCENARIOS.md)
import { type Page } from '@playwright/test';
import {
  test, expect, signUp, api, seedWallet, seedCategory, seedTx, txCount, walletBalance, thisMonth,
  card, row, openAddSheet, fillTransaction, saveButton, mockPortfolio, portfolio,
} from './helpers';

// The wallet card currently selected on Transactions
const selectedWallet = (page: Page) => page.locator('article[aria-current="true"] h3');

test('D1 add income raises balance and income, shows in Latest', async ({ page }) => {
  await signUp(page, 'd1');
  const wallet = await seedWallet(page, 'KRW', 100000);
  await seedCategory(page, 'INCOME', 'Salary');
  await page.goto('/');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { type: 'Income', title: 'Paycheck', amount: '50000', category: 'Salary' });
  await saveButton(sheet).click();

  await expect(page.getByText('₩150,000').first()).toBeVisible();
  await expect(page.getByText('+₩50,000').first()).toBeVisible();
  await expect(row(page, 'Paycheck')).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(150000);
});

test('D2 add expense lowers balance and raises expense, shows in Latest', async ({ page }) => {
  await signUp(page, 'd2');
  const wallet = await seedWallet(page, 'KRW', 100000);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Bibimbap', amount: '12000', category: 'Food' });
  await saveButton(sheet).click();

  await expect(page.getByText('₩88,000').first()).toBeVisible();
  await expect(page.getByText('-₩12,000').first()).toBeVisible();
  await expect(row(page, 'Bibimbap')).toBeVisible();
  expect(await walletBalance(page, wallet)).toBe(88000);
});

test('D3 sheet validates title and amount', async ({ page }) => {
  await signUp(page, 'd3');
  const wallet = await seedWallet(page);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');

  const sheet = await openAddSheet(page);
  const title = sheet.getByPlaceholder('What was it for?');
  const amount = sheet.getByLabel('Amount');
  const isValid = (l: typeof amount) => l.evaluate((el: HTMLInputElement) => el.checkValidity());

  await saveButton(sheet).click();
  expect(await isValid(amount)).toBe(false); // browser blocks the empty amount

  await amount.pressSequentially('-5');
  await expect(amount).toHaveValue('5'); // only digits

  await fillTransaction(sheet, { amount: '10' });
  expect(await isValid(title)).toBe(false); // empty title still blocks

  await fillTransaction(sheet, { title: 'Zero', amount: '0', category: 'Food' });
  await saveButton(sheet).click();
  await expect(sheet.getByText('Valid amount is required')).toBeVisible();

  expect(await txCount(page, wallet)).toBe(0);
});

test('D4 amount above the server cap shows the server message', async ({ page }) => {
  await signUp(page, 'd4');
  const wallet = await seedWallet(page);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Yacht', amount: '10000000000000', category: 'Food' });
  await saveButton(sheet).click();

  await expect(sheet.getByText('Amount is too large')).toBeVisible();
  expect(await txCount(page, wallet)).toBe(0);
});

test('D5 a category created inline is selected and used', async ({ page }) => {
  await signUp(page, 'd5');
  const wallet = await seedWallet(page);
  await page.goto('/');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'Chips', amount: '3000' });
  await sheet.getByRole('button', { name: 'New' }).click();
  await sheet.getByLabel('New category name').fill('Snacks');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(sheet.getByRole('button', { name: 'Snacks' })).toHaveAttribute('aria-pressed', 'true');
  await saveButton(sheet).click();
  await expect(row(page, 'Chips')).toBeVisible();

  const { data } = await api(page, 'get', `/api/transactions?walletId=${wallet}`);
  expect(data.transactions[0].category.name).toBe('Snacks');
});

test('D6 swiping to another wallet on Transactions switches its list', async ({ page }) => {
  await signUp(page, 'd6');
  const alpha = await seedWallet(page, 'KRW', 1000, 'Alpha');
  const beta = await seedWallet(page, 'KRW', 2000, 'Beta', false);
  const cat = await seedCategory(page, 'EXPENSE');
  await seedTx(page, alpha, cat, 'alpha-row', thisMonth(2));
  await seedTx(page, beta, cat, 'beta-row', thisMonth(2));
  await page.goto('/transactions');
  await expect(selectedWallet(page)).toHaveText('Alpha');
  await expect(row(page, 'alpha-row')).toBeVisible();

  await card(page, 'Beta').scrollIntoViewIfNeeded();

  await expect(selectedWallet(page)).toHaveText('Beta');
  await expect(row(page, 'beta-row')).toBeVisible();
  await expect(row(page, 'alpha-row')).toBeHidden();
});

test('D7 adding from the 2nd wallet on Transactions saves there and stays on it', async ({ page }) => {
  await signUp(page, 'd7');
  const alpha = await seedWallet(page, 'KRW', 1000, 'Alpha');
  const beta = await seedWallet(page, 'KRW', 2000, 'Beta', false);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/transactions');
  await card(page, 'Beta').scrollIntoViewIfNeeded();
  await expect(selectedWallet(page)).toHaveText('Beta');

  const sheet = await openAddSheet(page);
  await fillTransaction(sheet, { title: 'beta-spend', amount: '500', category: 'Food' });
  await saveButton(sheet).click();

  await expect.poll(() => txCount(page, beta)).toBe(1);
  expect(await txCount(page, alpha)).toBe(0);
  await expect(selectedWallet(page)).toHaveText('Beta');
  await expect(row(page, 'beta-spend')).toBeVisible();
});

test('D8 long-pressing a wallet card makes it Main', async ({ page }) => {
  await signUp(page, 'd8');
  await seedWallet(page, 'KRW', 1000, 'Alpha');
  const beta = await seedWallet(page, 'KRW', 2000, 'Beta', false);
  await page.goto('/transactions');
  const betaCard = card(page, 'Beta');
  await betaCard.scrollIntoViewIfNeeded();

  await betaCard.dispatchEvent('pointerdown');
  await page.waitForTimeout(700);
  await betaCard.dispatchEvent('pointerup');

  await expect.poll(async () => (await api(page, 'get', `/api/wallets/${beta}`)).data.wallet.isMain).toBe(true);
  await page.reload();
  await expect(selectedWallet(page)).toHaveText('Beta');
  await expect(card(page, 'Beta').getByText('Main', { exact: true })).toBeVisible();
});

test('D9 "See all transactions" opens the Transactions page', async ({ page }) => {
  await signUp(page, 'd9');
  await seedWallet(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'See all transactions' }).click();
  await expect(page).toHaveURL(/\/transactions$/);
});

test('D10 bottom navigation opens each page', async ({ page }) => {
  await signUp(page, 'd10');
  await seedWallet(page);
  await mockPortfolio(page, { body: (c) => portfolio(c, []) });
  await page.goto('/');
  const nav = (label: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label });

  await nav('Transactions').click();
  await expect(page).toHaveURL(/\/transactions$/);
  await nav('Assets').click();
  await expect(page).toHaveURL(/\/portfolio$/);
  await expect(page.getByRole('heading', { name: 'Assets' })).toBeVisible();
  await nav('Profile').click();
  await expect(page).toHaveURL(/\/profile$/);
  await nav('Home').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});

test('D11 each currency keeps its own Main wallet', async ({ page }) => {
  await signUp(page, 'd11');
  const won = await seedWallet(page, 'KRW', 1000, 'Won');
  await seedWallet(page, 'IDR', 1000, 'Jago');
  const pocket = await seedWallet(page, 'IDR', 2000, 'Pocket', false);
  await page.goto('/transactions');
  const pocketCard = card(page, 'Pocket');
  await pocketCard.scrollIntoViewIfNeeded();

  await pocketCard.dispatchEvent('pointerdown');
  await page.waitForTimeout(700);
  await pocketCard.dispatchEvent('pointerup');

  await expect.poll(async () => (await api(page, 'get', `/api/wallets/${pocket}`)).data.wallet.isMain).toBe(true);
  expect((await api(page, 'get', `/api/wallets/${won}`)).data.wallet.isMain).toBe(true);
  await page.reload();
  await expect(card(page, 'Won').getByText('Main', { exact: true })).toBeVisible();
  await expect(card(page, 'Pocket').getByText('Main', { exact: true })).toBeVisible();
  await expect(card(page, 'Jago').getByText('Main', { exact: true })).toHaveCount(0);
});

test('D12 an amount shows separators while typing and is saved as typed', async ({ page }) => {
  await signUp(page, 'd12');
  const wallet = await seedWallet(page, 'KRW', 100000);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');
  const sheet = await openAddSheet(page);
  const amount = sheet.getByLabel('Amount');
  await amount.pressSequentially('48500');
  await expect(amount).toHaveValue('48,500');
  // Behind the comma: the 8 goes, and typing continues in its place
  await amount.evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 3));
  await page.keyboard.press('Backspace');
  await expect(amount).toHaveValue('4,500');
  await page.keyboard.type('89');
  await expect(amount).toHaveValue('489,500');
  await page.keyboard.press('Backspace');
  await expect(amount).toHaveValue('48,500');
  await fillTransaction(sheet, { title: 'Emart', category: 'Food' });
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  expect(await walletBalance(page, wallet)).toBe(51500);
});

test('D13 Add opens with the cursor in the amount', async ({ page }) => {
  await signUp(page, 'd13');
  await seedWallet(page);
  await seedCategory(page, 'EXPENSE', 'Food');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Add transaction' })).toBeVisible();
  // During the tap itself: an iPhone opens the keyboard for nothing later, such as data that has just loaded
  expect(await page.getByRole('button', { name: 'Add transaction' }).evaluate((el: HTMLElement) => { el.focus(); el.click(); return document.activeElement?.id; })).toBe('amount');
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await expect(sheet.getByRole('button', { name: 'Food' })).toBeVisible();
  await expect(sheet.getByLabel('Amount')).toBeFocused();
  await page.keyboard.type('700');
  await expect(sheet.getByLabel('Amount')).toHaveValue('700');
  await sheet.getByLabel('Amount').fill('');
  await sheet.getByRole('button', { name: 'Close' }).click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add transaction' })).toBeFocused();
});
