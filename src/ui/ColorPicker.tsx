import { useEffect, useRef, useState } from 'react';
import { CHROME_GROUP_COLORS, type ChromeGroupColor } from '../shared/types';
import { useI18n } from './useI18n';

export const CHROME_COLOR_HEX: Record<ChromeGroupColor, string> = {
  grey: '#5f6368',
  blue: '#1a73e8',
  red: '#d93025',
  yellow: '#f9ab00',
  green: '#188038',
  pink: '#d01884',
  purple: '#a142f4',
  cyan: '#007b83',
  orange: '#fa903e',
};

interface ColorPickerProps {
  value: ChromeGroupColor;
  onChange: (color: ChromeGroupColor) => void;
  ariaLabel?: string;
  showLabel?: boolean;
}

interface ColorPickerPaletteProps {
  value: ChromeGroupColor;
  onChange: (color: ChromeGroupColor) => void;
}

export function ColorPickerPalette({ value, onChange }: ColorPickerPaletteProps) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('color.choose')}
      className="absolute top-full left-0 z-20 mt-1 grid w-max grid-cols-3 gap-2 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg"
    >
      {CHROME_GROUP_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={color}
          title={color}
          aria-pressed={color === value}
          className={`h-6 w-6 shrink-0 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content ${
            color === value
              ? 'border-base-content ring-2 ring-base-content ring-offset-2 ring-offset-base-100'
              : 'border-transparent'
          }`}
          style={{ backgroundColor: CHROME_COLOR_HEX[color] }}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}

export function ColorPicker({ value, onChange, ariaLabel, showLabel = false }: ColorPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-outline btn-sm gap-2"
        aria-label={ariaLabel ?? t('color.pickAria', { color: value })}
        aria-expanded={open}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span
          className="inline-block h-4 w-4 rounded-full border border-base-300"
          style={{ backgroundColor: CHROME_COLOR_HEX[value] }}
          aria-hidden="true"
        />
        {showLabel ? <span className="text-xs capitalize">{value}</span> : null}
        <span aria-hidden="true" className="text-xs opacity-60">
          ▾
        </span>
      </button>
      {open ? (
        <ColorPickerPalette
          value={value}
          onChange={(color) => {
            onChange(color);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

export default ColorPicker;
