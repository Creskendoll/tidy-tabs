import type {
  AiCacheEntry,
  CategoryDefinition,
  ChromeGroupColor,
  DomainCategoryRule,
} from './types';

export const BUILTIN_CATEGORIES: CategoryDefinition[] = [
  { id: 'productivity', builtIn: true, color: 'blue' },
  { id: 'development', builtIn: true, color: 'purple' },
  { id: 'social-media', builtIn: true, color: 'pink' },
  { id: 'news', builtIn: true, color: 'red' },
  { id: 'entertainment', builtIn: true, color: 'orange' },
  { id: 'shopping', builtIn: true, color: 'yellow' },
  { id: 'finance', builtIn: true, color: 'green' },
  { id: 'education', builtIn: true, color: 'cyan' },
  { id: 'communication', builtIn: true, color: 'blue' },
  { id: 'travel', builtIn: true, color: 'green' },
  { id: 'reference', builtIn: true, color: 'grey' },
  { id: 'ai-tools', builtIn: true, color: 'purple' },
];

export const BUILTIN_CATEGORY_LABELS: Record<string, string> = {
  productivity: 'Productivity',
  development: 'Development',
  'social-media': 'Social Media',
  news: 'News',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  finance: 'Finance',
  education: 'Education',
  communication: 'Communication',
  travel: 'Travel',
  reference: 'Reference',
  'ai-tools': 'AI & Tools',
};

export function getDefaultCategoryLabel(categoryId: string): string {
  return BUILTIN_CATEGORY_LABELS[categoryId] ?? categoryId;
}

export function getCategoryLabel(category: CategoryDefinition): string {
  const customLabel = category.customLabel?.trim();
  if (customLabel) return customLabel;
  return category.builtIn ? getDefaultCategoryLabel(category.id) : category.id;
}

export function slugifyCategoryLabel(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'category';
}

export function createCustomCategoryId(label: string, existingIds: Iterable<string> = []): string {
  const base = `custom-${slugifyCategoryLabel(label)}`;
  const taken = new Set(existingIds);
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function createCustomCategory(
  label: string,
  existingCategories: CategoryDefinition[],
  color?: ChromeGroupColor,
): CategoryDefinition {
  const trimmed = label.trim();
  return {
    id: createCustomCategoryId(
      trimmed,
      existingCategories.map((category) => category.id),
    ),
    builtIn: false,
    customLabel: trimmed,
    ...(color ? { color } : {}),
  };
}

export interface CascadeDeleteResult {
  categories: CategoryDefinition[];
  domainRules: DomainCategoryRule[];
  aiCache?: Record<string, AiCacheEntry>;
}

export function deleteCustomCategory(
  categories: CategoryDefinition[],
  domainRules: DomainCategoryRule[],
  categoryId: string,
  aiCache?: Record<string, AiCacheEntry>,
): CascadeDeleteResult | null {
  const target = categories.find((category) => category.id === categoryId);
  if (!target || target.builtIn) return null;

  const nextCategories = categories.filter((category) => category.id !== categoryId);
  const nextDomainRules = domainRules.filter((rule) => rule.categoryId !== categoryId);
  if (!aiCache) {
    return { categories: nextCategories, domainRules: nextDomainRules };
  }

  const nextAiCache: Record<string, AiCacheEntry> = {};
  for (const [domain, entry] of Object.entries(aiCache)) {
    nextAiCache[domain] =
      entry.categoryId === categoryId ? { ...entry, categoryId: null } : { ...entry };
  }
  return { categories: nextCategories, domainRules: nextDomainRules, aiCache: nextAiCache };
}
