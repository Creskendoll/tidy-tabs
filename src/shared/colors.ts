import {
  CHROME_GROUP_COLORS,
  type CategoryDefinition,
  type ChromeGroupColor,
  type ColorMode,
} from './types';

export interface AssignGroupColorOptions {
  fixedColor?: ChromeGroupColor;
  existingColors?: ChromeGroupColor[];
  usedColors?: ChromeGroupColor[];
  windowColors?: ChromeGroupColor[];
  categoryColor?: ChromeGroupColor;
  preferredColor?: ChromeGroupColor;
  category?: Partial<CategoryDefinition>;
}

function isChromeGroupColor(value: unknown): value is ChromeGroupColor {
  return typeof value === 'string' && (CHROME_GROUP_COLORS as readonly string[]).includes(value);
}

export function fnv1a32(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function assignGroupColor(
  groupKey: string,
  mode: ColorMode,
  options: AssignGroupColorOptions = {},
): ChromeGroupColor {
  if (mode === 'fixed') {
    return isChromeGroupColor(options.fixedColor) ? options.fixedColor : 'blue';
  }

  if (mode === 'deterministic') {
    const preferred = options.category?.color ?? options.categoryColor ?? options.preferredColor;
    if (isChromeGroupColor(preferred)) return preferred;
    return CHROME_GROUP_COLORS[fnv1a32(groupKey) % CHROME_GROUP_COLORS.length]!;
  }

  const used = options.existingColors ?? options.usedColors ?? options.windowColors ?? [];
  const counts = new Map<ChromeGroupColor, number>(CHROME_GROUP_COLORS.map((color) => [color, 0]));
  for (const color of used) {
    if (counts.has(color)) counts.set(color, (counts.get(color) ?? 0) + 1);
  }

  let best: ChromeGroupColor = CHROME_GROUP_COLORS[0]!;
  let bestCount = counts.get(best) ?? 0;
  for (const color of CHROME_GROUP_COLORS.slice(1)) {
    const count = counts.get(color) ?? 0;
    if (count < bestCount) {
      best = color;
      bestCount = count;
    }
  }
  return best;
}
