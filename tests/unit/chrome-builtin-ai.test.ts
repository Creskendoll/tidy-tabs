import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_UNAVAILABLE_REASON,
  ChromeBuiltinAiProvider,
} from '../../src/background/ai/chromeBuiltin';

const CATEGORIES = [
  { id: 'development', label: 'Development' },
  { id: 'news', label: 'News' },
  { id: 'finance', label: 'Finance' },
];

type DownloadOptions = { monitor?: EventTarget; signal?: AbortSignal };
type FakeSession = {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void | Promise<void>;
};
type CreateMock = (options?: DownloadOptions) => Promise<FakeSession>;
type PromptMock = (input: string) => Promise<string>;

function progressEvent(loaded: number, total?: number): Event {
  const event = new Event('downloadprogress');
  Object.assign(event, total === undefined ? { loaded } : { loaded, total });
  return event;
}

function stubAiGlobals(value: { LanguageModel?: unknown; ai?: { languageModel?: unknown } }) {
  vi.stubGlobal('LanguageModel', value.LanguageModel);
  vi.stubGlobal('ai', value.ai);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ChromeBuiltinAiProvider.getAvailability', () => {
  it('reports unavailable with a reason when LanguageModel is missing', async () => {
    stubAiGlobals({});
    const provider = new ChromeBuiltinAiProvider();
    const status = await provider.getAvailability();
    expect(status).toEqual({ state: 'unavailable', reason: AI_UNAVAILABLE_REASON });
    expect(status.reason).toContain('Chrome Built-in AI');
    expect(status.reason).toContain('Chrome version');
    expect(status.reason).toContain('hardware');
    expect(status.reason).toContain('flags');
  });

  it.each([
    ['available', 'available'],
    ['readily', 'available'],
    ['downloadable', 'downloadable'],
    ['after-download', 'downloadable'],
    ['downloading', 'downloading'],
    ['unavailable', 'unavailable'],
    ['no', 'unavailable'],
  ])('maps %s to %s', async (raw, expected) => {
    stubAiGlobals({
      LanguageModel: {
        availability: vi.fn<() => Promise<string>>(async () => raw),
      },
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status.state).toBe(expected);
    expect(status.reason ?? null).toBe(expected === 'unavailable' ? AI_UNAVAILABLE_REASON : null);
  });

  it('falls back to legacy globalThis.ai.languageModel', async () => {
    stubAiGlobals({
      ai: {
        languageModel: {
          availability: vi.fn<() => Promise<string>>(async () => 'readily'),
        },
      },
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status).toEqual({ state: 'available' });
  });

  it('never throws when availability probing rejects', async () => {
    stubAiGlobals({
      LanguageModel: {
        availability: vi.fn<() => Promise<string>>(async () => {
          throw new Error('probe failed');
        }),
      },
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status).toEqual({ state: 'unavailable', reason: AI_UNAVAILABLE_REASON });
  });
});

describe('ChromeBuiltinAiProvider.ensureModelReady', () => {
  it('reports clamped 0..1 progress events and destroys the temporary session', async () => {
    const destroy = vi.fn<() => void>();
    let monitor: EventTarget | undefined;
    stubAiGlobals({
      LanguageModel: {
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create: vi.fn<CreateMock>(async (options) => {
          monitor = options?.monitor;
          expect(options?.signal).toBeInstanceOf(AbortSignal);
          options?.monitor?.dispatchEvent(progressEvent(25, 100));
          options?.monitor?.dispatchEvent(progressEvent(0.5));
          options?.monitor?.dispatchEvent(progressEvent(3, 1));
          return { prompt: vi.fn<PromptMock>(async () => 'none'), destroy };
        }),
      },
    });
    const progress: number[] = [];
    await new ChromeBuiltinAiProvider().ensureModelReady(
      (value) => progress.push(value),
      new AbortController().signal,
    );
    expect(monitor).toBeInstanceOf(EventTarget);
    expect(progress).toEqual([0.25, 0.5, 1]);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('cancels through AbortSignal and does not leak a temporary session', async () => {
    const controller = new AbortController();
    const destroy = vi.fn<() => void>();
    stubAiGlobals({
      LanguageModel: {
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create: vi.fn<CreateMock>(
          (options) =>
            new Promise((resolve) => {
              options?.signal?.addEventListener('abort', () => {
                resolve({ prompt: vi.fn<PromptMock>(async () => 'none'), destroy });
              });
            }),
        ),
      },
    });
    const pending = new ChromeBuiltinAiProvider().ensureModelReady(
      vi.fn<(progress: number) => void>(),
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    // Flush the late-resolving create promise so its temporary session is destroyed.
    await Promise.resolve();
    await Promise.resolve();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const create = vi.fn<CreateMock>();
    stubAiGlobals({
      LanguageModel: {
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create,
      },
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      new ChromeBuiltinAiProvider().ensureModelReady(
        vi.fn<(progress: number) => void>(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(create).not.toHaveBeenCalled();
  });
});

describe('ChromeBuiltinAiProvider.classify', () => {
  it('returns a valid category ID from raw, quoted, and JSON-ish output', async () => {
    const destroy = vi.fn<() => void>();
    const prompt = vi.fn<PromptMock>(async () => '  "development"  ');
    stubAiGlobals({
      LanguageModel: { create: vi.fn<CreateMock>(async () => ({ prompt, destroy })) },
    });
    const provider = new ChromeBuiltinAiProvider();
    await expect(
      provider.classify({ domain: 'example.com', title: 'Code', categories: CATEGORIES }),
    ).resolves.toBe('development');
    const sentPrompt = prompt.mock.calls[0]![0];
    expect(sentPrompt).toContain('- development: Development');
    expect(sentPrompt).toContain('- news: News');
    expect(sentPrompt).toContain('"none"');
    expect(destroy).toHaveBeenCalledTimes(1);

    prompt.mockResolvedValueOnce('{"categoryId":"news"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Story', categories: CATEGORIES }),
    ).resolves.toBe('news');

    prompt.mockResolvedValueOnce('{"category":"finance"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Bank', categories: CATEGORIES }),
    ).resolves.toBe('finance');
  });

  it('returns null for "none" and hallucinated category IDs', async () => {
    const prompt = vi.fn<PromptMock>(async () => 'none');
    stubAiGlobals({
      LanguageModel: {
        create: vi.fn<CreateMock>(async () => ({ prompt, destroy: vi.fn<() => void>() })),
      },
    });
    const provider = new ChromeBuiltinAiProvider();
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();

    prompt.mockResolvedValueOnce('crypto-trading');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();

    prompt.mockResolvedValueOnce('{"categoryId":"made-up"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();
  });

  it('returns null and destroys the session when the provider throws', async () => {
    const destroy = vi.fn<() => void>();
    stubAiGlobals({
      LanguageModel: {
        create: vi.fn<CreateMock>(async () => ({
          prompt: vi.fn<PromptMock>(async () => {
            throw new Error('model crashed');
          }),
          destroy,
        })),
      },
    });
    await expect(
      new ChromeBuiltinAiProvider().classify({
        domain: 'example.com',
        title: 'Random',
        categories: CATEGORIES,
      }),
    ).resolves.toBeNull();
    expect(destroy).toHaveBeenCalledTimes(1);

    stubAiGlobals({
      LanguageModel: {
        create: vi.fn<CreateMock>(async () => {
          throw new Error('create failed');
        }),
      },
    });
    await expect(
      new ChromeBuiltinAiProvider().classify({
        domain: 'example.com',
        title: 'Random',
        categories: CATEGORIES,
      }),
    ).resolves.toBeNull();
  });
});
