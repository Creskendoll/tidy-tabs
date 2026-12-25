import { useCallback, useMemo } from 'react';
import { getLocalizedCategoryLabel, resolveLocale, translate } from '../shared/i18n';
import type { CategoryDefinition } from '../shared/types';
import { useSettings } from './useSettings';

export function useI18n() {
  const { settings } = useSettings();
  const locale = useMemo(() => resolveLocale(settings.locale), [settings.locale]);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(locale, key, params),
    [locale],
  );
  const categoryLabel = useCallback(
    (category: CategoryDefinition) => getLocalizedCategoryLabel(category, locale),
    [locale],
  );
  return { locale, t, categoryLabel };
}

export default useI18n;
