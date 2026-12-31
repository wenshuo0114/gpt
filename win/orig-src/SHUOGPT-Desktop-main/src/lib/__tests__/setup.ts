import { vi } from "vitest";

function createStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: vi.fn(() => data.clear()),
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    key: vi.fn((index: number) => Array.from(data.keys())[index] ?? null),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, String(value));
    }),
  };
}

function ensureStorage(name: "localStorage" | "sessionStorage") {
  const current = globalThis.window?.[name] ?? globalThis[name];
  if (current) return;
  const storage = createStorage();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: storage,
  });
  if (globalThis.window) {
    Object.defineProperty(globalThis.window, name, {
      configurable: true,
      writable: true,
      value: storage,
    });
  }
}

ensureStorage("localStorage");
ensureStorage("sessionStorage");
