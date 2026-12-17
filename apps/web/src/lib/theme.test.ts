import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEB_THEME_KEY, getTheme, initTheme, setTheme, toggleTheme } from './theme';

function fakeDocument() {
  const meta = {
    attrs: {} as Record<string, string>,
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
    },
  };
  return {
    meta,
    document: {
      documentElement: { dataset: {} as Record<string, string>, style: {} as Record<string, string> },
      querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null),
    },
  };
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    },
  };
}

describe('web theme store', () => {
  let fake: ReturnType<typeof fakeDocument>;
  let store: ReturnType<typeof fakeStorage>;

  beforeEach(() => {
    fake = fakeDocument();
    store = fakeStorage();
    vi.stubGlobal('document', fake.document);
    vi.stubGlobal('localStorage', store.storage);
    setTheme('light');
    store.data.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies dark mode to the document and persists the preference', () => {
    setTheme('dark');
    expect(getTheme()).toBe('dark');
    expect(fake.document.documentElement.dataset.theme).toBe('dark');
    expect(fake.document.documentElement.style.colorScheme).toBe('dark');
    expect(store.data.get(WEB_THEME_KEY)).toBe('dark');
    expect(fake.meta.attrs.content).toBe('#0a0f15');
  });

  it('toggles back to light mode and clears the html attribute', () => {
    setTheme('dark');
    toggleTheme();
    expect(getTheme()).toBe('light');
    expect('theme' in fake.document.documentElement.dataset).toBe(false);
    expect(fake.document.documentElement.style.colorScheme).toBe('light');
    expect(store.data.get(WEB_THEME_KEY)).toBe('light');
  });

  it('initializes from localStorage without rewriting it', () => {
    store.data.set(WEB_THEME_KEY, 'dark');
    const setItem = vi.spyOn(store.storage, 'setItem');
    expect(initTheme()).toBe('dark');
    expect(getTheme()).toBe('dark');
    expect(fake.document.documentElement.dataset.theme).toBe('dark');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('defaults to light when no preference is stored', () => {
    expect(initTheme()).toBe('light');
    expect(getTheme()).toBe('light');
    expect('theme' in fake.document.documentElement.dataset).toBe(false);
  });

  it('keeps working when storage throws', () => {
    store.storage.getItem = () => {
      throw new Error('blocked');
    };
    store.storage.setItem = () => {
      throw new Error('blocked');
    };
    expect(initTheme()).toBe('light');
    expect(() => setTheme('dark')).not.toThrow();
    expect(getTheme()).toBe('dark');
    expect(fake.document.documentElement.dataset.theme).toBe('dark');
  });
});
