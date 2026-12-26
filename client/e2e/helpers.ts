import { test as base, expect, type Page, type Request } from '@playwright/test';

export const API = 'http://localhost:8010';
export const PASSWORD = 'password123';
let ipSeed = 0;

// Every scenario also fails on an uncaught error in the page
export const test = base.extend<{ noPageErrors: void; humanPace: void }>({
  // A new page ignores clicks for its first 300ms (double taps), and Playwright is faster than that. This makes
  // locator actions, and also auto-waiting expects, wait it out. So a state that is gone within 300ms of a
  // navigation cannot be seen with an expect: use a MutationObserver or page.evaluate. page.touchscreen does not
  // wait, for scenarios that need a real double tap.
  humanPace: [
    async ({ page }, use) => {
      await page.addLocatorHandler(page.locator('html[data-tap-guard]'), async () => {});
      await use();
    },
    { auto: true },
  ],
  noPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await use();
      expect(errors, 'uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

// Distinct client IP per call so the auth rate limiter (10 / 15 min) doesn't trip
export const freshIp = () => ({ 'X-Forwarded-For': `10.${++ipSeed % 250}.${Date.now() % 250}.1` });

export const uniqueEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;

export async function signUp(page: Page, tag: string, name = tag) {
  const email = uniqueEmail(tag);
  const res = await page.request.post(`${API}/api/auth/register`, {
    data: { name, email, password: PASSWORD, passwordConfirm: PASSWORD },
    headers: freshIp(),
  });
  expect(res.status()).toBe(201);
  return email;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed API JSON in tests
export async function api<T = any>(page: Page, method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, data?: object): Promise<T> {
  const res = await page.request[method](`${API}${path}`, { data });
  expect(res.ok(), `${method.toUpperCase()} ${path} -> ${res.status()}`).toBeTruthy();
  return res.status() === 204 ? (undefined as T) : res.json();
}

export async function seedWallet(page: Page, currency = 'KRW', balance = 100000, name = `Main ${currency}`, main = true) {
  const { data } = await api(page, 'post', '/api/wallets', { name, currency, balance });
  if (main) await api(page, 'put', `/api/wallets/${data.wallet.id}/main`);
  return data.wallet.id as string;
}

export async function seedCategory(page: Page, type: 'INCOME' | 'EXPENSE', name = `Cat ${type}`) {
  const { data } = await api(page, 'post', '/api/categories', { name, type });
  return data.category.id as string;
}

export async function seedTx(page: Page, walletId: string, categoryId: string, description: string, date: string, amount = 1000) {
  const { data } = await api(page, 'post', '/api/transactions', { walletId, categoryId, amount, description, date });
  return data.transaction.id as string;
}

export async function txCount(page: Page, walletId: string) {
  const { data } = await api(page, 'get', `/api/transactions?walletId=${walletId}&limit=1000`);
  return data.pagination.total as number;
}

export async function walletBalance(page: Page, walletId: string) {
  const { data } = await api(page, 'get', `/api/wallets/${walletId}`);
  return data.wallet.balance as number;
}

export const prevMonth = (page: Page) => page.getByRole('button', { name: 'Previous month' }).first().click();
export const nextMonth = (page: Page) => page.getByRole('button', { name: 'Next month' }).first().click();

export async function logOutViaUi(page: Page) {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
}

// A wallet card (article) or category row, found by its accessible name
export const card = (page: Page, name: string) => page.getByLabel(name, { exact: true });

// Rows in the page (sheets and dialogs render in a portal outside #root)
export const row = (page: Page, text: string) => page.locator('#root').getByText(text, { exact: true });

// The page over the tab page (a transaction, Wallets, ...). What it covers stays in the DOM: rows there need `listRow`
export const pushedPage = (page: Page) => page.getByTestId('pushed-page');
export const listRow = (page: Page, text: string) => page.getByTestId('app-scroll').getByText(text, { exact: true });
export const backButton = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });

// The search field of Transactions, which hides behind an icon
export async function openSearch(page: Page) {
  await page.getByRole('button', { name: 'Search this month' }).click();
  const field = page.getByRole('searchbox', { name: 'Search this month' });
  await expect(field).toBeFocused();
  return field;
}

// The global Add sheet opened from the bottom bar
export async function openAddSheet(page: Page) {
  await page.getByRole('button', { name: 'Add transaction' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function fillTransaction(
  sheet: ReturnType<Page['getByRole']>,
  { type, title, amount, category }: { type?: 'Income' | 'Expense'; title?: string; amount?: string; category?: string }
) {
  if (type) await sheet.getByRole('button', { name: type, exact: true }).click();
  if (amount !== undefined) await sheet.getByLabel('Amount').fill(amount);
  if (title !== undefined) await sheet.getByLabel('Title').fill(title);
  if (category) await sheet.getByRole('group', { name: 'Category' }).getByRole('button', { name: category, exact: true }).click();
}

export const saveButton = (sheet: ReturnType<Page['getByRole']>) => sheet.getByRole('button', { name: /^Save (expense|income|changes)$/ });

// A local date-time this month, as an ISO instant
export function thisMonth(day: number, hour = 12, minute = 0) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), day, hour, minute).toISOString();
}

// "November 2026" for this month (offset 0), last month (-1), …: the month switcher's label
export function monthLabel(offset = 0) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// Mocked portfolio: the real GET /api/assets calls the internet (exchange rates, Binance)
export type H = { assetClass: string; symbol: string; quantity: number; unit: string | null; value: number | null; cost: number | null; gain: number | null; gainPct: number | null; source: string };
export const gold = (grams: number, value: number): H => ({ assetClass: 'GOLD', symbol: 'XAU', quantity: grams, unit: 'g', value, cost: null, gain: null, gainPct: null, source: 'manual' });
export const btc: H = { assetClass: 'CRYPTO', symbol: 'BTC', quantity: 0.5, unit: null, value: 3000000, cost: null, gain: null, gainPct: null, source: 'binance' };
export const portfolio = (currency: string, holdings: H[], connected = false) => ({
  currency,
  total: { value: holdings.reduce((s, h) => s + (h.value ?? 0), 0), cost: null, gain: null, gainPct: null },
  holdings,
  sources: { binance: { connected, lastSyncedAt: connected ? new Date().toISOString() : null, error: null } },
  stale: false,
});

// Serves the current `state.body` for GET /api/assets only (not /api/assets/lots...) and records each request
export async function mockPortfolio(page: Page, state: { body: (currency: string) => unknown }) {
  const gets: Request[] = [];
  await page.route((url) => url.pathname === '/api/assets', (route) => {
    gets.push(route.request());
    const currency = new URL(route.request().url()).searchParams.get('currency') ?? 'KRW';
    return route.fulfill({ json: { status: 'success', data: state.body(currency) } });
  });
  return gets;
}

// A vertical touch drag (the app's own pull-to-refresh gesture)
export async function pullDown(page: Page, distance = 220) {
  await page.evaluate(async (d) => {
    const at = (y: number) => [new Touch({ identifier: 1, target: document.body, clientX: 180, clientY: y })];
    const fire = (type: string, y: number) =>
      window.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : at(y), bubbles: true }));
    fire('touchstart', 100);
    for (let y = 120; y <= 100 + d; y += 20) fire('touchmove', y);
    fire('touchend', 100 + d);
  }, distance);
}

// What the service worker (public/push-sw.js) sends when a notification is tapped. Tests run without the worker.
export const tapReminder = (page: Page, url: string) =>
  page.evaluate((link) => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open-url', url: link } })); }, url);

type Point = { x: number; y: number };
// One finger, as the browser itself sees it: it also scrolls, unless the page prevents that.
// `ms`: how long the movement takes; `hold`: how long the finger then rests before it is lifted.
// Sending an event waits for the page, so a quick drag really takes longer. Each event therefore carries the time it
// was planned for, and the page sees the speed that was asked for.
export async function touchDrag(page: Page, from: Point, to: Point, { ms = 200, hold = 0 }: { ms?: number; hold?: number } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const start = Date.now();
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[], at: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points, timestamp: (start + at) / 1000 });
  const steps = Math.max(3, Math.round(ms / 16));
  await touch('touchStart', [from], 0);
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(ms / steps);
    await touch('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }], (ms * i) / steps);
  }
  await page.waitForTimeout(hold);
  await touch('touchEnd', [], ms + hold);
  await cdp.detach();
}
