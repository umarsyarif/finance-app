import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkForAppUpdate } from '@/lib/app-update';
import { openSheetEntry } from '@/lib/sheet-history';

const worker = new EventTarget();
const reload = vi.fn();

beforeEach(async () => {
  reload.mockClear();
  const registration = { update: async () => {}, installing: {}, waiting: null };
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: Object.assign(worker, { getRegistration: async () => registration }) });
  await checkForAppUpdate();
});
afterEach(() => { vi.unstubAllGlobals(); });

const installed = () => {
  vi.stubGlobal('window', { location: { reload } }); // jsdom's own reload cannot be replaced
  worker.dispatchEvent(new Event('controllerchange'));
  vi.stubGlobal('window', globalThis);
};

it('an update found by a pull reloads the app once it is installed', () => {
  installed();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('not while a sheet is open: what is typed there would be lost', async () => {
  const release = openSheetEntry(() => false, () => {});
  installed();
  expect(reload).not.toHaveBeenCalled();
  release();
  await vi.waitFor(() => expect(window.history.state?.sheet).toBeUndefined());
});
