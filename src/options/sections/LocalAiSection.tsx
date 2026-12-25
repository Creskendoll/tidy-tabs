import { useCallback, useEffect, useRef, useState } from 'react';
import { getCategoryLabel, getDefaultCategoryLabel } from '../../shared/categories';
import type { AiAvailabilityStatus } from '../../shared/messages';
import type { AiCacheEntry, CategoryDefinition } from '../../shared/types';
import { sendBackgroundRequest, useSettings } from '../../ui/useSettings';

const FALLBACK_UNAVAILABLE_REASON =
  'Chrome Built-in AI is unavailable. It requires a recent Chrome version, compatible hardware, and may require enabling the Prompt API flag in chrome://flags.';

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function sortAiCacheEntries(entries: AiCacheEntry[]): AiCacheEntry[] {
  return [...entries].sort(
    (left, right) => right.updatedAt - left.updatedAt || left.domain.localeCompare(right.domain),
  );
}

export function categoryLabelForCacheEntry(
  categoryId: string | null,
  categories: CategoryDefinition[],
): string {
  if (categoryId === null) return 'Ungrouped (none)';
  const category = categories.find((candidate) => candidate.id === categoryId);
  return category ? getCategoryLabel(category) : getDefaultCategoryLabel(categoryId);
}

export function filterAiCacheEntries(
  entries: AiCacheEntry[],
  query: string,
  categories: CategoryDefinition[],
): AiCacheEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => {
    if (entry.domain.toLowerCase().includes(needle)) return true;
    const label = categoryLabelForCacheEntry(entry.categoryId, categories);
    return label.toLowerCase().includes(needle);
  });
}

export default function LocalAiSection() {
  const { settings, error: settingsError, updateSettings } = useSettings();
  const [status, setStatus] = useState<AiAvailabilityStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [entries, setEntries] = useState<AiCacheEntry[]>([]);
  const [cacheLoading, setCacheLoading] = useState(true);
  const [aiError, setAiError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const cancelRequested = useRef(false);

  const refreshStatus = useCallback(async () => {
    const response = await sendBackgroundRequest<AiAvailabilityStatus>({
      type: 'GET_AI_STATUS',
    });
    if (response.ok) {
      setStatus(response.data);
      setStatusLoading(false);
      return;
    }
    setAiError(response.error.message);
    setStatusLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      sendBackgroundRequest<AiAvailabilityStatus>({ type: 'GET_AI_STATUS' }),
      sendBackgroundRequest<AiCacheEntry[]>({ type: 'GET_AI_CACHE' }),
    ]).then(([statusResponse, cacheResponse]) => {
      if (!active) return;
      if (statusResponse.ok) {
        setStatus(statusResponse.data);
      } else {
        setAiError(statusResponse.error.message);
      }
      if (cacheResponse.ok) {
        setEntries(sortAiCacheEntries(cacheResponse.data));
      } else {
        setAiError(cacheResponse.error.message);
      }
      setStatusLoading(false);
      setCacheLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status?.state !== 'downloading') return;
    let active = true;
    const poll = async () => {
      const response = await sendBackgroundRequest<AiAvailabilityStatus>({
        type: 'GET_AI_STATUS',
      });
      if (!active) return;
      if (response.ok) setStatus(response.data);
    };
    const timer = setInterval(() => void poll(), 300);
    void poll();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [status?.state]);

  async function handleToggle(enable: boolean) {
    setAiError(null);
    if (!enable) {
      setBusy(true);
      await updateSettings({ ai: { enabled: false } });
      setBusy(false);
      return;
    }
    cancelRequested.current = false;
    setBusy(true);
    if (status?.state === 'downloadable' || status?.state === 'downloading') {
      setStatus({ state: 'downloading', downloadProgress: 0 });
    }
    const response = await sendBackgroundRequest<{ state: string }>({
      type: 'ENABLE_AI_AND_DOWNLOAD',
    });
    setBusy(false);
    if (response.ok) {
      setStatus({ state: 'available' });
      return;
    }
    if (cancelRequested.current) return;
    setAiError(response.error.message);
    await refreshStatus();
  }

  async function handleCancel() {
    cancelRequested.current = true;
    setAiError(null);
    const response = await sendBackgroundRequest<AiAvailabilityStatus>({
      type: 'CANCEL_AI_DOWNLOAD',
    });
    if (response.ok) {
      setStatus(response.data);
    } else {
      setAiError(response.error.message);
    }
  }

  async function handleOverride(domain: string, value: string) {
    const categoryId = value === '' ? null : value;
    const response = await sendBackgroundRequest<AiCacheEntry>({
      type: 'UPDATE_AI_CACHE_ENTRY',
      domain,
      categoryId,
    });
    if (!response.ok) {
      setAiError(response.error.message);
      return;
    }
    setAiError(null);
    setEntries((previous) =>
      sortAiCacheEntries(
        previous.map((entry) => (entry.domain === response.data.domain ? response.data : entry)),
      ),
    );
  }

  async function handleDelete(domain: string) {
    const response = await sendBackgroundRequest<null>({
      type: 'DELETE_AI_CACHE_ENTRY',
      domain,
    });
    if (!response.ok) {
      setAiError(response.error.message);
      return;
    }
    setAiError(null);
    setEntries((previous) => previous.filter((entry) => entry.domain !== domain));
  }

  async function handleClear() {
    const response = await sendBackgroundRequest<null>({ type: 'CLEAR_AI_CACHE' });
    if (!response.ok) {
      setAiError(response.error.message);
      return;
    }
    setAiError(null);
    setEntries([]);
    setConfirmingClear(false);
  }

  const categories = settings.categories ?? [];
  const filteredEntries = filterAiCacheEntries(entries, search, categories);
  const toggleDisabled =
    busy ||
    statusLoading ||
    status === null ||
    status.state === 'unavailable' ||
    status.state === 'downloading';
  const progressPercent =
    status?.state === 'downloading'
      ? Math.round(clampProgress(status.downloadProgress ?? 0) * 100)
      : 0;
  const error = settingsError ?? aiError;

  return (
    <section id="local-ai" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">Local AI</h2>
          <p className="text-sm opacity-70">
            Optionally use Chrome Built-in AI to classify unmatched sites under the Site Category
            strategy. Nothing is downloaded until you turn Local AI on, and every classification is
            cached locally by domain.
          </p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box bg-base-200 p-4">
          <div>
            <span className="font-medium">Local AI classification</span>
            <p className="text-xs opacity-60">
              Strictly off by default; all inference runs locally.
            </p>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-sm font-semibold">{settings.ai.enabled ? 'ON' : 'OFF'}</span>
            <input
              type="checkbox"
              className="toggle toggle-primary"
              aria-label="Enable Local AI"
              checked={settings.ai.enabled}
              disabled={toggleDisabled}
              onChange={(event) => void handleToggle(event.target.checked)}
            />
          </label>
        </div>

        {statusLoading && status === null ? (
          <p className="text-sm opacity-70">Checking Chrome Built-in AI availability…</p>
        ) : null}

        {status?.state === 'unavailable' ? (
          <div role="alert" className="alert alert-warning text-sm">
            <span>{status.reason ?? FALLBACK_UNAVAILABLE_REASON}</span>
          </div>
        ) : null}

        {status?.state === 'downloadable' ? (
          <p className="text-xs opacity-60">
            Chrome can download the local AI model when you turn Local AI on.
          </p>
        ) : null}

        {status?.state === 'available' ? (
          <p className="text-xs opacity-60">Chrome Built-in AI is ready on this device.</p>
        ) : null}

        {status?.state === 'downloading' ? (
          <div className="space-y-2 rounded-box border border-base-300 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">Downloading local AI model…</span>
              <span className="text-sm font-semibold">{progressPercent}%</span>
            </div>
            <progress
              className="progress progress-primary w-full"
              value={progressPercent}
              max={100}
              aria-label="Local AI model download progress"
            />
            <button
              type="button"
              className="btn btn-outline btn-error btn-sm"
              onClick={() => void handleCancel()}
            >
              Cancel
            </button>
          </div>
        ) : null}

        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">AI Classification Cache</h3>
              <p className="text-xs opacity-60">
                Cached results and manual overrides are keyed by eTLD+1 domain. Cache hits skip AI
                inference.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {confirmingClear ? (
                <>
                  <button
                    type="button"
                    className="btn btn-error btn-sm"
                    onClick={() => void handleClear()}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmingClear(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-error btn-sm"
                  disabled={entries.length === 0}
                  onClick={() => setConfirmingClear(true)}
                >
                  Clear All Cache
                </button>
              )}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">Search cache</span>
            <input
              type="search"
              className="input input-bordered input-sm w-full max-w-sm"
              placeholder="Search by domain or category…"
              aria-label="Search AI cache"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          {cacheLoading ? (
            <p className="text-sm opacity-70">Loading AI cache…</p>
          ) : entries.length === 0 ? (
            <p className="rounded-box border border-dashed border-base-300 p-4 text-sm opacity-70">
              No AI classifications cached yet. Classified domains will appear here after grouping
              with Local AI enabled.
            </p>
          ) : filteredEntries.length === 0 ? (
            <p className="rounded-box border border-dashed border-base-300 p-4 text-sm opacity-70">
              No cached entries match your search.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-box border border-base-300">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Category</th>
                    <th>Source</th>
                    <th>Updated</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((entry) => (
                    <tr key={entry.domain}>
                      <td className="font-mono text-xs">{entry.domain}</td>
                      <td>
                        <select
                          className="select select-bordered select-xs"
                          aria-label={`Category for ${entry.domain}`}
                          value={entry.categoryId ?? ''}
                          onChange={(event) =>
                            void handleOverride(entry.domain, event.target.value)
                          }
                        >
                          <option value="">Ungrouped (none)</option>
                          {entry.categoryId !== null &&
                          !categories.some((category) => category.id === entry.categoryId) ? (
                            <option value={entry.categoryId}>{entry.categoryId}</option>
                          ) : null}
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {getCategoryLabel(category)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span
                          className={`badge badge-sm ${
                            entry.source === 'ai' ? 'badge-ghost' : 'badge-warning'
                          }`}
                        >
                          {entry.source === 'ai' ? 'AI' : 'Override'}
                        </span>
                      </td>
                      <td className="text-xs opacity-70">
                        {new Date(entry.updatedAt).toLocaleString()}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs text-error"
                          onClick={() => void handleDelete(entry.domain)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
