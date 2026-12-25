import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyThemePreference, resolveDaisyTheme } from '../../src/ui/theme';

interface FakeMediaQuery {
  matches: boolean;
  addEventListener: ReturnType<
    typeof vi.fn<(type: string, listener: (event: MediaQueryListEvent) => void) => void>
  >;
  removeEventListener: ReturnType<
    typeof vi.fn<(type: string, listener: (event: MediaQueryListEvent) => void) => void>
  >;
  emit(matches: boolean): void;
}

function stubThemeEnvironment(prefersDark: boolean) {
  let attributes: Record<string, string> = {};
  const setAttribute = vi.fn<(name: string, value: string) => void>((name, value) => {
    attributes = { ...attributes, [name]: value };
  });
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mediaQuery: FakeMediaQuery = {
    matches: prefersDark,
    addEventListener: vi.fn<(type: string, listener: (event: MediaQueryListEvent) => void) => void>(
      (type, listener) => {
        if (type === 'change') listeners.add(listener);
      },
    ),
    removeEventListener: vi.fn<
      (type: string, listener: (event: MediaQueryListEvent) => void) => void
    >((type, listener) => {
      if (type === 'change') listeners.delete(listener);
    }),
    emit(matches: boolean) {
      mediaQuery.matches = matches;
      for (const listener of [...listeners]) {
        listener({ matches } as MediaQueryListEvent);
      }
    },
  };
  const matchMedia = vi.fn<() => FakeMediaQuery>(() => mediaQuery);
  vi.stubGlobal('document', {
    documentElement: {
      setAttribute,
      getAttribute: (name: string) => attributes[name] ?? null,
    },
  });
  vi.stubGlobal('window', { matchMedia });
  return {
    matchMedia,
    mediaQuery,
    theme: () => attributes['data-theme'],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP6.2 DaisyUI theme resolver', () => {
  it('maps every theme preference, including playful to cupcake', () => {
    expect(resolveDaisyTheme('light', true)).toBe('light');
    expect(resolveDaisyTheme('dark', false)).toBe('dark');
    expect(resolveDaisyTheme('playful', false)).toBe('cupcake');
    expect(resolveDaisyTheme('playful', true)).toBe('cupcake');
    expect(resolveDaisyTheme('system', true)).toBe('dark');
    expect(resolveDaisyTheme('system', false)).toBe('light');
  });

  it('sets data-theme for explicit preferences without subscribing to media queries', () => {
    const env = stubThemeEnvironment(true);
    applyThemePreference('playful');
    expect(env.theme()).toBe('cupcake');
    expect(env.matchMedia).not.toHaveBeenCalled();

    applyThemePreference('dark');
    expect(env.theme()).toBe('dark');

    applyThemePreference('light');
    expect(env.theme()).toBe('light');
  });

  it('applies system theme from matchMedia and reacts to change events until cleanup', () => {
    const env = stubThemeEnvironment(false);
    const cleanup = applyThemePreference('system');
    expect(env.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(env.theme()).toBe('light');

    env.mediaQuery.emit(true);
    expect(env.theme()).toBe('dark');

    env.mediaQuery.emit(false);
    expect(env.theme()).toBe('light');

    cleanup();
    expect(env.mediaQuery.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    env.mediaQuery.emit(true);
    expect(env.theme()).toBe('light');
  });

  it('uses dark theme immediately for system preference when prefers-color-scheme is dark', () => {
    const env = stubThemeEnvironment(true);
    const cleanup = applyThemePreference('system');
    expect(env.theme()).toBe('dark');
    cleanup();
  });
});
