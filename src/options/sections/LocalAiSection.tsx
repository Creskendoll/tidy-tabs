import { useCallback, useEffect, useRef, useState } from 'react';
import { getCategoryLabel, getDefaultCategoryLabel } from '../../shared/categories';
import type { AiAvailabilityStatus } from '../../shared/messages';
import type { AiCacheEntry, CategoryDefinition } from '../../shared/types';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../../ui/useSettings';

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
  resolveLabel: (category: CategoryDefinition) => string = getCategoryLabel,
  ungroupedLabel = 'Ungrouped (none)',
): string {
  if (categoryId === null) return ungroupedLabel;
  const category = categories.find((candidate) => candidate.id === categoryId);
  return category ? resolveLabel(category) : getDefaultCategoryLabel(categoryId);
}

export function filterAiCacheEntries(
  entries: AiCacheEntry[],
  query: string,
  categories: CategoryDefinition[],
  resolveLabel: (category: CategoryDefinition) => string = getCategoryLabel,
  ungroupedLabel = 'Ungrouped (none)',
): AiCacheEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => {
    if (entry.domain.toLowerCase().includes(needle)) return true;
    const label = categoryLabelForCacheEntry(
      entry.categoryId,
      categories,
      resolveLabel,
      ungroupedLabel,
    );
    return label.toLowerCase().includes(needle);
  });
}

export default function LocalAiSection() {
  const { settings, error: settingsError, updateSettings } = useSettings();
  const { t, locale, categoryLabel } = useI18n();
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
  const filteredEntries = filterAiCacheEntries(
    entries,
    search,
    categories,
    categoryLabel,
    t('ai.ungrouped'),
  );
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
          <h2 className="card-title text-xl">{t('ai.title')}</h2>
          <p className="text-sm opacity-70">{t('ai.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box bg-base-200 p-4">
          <div>
            <span className="font-medium">{t('ai.classificationTitle')}</span>
            <p className="text-xs opacity-60">{t('ai.classificationDescription')}</p>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {settings.ai.enabled ? t('common.on') : t('common.off')}
            </span>
            <input
              type="checkbox"
              className="toggle toggle-primary"
              aria-label={t('ai.enableAria')}
              checked={settings.ai.enabled}
              disabled={toggleDisabled}
              onChange={(event) => void handleToggle(event.target.checked)}
            />
          </label>
        </div>

        {statusLoading && status === null ? (
          <p className="text-sm opacity-70">{t('ai.checking')}</p>
        ) : null}

        {status?.state === 'unavailable' ? (
          <div role="alert" className="alert alert-warning text-sm">
            <span>{status.reason ?? t('ai.unavailableFallback')}</span>
          </div>
        ) : null}

        {status?.state === 'downloadable' ? (
          <p className="text-xs opacity-60">{t('ai.downloadableHint')}</p>
        ) : null}

        {status?.state === 'available' ? (
          <p className="text-xs opacity-60">{t('ai.available')}</p>
        ) : null}

        {status?.state === 'downloading' ? (
          <div className="space-y-2 rounded-box border border-base-300 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{t('ai.downloading')}</span>
              <span className="text-sm font-semibold">{progressPercent}%</span>
            </div>
            <progress
              className="progress progress-primary w-full"
              value={progressPercent}
              max={100}
              aria-label={t('ai.downloadProgressAria')}
            />
            <button
              type="button"
              className="btn btn-outline btn-error btn-sm"
              onClick={() => void handleCancel()}
            >
              {t('common.cancel')}
            </button>
          </div>
        ) : null}

        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">{t('ai.cacheTitle')}</h3>
              <p className="text-xs opacity-60">{t('ai.cacheDescription')}</p>
            </div>
            <div className="flex items-center gap-2">
              {confirmingClear ? (
                <>
                  <button
                    type="button"
                    className="btn btn-error btn-sm"
                    onClick={() => void handleClear()}
                  >
                    {t('ai.confirm')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmingClear(false)}
                  >
                    {t('common.cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-error btn-sm"
                  disabled={entries.length === 0}
                  onClick={() => setConfirmingClear(true)}
                >
                  {t('ai.clearAll')}
                </button>
              )}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">{t('ai.searchLabel')}</span>
            <input
              type="search"
              className="input input-bordered input-sm w-full max-w-sm"
              placeholder={t('ai.searchPlaceholder')}
              aria-label={t('ai.searchAria')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          {cacheLoading ? (
            <p className="text-sm opacity-70">{t('ai.cacheLoading')}</p>
          ) : entries.length === 0 ? (
            <p className="rounded-box border border-dashed border-base-300 p-4 text-sm opacity-70">
              {t('ai.cacheEmpty')}
            </p>
          ) : filteredEntries.length === 0 ? (
            <p className="rounded-box border border-dashed border-base-300 p-4 text-sm opacity-70">
              {t('ai.cacheNoMatches')}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-box border border-base-300">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>{t('ai.domain')}</th>
                    <th>{t('ai.category')}</th>
                    <th>{t('ai.source')}</th>
                    <th>{t('ai.updated')}</th>
                    <th aria-label={t('common.actions')} />
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((entry) => (
                    <tr key={entry.domain}>
                      <td className="font-mono text-xs">{entry.domain}</td>
                      <td>
                        <select
                          className="select select-bordered select-xs"
                          aria-label={t('ai.categoryForAria', { domain: entry.domain })}
                          value={entry.categoryId ?? ''}
                          onChange={(event) =>
                            void handleOverride(entry.domain, event.target.value)
                          }
                        >
                          <option value="">{t('ai.ungrouped')}</option>
                          {entry.categoryId !== null &&
                          !categories.some((category) => category.id === entry.categoryId) ? (
                            <option value={entry.categoryId}>{entry.categoryId}</option>
                          ) : null}
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {categoryLabel(category)}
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
                          {entry.source === 'ai' ? t('ai.sourceAi') : t('ai.sourceOverride')}
                        </span>
                      </td>
                      <td className="text-xs opacity-70">
                        {new Date(entry.updatedAt).toLocaleString(locale)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs text-error"
                          onClick={() => void handleDelete(entry.domain)}
                        >
                          {t('common.delete')}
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
