import type { AiAvailabilityStatus } from '../../shared/messages';
import type { CategoryAiInput, CategoryAiProvider } from './provider';

interface LanguageModelDownloadProgressEvent extends Event {
  loaded?: number;
  total?: number;
}

interface LanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy?: () => void | Promise<void>;
}

type LanguageModelMonitorCallback = (monitor: EventTarget) => void;

interface LanguageModelCreateOptions {
  monitor?: LanguageModelMonitorCallback;
  signal?: AbortSignal;
}

interface LanguageModelApi {
  availability?: () => Promise<unknown>;
  capabilities?: () => Promise<unknown>;
  create?: (options?: LanguageModelCreateOptions) => Promise<LanguageModelSession>;
}

interface LanguageModelGlobal {
  LanguageModel?: LanguageModelApi;
  ai?: { languageModel?: LanguageModelApi };
}

export const AI_UNAVAILABLE_REASON =
  'Chrome Built-in AI is unavailable. It requires a recent Chrome version (138 or newer), sufficient storage and memory on supported hardware, and may require enabling the Prompt API flag in chrome://flags.';

function getLanguageModelApi(): LanguageModelApi | undefined {
  const scope = globalThis as unknown as LanguageModelGlobal;
  const api = scope.LanguageModel ?? scope.ai?.languageModel;
  const kind = typeof api;
  return api != null && (kind === 'object' || kind === 'function') ? api : undefined;
}

function unavailableStatus(): AiAvailabilityStatus {
  return { state: 'unavailable', reason: AI_UNAVAILABLE_REASON };
}

function normalizeAvailability(value: unknown): AiAvailabilityStatus {
  const raw =
    typeof value === 'string'
      ? value
      : value !== null && typeof value === 'object'
        ? (value as { available?: unknown }).available
        : undefined;

  switch (raw) {
    case 'available':
    case 'readily':
      return { state: 'available' };
    case 'downloadable':
    case 'after-download':
      return { state: 'downloadable' };
    case 'downloading':
      return { state: 'downloading' };
    default:
      return unavailableStatus();
  }
}

function createAbortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('AI model download cancelled.', 'AbortError');
  }
  return Object.assign(new Error('AI model download cancelled.'), { name: 'AbortError' });
}

async function destroySession(session: LanguageModelSession | undefined): Promise<void> {
  if (!session || typeof session.destroy !== 'function') return;
  try {
    await session.destroy();
  } catch {
    // Cleanup failures should not mask the classification or readiness result.
  }
}

function computeProgress(event: Event): number | null {
  const progressEvent = event as LanguageModelDownloadProgressEvent;
  if (typeof progressEvent.loaded !== 'number') return null;
  const loaded = progressEvent.loaded;
  const total = typeof progressEvent.total === 'number' ? progressEvent.total : 0;
  const value = total > 0 ? loaded / total : loaded;
  if (!Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, value));
}

function buildClassificationPrompt(input: CategoryAiInput): string {
  const lines = [
    'Classify this website into exactly one of the allowed categories.',
    'Allowed categories (use the exact ID):',
    ...input.categories.map((category) => `- ${category.id}: ${category.label}`),
    '',
    `Domain: ${input.domain}`,
    `Title: ${input.title || '(none)'}`,
  ];
  if (input.description) lines.push(`Description: ${input.description}`);
  lines.push(
    '',
    'Reply with only one valid category ID from the list above, or "none" if no category fits. Do not include explanations or extra text.',
  );
  return lines.join('\n');
}

function extractCategoryCandidate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate) return null;

  if (candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const value = parsed.categoryId ?? parsed.category ?? parsed.id ?? parsed.result;
      return typeof value === 'string' ? value.trim() : null;
    } catch {
      return null;
    }
  }

  if (candidate.startsWith('"') && candidate.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (typeof parsed === 'string') candidate = parsed.trim();
    } catch {
      // Fall through to quote stripping below.
    }
  }

  return candidate.replace(/^[`'"]+|[`'"]+$/g, '').trim();
}

function parseCategoryResponse(
  response: unknown,
  categories: Array<{ id: string; label: string }>,
): string | null {
  const candidate = extractCategoryCandidate(response);
  if (!candidate) return null;
  const normalized = candidate.toLowerCase();
  if (normalized === 'none') return null;
  const match = categories.find((category) => category.id.toLowerCase() === normalized);
  return match ? match.id : null;
}

export class ChromeBuiltinAiProvider implements CategoryAiProvider {
  async getAvailability(): Promise<AiAvailabilityStatus> {
    const api = getLanguageModelApi();
    if (!api) return unavailableStatus();
    try {
      if (typeof api.availability === 'function') {
        return normalizeAvailability(await api.availability());
      }
      if (typeof api.capabilities === 'function') {
        return normalizeAvailability(await api.capabilities());
      }
      return unavailableStatus();
    } catch {
      return unavailableStatus();
    }
  }

  async ensureModelReady(
    onProgress: (progress: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) throw createAbortError();
    const api = getLanguageModelApi();
    if (!api || typeof api.create !== 'function') {
      throw new Error(AI_UNAVAILABLE_REASON);
    }

    let active = true;
    let browserMonitor: EventTarget | undefined;
    const handleProgress = (event: Event) => {
      if (!active) return;
      const progress = computeProgress(event);
      if (progress !== null) onProgress(progress);
    };
    const monitor: LanguageModelMonitorCallback = (providedMonitor) => {
      if (!active || typeof providedMonitor?.addEventListener !== 'function') return;
      browserMonitor?.removeEventListener('downloadprogress', handleProgress);
      browserMonitor = providedMonitor;
      browserMonitor.addEventListener('downloadprogress', handleProgress);
    };

    let session: LanguageModelSession | undefined;
    try {
      const created = Promise.resolve(api.create({ monitor, signal }));
      session = await new Promise<LanguageModelSession>((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(createAbortError());
        };
        const cleanup = () => signal?.removeEventListener('abort', onAbort);

        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener('abort', onAbort, { once: true });

        created.then(
          (value) => {
            cleanup();
            if (settled) {
              void destroySession(value);
              return;
            }
            settled = true;
            resolve(value);
          },
          (error: unknown) => {
            cleanup();
            if (settled) return;
            settled = true;
            reject(error);
          },
        );
      });
      if (signal?.aborted) throw createAbortError();
      await destroySession(session);
      session = undefined;
    } finally {
      active = false;
      browserMonitor?.removeEventListener('downloadprogress', handleProgress);
      if (session) {
        const temporary = session;
        session = undefined;
        void destroySession(temporary);
      }
    }
  }

  async classify(input: CategoryAiInput): Promise<string | null> {
    const api = getLanguageModelApi();
    if (!api || typeof api.create !== 'function') return null;
    if (input.categories.length === 0) return null;

    let session: LanguageModelSession | undefined;
    try {
      session = await api.create({});
      if (!session || typeof session.prompt !== 'function') return null;
      const response = await session.prompt(buildClassificationPrompt(input));
      return parseCategoryResponse(response, input.categories);
    } catch {
      return null;
    } finally {
      await destroySession(session);
    }
  }
}
