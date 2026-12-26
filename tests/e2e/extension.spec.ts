import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { ShortcutInfo, WindowGroupSnapshot } from '../../src/shared/messages';
import type { ExtensionSettings } from '../../src/shared/types';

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
  await expect(page.getByText('Current window', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeEnabled();

  const subdirectoryButton = page.getByRole('button', { name: 'Subdirectory', exact: true });
  const domainButton = page.getByRole('button', { name: 'Base Domain', exact: true });
  const categoryButton = page.getByRole('button', { name: 'Site Category', exact: true });

  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'true');
  await domainButton.click();
  await expect(domainButton).toHaveAttribute('aria-pressed', 'true');
  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'false');
  await categoryButton.click();
  await expect(categoryButton).toHaveAttribute('aria-pressed', 'true');
  await expect(domainButton).toHaveAttribute('aria-pressed', 'false');
  await subdirectoryButton.click();
  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'true');
  await expect(categoryButton).toHaveAttribute('aria-pressed', 'false');

  const shortcutsResponse = await sendMessage<ShortcutInfo[]>(page, { type: 'GET_SHORTCUTS' });
  expect(shortcutsResponse.ok).toBe(true);
  const shortcuts = shortcutsResponse.data ?? [];
  const visibleShortcuts = shortcuts.filter((shortcut) => !shortcut.name.startsWith('_'));
  const internalShortcuts = shortcuts.filter((shortcut) => shortcut.name.startsWith('_'));
  expect(visibleShortcuts.length).toBeGreaterThan(0);

  const shortcutsSection = page.getByRole('heading', { name: 'Keyboard Shortcuts' }).locator('..');
  await expect(shortcutsSection.locator('li')).toHaveCount(visibleShortcuts.length);
  await expect(page.getByText('Group tabs in the current window now')).toBeVisible();
  await expect(page.getByText('Toggle automatic tab grouping')).toBeVisible();
  for (const shortcut of internalShortcuts) {
    await expect(shortcutsSection).not.toContainText(shortcut.name);
  }

  const masterToggle = page.getByLabel('Master enabled');
  await expect(masterToggle).toBeChecked();
  await masterToggle.click();
  await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeDisabled();

  await masterToggle.click();
  await expect(page.getByText('Enabled', { exact: true })).toBeVisible();
  const autoGroupingToggle = page.getByLabel('Auto-grouping');
  await expect(autoGroupingToggle).toBeEnabled();
  await expect(autoGroupingToggle).not.toBeChecked();
  await expect(page.getByText('OFF', { exact: true })).toBeVisible();

  await autoGroupingToggle.click();
  await expect(autoGroupingToggle).toBeChecked();
  await expect(page.getByText('ON', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tidy Tabs' })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).toBeChecked();
  await expect(page.getByText('ON', { exact: true })).toBeVisible();

  await page.getByLabel('Auto-grouping').click();
  await expect(page.getByLabel('Auto-grouping')).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tidy Tabs' })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).not.toBeChecked();
  await expect(page.getByText('OFF', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Group Tabs Now' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Advanced Settings' })).toBeEnabled();
  await page.close();
});

test('options renders sticky header, strategy-scoped sections, and live theme and locale updates', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);

  const header = page.locator('header');
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS('position', 'sticky');
  const logo = header.locator('img');
  await expect(logo).toHaveAttribute('src', /icons\/icon\.svg$/);
  await expect(logo).toBeVisible();
  await expect(page.getByText('Options', { exact: true })).toHaveCount(0);

  const strategyGroup = header.getByRole('group', { name: 'Strategy & Parameters' });
  const subdirectoryCard = strategyGroup.getByRole('button', {
    name: 'Subdirectory',
    exact: true,
  });
  const domainCard = strategyGroup.getByRole('button', { name: 'Base Domain', exact: true });
  const categoryCard = strategyGroup.getByRole('button', { name: 'Site Category', exact: true });
  const iconMarkups = new Set<string>();
  for (const card of [subdirectoryCard, domainCard, categoryCard]) {
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/cursor-pointer/);
    await expect(card).toHaveClass(/flex-row/);
    await expect(card).toHaveClass(/text-center/);
    await expect(card).toHaveCSS('flex-direction', 'row');
    await expect(card).toHaveCSS('justify-content', 'center');
    const icon = card.locator('svg[aria-hidden="true"]');
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveClass(/h-4 w-4 shrink-0/);
    await expect(icon).toHaveAttribute('stroke', 'currentColor');
    iconMarkups.add(await icon.innerHTML());
  }
  expect(iconMarkups.size).toBe(3);
  await expect(subdirectoryCard).toHaveAttribute('aria-pressed', 'true');

  for (const id of ['strategy', 'naming', 'grouped-tabs', 'preferences']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toBeVisible();
  await expect(page.locator('#naming-template-domain')).toHaveCount(0);
  await expect(page.locator('#naming-template-category')).toHaveCount(0);
  await expect(header.locator('a[href="#domains"]')).toHaveCount(0);
  await expect(header.locator('a[href="#local-ai"]')).toHaveCount(0);
  await expect(page.getByText('YouTube • Watch', { exact: true })).toBeVisible();
  await expect(page.getByText('Example • Api', { exact: true })).toHaveCount(0);

  await domainCard.click();
  await expect(domainCard).toHaveAttribute('aria-pressed', 'true');
  for (const id of ['strategy', 'naming', 'grouped-tabs', 'preferences']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();
  await expect(page.locator('#naming-template-domain')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toHaveCount(0);
  await expect(page.locator('#naming-template-category')).toHaveCount(0);
  await expect(
    page.locator('#naming-template-domain').locator('xpath=../..').locator('.font-semibold'),
  ).toHaveText('YouTube');

  await categoryCard.click();
  await expect(categoryCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#domains')).toBeVisible();
  await expect(page.locator('#local-ai')).toBeVisible();
  await expect(page.locator('#naming-template-category')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toHaveCount(0);
  await expect(page.locator('#naming-template-domain')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toHaveCount(0);
  await expect(header.locator('a[href="#domains"]')).toBeVisible();
  await expect(header.locator('a[href="#local-ai"]')).toBeVisible();
  await expect(page.locator('#strategy')).not.toContainText(
    'Site Category checks your domain rules first',
  );

  const developmentRow = page
    .locator('#domains tbody tr')
    .filter({ hasText: 'Development' })
    .filter({ hasText: 'Built-in' });
  await expect(developmentRow).toHaveCount(1);
  await expect(developmentRow.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  const resetButton = developmentRow.getByRole('button', { name: 'Reset', exact: true });
  await expect(
    page
      .locator('#domains tbody tr')
      .filter({ hasText: 'Built-in' })
      .getByRole('button', { name: 'Reset', exact: true }),
  ).toHaveCount(0);
  const colorTrigger = developmentRow.getByRole('button', { name: 'Custom category color' });
  await colorTrigger.click();
  const palette = page.getByRole('group', { name: 'Choose color' });
  await expect(palette).toBeVisible();
  await palette.getByRole('button', { name: 'orange', exact: true }).click();
  await expect(palette).toHaveCount(0);
  await expect(colorTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(page, { type: 'GET_SETTINGS' });
      return response.data?.categories?.find((category) => category.id === 'development')?.color;
    })
    .toBe('orange');
  await expect(resetButton).toBeVisible();
  await resetButton.click();
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(page, { type: 'GET_SETTINGS' });
      return response.data?.categories?.find((category) => category.id === 'development')?.color;
    })
    .toBe('purple');
  await expect(resetButton).toHaveCount(0);

  await subdirectoryCard.click();
  await expect(subdirectoryCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.locator('#naming-template-subdirectory')).toBeVisible();
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();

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
  const groupedSection = page.locator('#grouped-tabs');
  await expect(groupedSection).toBeVisible();
  await expect
    .poll(async () =>
      page
        .locator('#grouped-tabs input[aria-label="Group title"]')
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLInputElement).value).sort(),
        ),
    )
    .toEqual(['Development', 'News']);

  await expect(groupedSection.getByText('Tidy Tabs', { exact: true })).toHaveCount(0);
  const managedGroups = groupedSection
    .locator('article')
    .filter({ has: page.locator('input[aria-label="Group title"]') });
  await expect(managedGroups).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const group = managedGroups.nth(index);
    await expect(group.locator('button[aria-expanded]')).toHaveCount(1);
    await expect(group.locator('button[aria-expanded]')).toBeVisible();
    await expect(group.locator('span.h-3.w-3.rounded-full')).toHaveCount(0);
  }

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
