import { chromium, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const DIST_PATH = resolve(ROOT, 'dist');
const OUTPUT_DIR = resolve(ROOT, 'docs/screenshots');

const SAMPLE_PAGES: Record<string, string> = {
  'https://github.com/org/repo': 'Repository',
  'https://stackoverflow.com/questions/1': 'Programming question',
  'https://gitlab.com/team/app': 'Repository',
  'https://notion.so/workspace': 'Project Board',
  'https://www.figma.com/file/123': 'Design project',
  'https://www.bbc.com/news/world': 'Breaking headlines',
  'https://www.cnn.com/story': 'World news',
  'https://en.wikipedia.org/wiki/Tab': 'Tab - Wikipedia',
};

interface BackgroundResponseShape<T> {
  ok: boolean;
  data?: T;
  error?: { message: string };
}

async function sendMessage<T>(page: Page, request: unknown): Promise<BackgroundResponseShape<T>> {
  return page.evaluate(async (payload) => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    return api.runtime.sendMessage(payload);
  }, request) as Promise<BackgroundResponseShape<T>>;
}

function assertOk(response: BackgroundResponseShape<unknown>, label: string): void {
  if (!response.ok) {
    throw new Error(`${label} failed: ${response.error?.message ?? 'unknown error'}`);
  }
}

async function main(): Promise<void> {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const userDataDir = await mkdtemp(resolve(tmpdir(), 'tidy-tabs-shots-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1200, height: 1000 },
    args: [
      '--headless=new',
      `--disable-extensions-except=${DIST_PATH}`,
      `--load-extension=${DIST_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  try {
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
    const extensionId = new URL(serviceWorker.url()).host;

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/src/options/index.html`);
    await optionsPage.locator('#strategy').waitFor();

    const windowId = await optionsPage.evaluate(async () => {
      const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
      const current = await api.windows.getCurrent();
      return current.id ?? 1;
    });

    const setup = await sendMessage(optionsPage, {
      type: 'UPDATE_SETTINGS',
      patch: {
        enabled: true,
        strategy: 'category',
        minTabsPerGroup: 2,
        locale: 'en-US',
        theme: 'system',
        colorMode: 'deterministic',
        domainOverridesEnabled: false,
        domainRules: [],
        naming: {
          subdirectory: '{domain}{sep}{pathSegment}',
          domain: '{domain}',
          category: '{category}',
          separator: ' • ',
        },
      },
    });
    assertOk(setup, 'UPDATE_SETTINGS');

    for (const url of Object.keys(SAMPLE_PAGES)) {
      const tab = await context.newPage();
      await tab.goto(url, { waitUntil: 'domcontentloaded' });
    }

    const grouped = await sendMessage(optionsPage, { type: 'GROUP_NOW', windowId });
    assertOk(grouped, 'GROUP_NOW');

    await optionsPage.reload();
    await optionsPage.locator('#strategy').waitFor();
    await optionsPage.locator('#grouped-tabs input[aria-label="Group title"]').first().waitFor();

    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 340, height: 620 });
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
    await popupPage.getByText(/grouped ·/).waitFor();
    await popupPage.locator('main').screenshot({
      path: resolve(OUTPUT_DIR, 'popup.png'),
    });
    await popupPage.close();

    await optionsPage.evaluate(async () => {
      await document.fonts.ready;
    });
    await optionsPage.locator('#strategy').screenshot({
      path: resolve(OUTPUT_DIR, 'options-strategy.png'),
    });
    await optionsPage.locator('#grouped-tabs').screenshot({
      path: resolve(OUTPUT_DIR, 'options-grouped-tabs.png'),
    });

    const themed = await sendMessage(optionsPage, {
      type: 'UPDATE_SETTINGS',
      patch: { theme: 'playful' },
    });
    assertOk(themed, 'UPDATE_SETTINGS theme');
    await optionsPage.locator('html[data-theme="cupcake"]').waitFor();
    await optionsPage.locator('#preferences table tr').first().waitFor();
    await optionsPage.locator('#preferences').screenshot({
      path: resolve(OUTPUT_DIR, 'options-themes-playful.png'),
    });

    console.log(`Saved screenshots to ${OUTPUT_DIR}`);
  } finally {
    await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
