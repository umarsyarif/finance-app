import { type Locator, type Page } from '@playwright/test';
import { test, expect, signUp, seedWallet, seedCategory, seedTx, thisMonth, row, pushedPage, saveButton, touchDrag } from './helpers';

// What iOS 26 does at times after text was edited: a tap still sends mousedown and mouseup, but no click
const loseClicks = (page: Page) => page.addInitScript(() => {
  window.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
});

// Taps by position do not wait for the sheet to stop moving
const settle = (sheet: Locator) => sheet.getByRole('button', { name: 'Close' }).tap({ trial: true });

test('MC1 when iOS stops sending clicks, a changed transaction can still be discarded and saved', async ({ page }) => {
  await loseClicks(page);
  await signUp(page, 'mc1');
  const wallet = await seedWallet(page);
  await seedTx(page, wallet, await seedCategory(page, 'EXPENSE', 'Food'), 'Lunch', thisMonth(1));
  await page.goto('/transactions');
  await row(page, 'Lunch').tap();
  const edit = pushedPage(page).getByRole('button', { name: 'Edit' });
  const sheet = page.getByRole('dialog', { name: 'Edit transaction' });
  await edit.tap();
  await sheet.getByLabel('Title').fill('Typed');

  await settle(sheet);
  // Outside the sheet, which asks; then the question's own button
  await page.touchscreen.tap(200, 20);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).tap();
  await expect(sheet).toHaveCount(0);

  await edit.tap();
  await sheet.getByLabel('Title').fill('Dinner');
  await saveButton(sheet).tap();
  await expect(sheet).toHaveCount(0);
  await expect(pushedPage(page).getByRole('heading', { name: 'Dinner' })).toBeVisible();
});

test('MC2 when iOS stops sending clicks, a tap that only closes a list still presses nothing under it', async ({ page }) => {
  await loseClicks(page);
  await signUp(page, 'mc2');
  await seedWallet(page, 'KRW', 1000, 'Cash');
  await seedWallet(page, 'KRW', 1000, 'Card', false);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add transaction' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  const list = sheet.getByRole('combobox', { name: 'Wallet' });
  await settle(sheet);
  const close = (await sheet.getByRole('button', { name: 'Close' }).boundingBox())!;
  // A finger rests a moment, and by then the list has gone
  const at = { x: close.x + close.width / 2, y: close.y + close.height / 2 };
  const press = () => touchDrag(page, at, at, { ms: 0, hold: 250 });
  await list.tap();
  await page.getByRole('option', { name: 'Card' }).tap();
  await expect(list).toHaveText(/Card/);

  await list.tap();
  await expect(page.getByRole('listbox')).toBeVisible();
  await press();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.waitForTimeout(500);
  const question = page.getByRole('alertdialog', { name: 'Discard changes?' });
  await expect(question).toHaveCount(0);
  await press();
  await expect(question).toBeVisible();
});
