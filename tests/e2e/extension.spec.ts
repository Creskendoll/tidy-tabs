import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { WindowGroupSnapshot } from '../../src/shared/messages';

const DIST_PATH = resolve(process.cwd(), 'dist');

const SAMPLE_PAGES: Record<string, string> = {
  'https://github.com/org/repo': 'Repository',
  'https://stackoverflow.com/questions/1': 'Programming question',
  'https://gitlab.com/team/app': 'Repository',
  'https://www.bbc.com/news/world': 'Breaking headlines',
  'https://www.cnn.com/story': 'World news',
};

interface BackgroundResponseShape<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

let context: BrowserContext;
let userDataDir: string;
let extensionId: string;

async function sendMessage<T>(page: Page, request: unknown): Promise<BackgroundResponseShape<T>> {
  return page.evaluate(async (payload) => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    return api.runtime.sendMessage(payload);
  }, request) as Promise<BackgroundResponseShape<T>>;
}

async function openSampleTabs(page: Page, urls: string[]): Promise<number> {
  const windowId = await page.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const current = await api.windows.getCurrent();
    return current.id ?? 1;
  });
  for (const url of urls) {
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
  }
  return windowId;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  userDataDir = await mkdtemp(resolve(tmpdir(), 'tidy-tabs-e2e-'));
  context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1200, height: 900 },
    args: [
      '--headless=new',
      `--disable-extensions-except=${DIST_PATH}`,
      `--load-extension=${DIST_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  await context.route(/^https?:\/\//, async (route) => {
    const url = route.request().url();
    const title = SAMPLE_PAGES[url] ?? 'Sample page';
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`,
    });
  });

  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  }
  extensionId = new URL(serviceWorker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (userDataDir) await rm(userDataDir, { recursive: true, force: true });
});

test('popup renders and quick controls work', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 340, height: 640 });
  await page.goto(`chrome-extension://${extensionId}/src/popup/index.html`);

  await expect(page.getByRole('heading', { name: 'Tidy Tabs' })).toBeVisible();
  await expect(page.getByText('Subdirectory', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeEnabled();

  const masterToggle = page.getByLabel('Master enabled');
  await expect(masterToggle).toBeChecked();
  await masterToggle.click();
  await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeDisabled();

  await masterToggle.click();
  await expect(page.getByText('Enabled', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).toBeEnabled();

  await page.getByRole('button', { name: 'Group Tabs Now' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Advanced Settings' })).toBeEnabled();
  await page.close();
});

test('options renders all sections and updates theme and locale live', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);

  for (const id of ['strategy', 'naming', 'domains', 'grouped-tabs', 'local-ai', 'preferences']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Configure in Chrome' })).toBeVisible();

  await page.locator('#preference-theme').selectOption('playful');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cupcake');

  await page.locator('#preference-locale').selectOption('de');
  await expect(page.getByRole('heading', { name: 'Tidy Tabs Einstellungen' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Strategie & Parameter' }).first()).toBeVisible();

  await page.locator('#preference-locale').selectOption('en-US');
  await page.locator('#preference-theme').selectOption('system');
  await expect(page.getByRole('heading', { name: 'Tidy Tabs Settings' })).toBeVisible();

  await page.close();
});

test('groups sample tabs via the background message router', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expect(page.locator('#grouped-tabs')).toBeVisible();

  const update = await sendMessage(page, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      strategy: 'category',
      minTabsPerGroup: 2,
      locale: 'en-US',
      theme: 'light',
      domainOverridesEnabled: false,
      domainRules: [],
    },
  });
  expect(update.ok).toBe(true);

  const windowId = await openSampleTabs(page, Object.keys(SAMPLE_PAGES));
  const result = await sendMessage<{
    windowId: number;
    groupCount: number;
    groupedTabCount: number;
  }>(page, { type: 'GROUP_NOW', windowId });
  expect(result).toMatchObject({
    ok: true,
    data: { groupCount: 2, groupedTabCount: 5 },
  });

  await page.reload();
  await expect(page.locator('#grouped-tabs')).toBeVisible();
  await expect
    .poll(async () =>
      page
        .locator('#grouped-tabs input[aria-label="Group title"]')
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLInputElement).value).sort(),
        ),
    )
    .toEqual(['Development', 'News']);

  const snapshot = await sendMessage<WindowGroupSnapshot>(page, {
    type: 'GET_WINDOW_SNAPSHOT',
    windowId,
  });
  expect(snapshot.ok).toBe(true);
  const groups = snapshot.data?.groups ?? [];
  expect(groups.map((group) => group.title).sort()).toEqual(['Development', 'News']);
  expect(groups.every((group) => group.managedByTidyTabs)).toBe(true);
  expect(groups.reduce((total, group) => total + group.tabs.length, 0)).toBe(5);
  await page.close();
});
